import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, Pause, Play, RotateCcw } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getScenarioById } from '../data/scenarios.ts';
import { evaluateSceneFrame, sampleScenarioActorsAtTime } from '../engine/riskEngine.ts';
import type { RiskEngineConfig, RiskEvent, RiskLevel } from '../types/aura.ts';
import {
  computeEventsOverTime,
  computeHotspotContexts,
} from '../utils/insightsAnalytics.ts';
import type { NavSection } from './ConsoleShell.tsx';
import { getRiskBarColor, RiskIndicator } from './RiskIndicator.tsx';

interface OverviewPageProps {
  events: RiskEvent[];
  loading: boolean;
  error: string | null;
  riskConfig: RiskEngineConfig;
  onNavigate: (section: NavSection) => void;
  onSelectEvent: (event: RiskEvent) => void;
  onLaunchScenario: (scenarioId: string) => void;
}

const HERO_SCENARIOS = [
  { id: 'scenario_critical', label: 'Critical Near-Miss' },
  { id: 'scenario_moderate', label: 'Moderate Conflict' },
  { id: 'scenario_safe', label: 'Safe Crossing' },
];

const SEVERITY_HEX: Record<RiskLevel, string> = {
  CRITICAL: '#EF4444',
  HIGH: '#F97316',
  MODERATE: '#F59E0B',
  LOW: '#10B981',
};

function formatTwoDigits(n: number): string {
  return String(n).padStart(2, '0');
}

export function OverviewPage({
  events,
  loading,
  error,
  riskConfig,
  onNavigate,
  onSelectEvent,
  onLaunchScenario,
}: OverviewPageProps) {
  const [heroScenarioId, setHeroScenarioId] = useState<string>('scenario_critical');
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(true);
  const [sceneTime, setSceneTime] = useState<number>(2.8);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const heroScenario = useMemo(() => getScenarioById(heroScenarioId), [heroScenarioId]);

  useEffect(() => {
    setSceneTime(heroScenarioId === 'scenario_critical' ? 2.4 : 1.0);
    setIsAnalyzing(true);
  }, [heroScenarioId]);

  useEffect(() => {
    if (!isAnalyzing) return;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    let animId = 0;
    let lastMs = performance.now();

    const tick = (nowMs: number) => {
      const dt = (nowMs - lastMs) / 1000;
      lastMs = nowMs;
      setSceneTime((prev) => {
        const next = prev + dt;
        return next >= heroScenario.durationSeconds ? 0 : next;
      });
      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [isAnalyzing, heroScenario.durationSeconds]);

  const activeActors = useMemo(
    () => sampleScenarioActorsAtTime(heroScenario, sceneTime),
    [heroScenario, sceneTime]
  );

  const sceneEvaluation = useMemo(
    () => evaluateSceneFrame(activeActors, heroScenario.pixelsPerMeter, riskConfig),
    [activeActors, heroScenario.pixelsPerMeter, riskConfig]
  );

  const activeRisk = sceneEvaluation.peakInteraction;

  // Render sophisticated, thin-overlay road-scene visual
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const sx = w / 1000;
    const sy = h / 600;

    ctx.clearRect(0, 0, w, h);

    // Asphalt surface + subtle technical grid
    ctx.fillStyle = '#0A0E15';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= w; gx += 40) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = 0; gy <= h; gy += 40) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Road geometry
    ctx.fillStyle = '#121824';
    ctx.fillRect(0, 205 * sy, w, 205 * sy);
    if (
      heroScenario.roadLayout === 'four_way_crosswalk' ||
      heroScenario.roadLayout === 'urban_t_junction'
    ) {
      ctx.fillRect(465 * sx, 0, 150 * sx, h);
    }

    // Curb lines
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 205 * sy);
    ctx.lineTo(w, 205 * sy);
    ctx.moveTo(0, 410 * sy);
    ctx.lineTo(w, 410 * sy);
    ctx.stroke();

    // Dashed lane centerline
    ctx.save();
    ctx.setLineDash([14, 14]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, 308 * sy);
    ctx.lineTo(w, 308 * sy);
    ctx.stroke();
    ctx.restore();

    // Crosswalk bars
    const crosswalkX =
      heroScenario.roadLayout === 'dense_market_corridor' ? 545 : 505;
    ctx.fillStyle = 'rgba(241, 245, 249, 0.14)';
    for (let stripeY = 218; stripeY <= 392; stripeY += 26) {
      ctx.fillRect(crosswalkX * sx, stripeY * sy, 66 * sx, 12 * sy);
    }

    // Interaction zone & safety boundary ring around crosswalk conflict area
    const zoneCenterX = (crosswalkX + 32) * sx;
    const zoneCenterY = 296 * sy;
    const zoneColor =
      activeRisk?.riskLevel === 'CRITICAL'
        ? 'rgba(239, 68, 68, 0.28)'
        : activeRisk?.riskLevel === 'HIGH'
          ? 'rgba(249, 115, 22, 0.24)'
          : 'rgba(59, 130, 246, 0.18)';

    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = zoneColor;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.ellipse(zoneCenterX, zoneCenterY, 92 * sx, 76 * sy, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Trajectories & predicted paths
    for (const actor of activeActors) {
      const isPeakActor =
        activeRisk &&
        (actor.trackId === activeRisk.primaryTrackId ||
          actor.trackId === activeRisk.secondaryTrackId);

      const lineAccent =
        isPeakActor && activeRisk.riskLevel === 'CRITICAL'
          ? '#EF4444'
          : isPeakActor && activeRisk.riskLevel === 'HIGH'
            ? '#F97316'
            : isPeakActor && activeRisk.riskLevel === 'MODERATE'
              ? '#F59E0B'
              : '#3B82F6';

      if (actor.trail.length > 1) {
        ctx.beginPath();
        ctx.strokeStyle = lineAccent;
        ctx.globalAlpha = 0.42;
        ctx.lineWidth = 1.6;
        actor.trail.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x * sx, pt.y * sy);
          else ctx.lineTo(pt.x * sx, pt.y * sy);
        });
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      if (actor.predictedPath.length > 1) {
        ctx.save();
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.strokeStyle = lineAccent;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 1.5;
        actor.predictedPath.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x * sx, pt.y * sy);
          else ctx.lineTo(pt.x * sx, pt.y * sy);
        });
        ctx.stroke();
        ctx.restore();
      }
    }

    // Proximity & safety-margin vector between interacting pair
    if (activeRisk && activeRisk.riskScore >= riskConfig.thresholds.moderateMin) {
      const a = activeActors.find((x) => x.trackId === activeRisk.primaryTrackId);
      const b = activeActors.find((x) => x.trackId === activeRisk.secondaryTrackId);
      if (a && b) {
        const vectorColor =
          activeRisk.riskLevel === 'CRITICAL'
            ? '#EF4444'
            : activeRisk.riskLevel === 'HIGH'
              ? '#F97316'
              : '#F59E0B';

        ctx.save();
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = vectorColor;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(a.position.x * sx, a.position.y * sy);
        ctx.lineTo(b.position.x * sx, b.position.y * sy);
        ctx.stroke();
        ctx.restore();

        const mx = ((a.position.x + b.position.x) / 2) * sx;
        const my = ((a.position.y + b.position.y) / 2) * sy - 14;
        const readout =
          activeRisk.ttcSeconds !== null
            ? `TTC ${activeRisk.ttcSeconds.toFixed(1)}s · ${activeRisk.distanceMeters.toFixed(1)}m`
            : `${activeRisk.distanceMeters.toFixed(1)}m margin`;
        ctx.font = '500 11px "IBM Plex Mono", monospace';
        const tw = ctx.measureText(readout).width;
        ctx.fillStyle = 'rgba(8, 11, 16, 0.9)';
        ctx.fillRect(mx - tw / 2 - 6, my - 11, tw + 12, 18);
        ctx.strokeStyle = vectorColor;
        ctx.lineWidth = 1;
        ctx.strokeRect(mx - tw / 2 - 6, my - 11, tw + 12, 18);
        ctx.fillStyle = '#F4F6FA';
        ctx.fillText(readout, mx - tw / 2, my + 2);
      }
    }

    // Road-user silhouettes + thin corner-bracket detection overlays
    for (const actor of activeActors) {
      const cx = actor.position.x * sx;
      const cy = actor.position.y * sy;
      const bw = actor.bbox.width * sx;
      const bh = actor.bbox.height * sy;
      const bx = cx - bw / 2;
      const by = cy - bh / 2;

      const isPeakActor =
        activeRisk &&
        (actor.trackId === activeRisk.primaryTrackId ||
          actor.trackId === activeRisk.secondaryTrackId);

      const overlayColor =
        isPeakActor && activeRisk.riskLevel === 'CRITICAL'
          ? '#EF4444'
          : isPeakActor && activeRisk.riskLevel === 'HIGH'
            ? '#F97316'
            : actor.category === 'Pedestrian' || actor.category === 'Two-wheeler'
              ? '#60A5FA'
              : '#94A3B8';

      // Subtle rotated object silhouette inside bounding box
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((actor.headingDeg * Math.PI) / 180);
      if (actor.category === 'Pedestrian') {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
        ctx.beginPath();
        ctx.arc(0, 0, Math.min(bw, bh) * 0.24, 0, Math.PI * 2);
        ctx.fill();
      } else if (actor.category === 'Two-wheeler' || actor.category === 'Bicycle') {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
        ctx.fillRect(-bw * 0.34, -bh * 0.16, bw * 0.68, bh * 0.32);
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
        ctx.fillRect(-bw * 0.38, -bh * 0.34, bw * 0.76, bh * 0.68);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
        ctx.fillRect(bw * 0.08, -bh * 0.26, bw * 0.16, bh * 0.52);
      }
      ctx.restore();

      // Thin detection frame (hairline box + crisp corner ticks)
      ctx.strokeStyle = overlayColor;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.globalAlpha = 1;

      const tick = 5;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      // Top-left
      ctx.moveTo(bx, by + tick);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + tick, by);
      // Top-right
      ctx.moveTo(bx + bw - tick, by);
      ctx.lineTo(bx + bw, by);
      ctx.lineTo(bx + bw, by + tick);
      // Bottom-left
      ctx.moveTo(bx, by + bh - tick);
      ctx.lineTo(bx, by + bh);
      ctx.lineTo(bx + tick, by + bh);
      // Bottom-right
      ctx.moveTo(bx + bw - tick, by + bh);
      ctx.lineTo(bx + bw, by + bh);
      ctx.lineTo(bx + bw, by + bh - tick);
      ctx.stroke();

      // Minimal ID label
      const label = `${actor.trackId} · ${actor.confidence.toFixed(2)}`;
      ctx.font = '500 10.5px "IBM Plex Mono", monospace';
      const lw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(8, 11, 16, 0.88)';
      ctx.fillRect(bx, by - 17, lw + 8, 15);
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(label, bx + 4, by - 6);
    }
  }, [heroScenario, activeActors, activeRisk, riskConfig.thresholds.moderateMin]);

  const criticalCount = events.filter((e) => e.riskLevel === 'CRITICAL').length;
  const highCount = events.filter((e) => e.riskLevel === 'HIGH').length;
  const moderateCount = events.filter((e) => e.riskLevel === 'MODERATE').length;
  const totalAnalyzed = events.length;

  const recentEvents = events.slice(0, 4);
  const timeline = useMemo(() => computeEventsOverTime(events), [events]);
  const emergingHotspots = useMemo(
    () => computeHotspotContexts(events).slice(0, 3),
    [events]
  );

  return (
    <div className="space-y-7 aura-enter">
      {error && (
        <div
          role="alert"
          className="p-4 rounded-lg border border-red-500/30 bg-red-500/10 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* 1. ACTIVE ROAD ANALYSIS + 2. CURRENT RISK PANEL */}
      <section
        aria-label="Active road-risk analysis workspace"
        className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch"
      >
        {/* LEFT: ROAD SCENE INTELLIGENCE VISUAL */}
        <div className="xl:col-span-8 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel overflow-hidden flex flex-col">
          {/* Scene Status Bar */}
          <div className="px-4 py-3 border-b border-[var(--aura-border)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
              <span className="inline-flex items-center gap-1.5 font-semibold tracking-wider text-emerald-600 dark:text-emerald-400">
                <span
                  className={`w-1.5 h-1.5 rounded-full bg-emerald-500 ${
                    isAnalyzing ? 'animate-pulse' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>{isAnalyzing ? 'ANALYSIS ACTIVE' : 'SCENE PAUSED'}</span>
              </span>
              <span className="text-[var(--aura-text-muted)]" aria-hidden="true">
                ·
              </span>
              <span className="text-[var(--aura-text-muted)]">
                DEMO SCENARIO · {heroScenario.locationLabel}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div
                className="hidden sm:inline-flex items-center p-0.5 rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)]"
                role="group"
                aria-label="Preview scenario selector"
              >
                {HERO_SCENARIOS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setHeroScenarioId(item.id)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      heroScenarioId === item.id
                        ? 'bg-blue-600 text-white'
                        : 'text-[var(--aura-text-muted)] hover:text-[var(--aura-text)]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setIsAnalyzing((v) => !v)}
                aria-label={isAnalyzing ? 'Pause road analysis' : 'Resume road analysis'}
                className="p-1.5 rounded-md border border-[var(--aura-border)] text-[var(--aura-text-muted)] hover:text-[var(--aura-text)] hover:bg-[var(--aura-surface-elevated)] transition-colors cursor-pointer"
              >
                {isAnalyzing ? (
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setSceneTime(0)}
                aria-label="Restart preview scenario"
                className="p-1.5 rounded-md border border-[var(--aura-border)] text-[var(--aura-text-muted)] hover:text-[var(--aura-text)] hover:bg-[var(--aura-surface-elevated)] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Canvas Viewport */}
          <div className="relative bg-[#0A0E15] flex-1 min-h-[320px] flex items-center">
            <canvas
              ref={canvasRef}
              width={960}
              height={540}
              aria-label={`Active road scene detection preview for ${heroScenario.name}`}
              className="w-full h-full object-cover block"
            />
          </div>

          {/* Bottom Scene Caption Bar */}
          <div className="px-4 py-2.5 border-t border-[var(--aura-border)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--aura-text-muted)]">
            <div className="flex items-center gap-3 font-mono tabular-nums">
              <span>{activeActors.length} road users tracked</span>
              <span aria-hidden="true">·</span>
              <span>
                {sceneTime.toFixed(1)}s / {heroScenario.durationSeconds.toFixed(1)}s
              </span>
            </div>

            <button
              type="button"
              onClick={() => onLaunchScenario(heroScenarioId)}
              className="inline-flex items-center gap-1.5 font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              <span>Inspect in Live Analysis</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* RIGHT: CURRENT RISK PANEL (Focal Point) */}
        <aside className="xl:col-span-4 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 flex flex-col justify-between aura-subtle-grid">
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-semibold tracking-[0.14em] uppercase text-[var(--aura-text-muted)]">
                CURRENT RISK
              </span>
              {activeRisk && (activeRisk.riskLevel === 'CRITICAL' || activeRisk.riskLevel === 'HIGH') && (
                <span className="font-mono text-[11px] font-semibold text-red-600 dark:text-red-400">
                  ESCALATED
                </span>
              )}
            </div>

            {activeRisk ? (
              <>
                <div className="flex items-baseline justify-between gap-4">
                  <RiskIndicator level={activeRisk.riskLevel} />
                  <div className="font-display text-4xl font-bold tracking-tight tabular-nums leading-none">
                    {activeRisk.riskScore}
                    <span className="text-base font-normal text-[var(--aura-text-muted)]">
                      {' '}
                      / 100
                    </span>
                  </div>
                </div>

                <div className="h-1.5 w-full rounded-full bg-[var(--aura-surface-elevated)] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-150 ${getRiskBarColor(
                      activeRisk.riskLevel
                    )}`}
                    style={{ width: `${activeRisk.riskScore}%` }}
                  />
                </div>

                <div className="pt-4 border-t border-[var(--aura-border)] space-y-3">
                  <div className="font-display text-base font-semibold">
                    {activeRisk.primaryCategory} × {activeRisk.secondaryCategory}
                  </div>

                  <dl className="grid grid-cols-3 gap-3 text-xs pt-1">
                    <div>
                      <dt className="text-[var(--aura-text-muted)]">TTC signal</dt>
                      <dd className="mt-1 font-mono text-sm font-semibold tabular-nums">
                        {activeRisk.ttcSeconds !== null
                          ? `${activeRisk.ttcSeconds.toFixed(1)} s`
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--aura-text-muted)]">Trajectory conflict</dt>
                      <dd className="mt-1 font-medium text-sm">
                        {activeRisk.trajectoryConflict ? 'Detected' : 'Clear'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--aura-text-muted)]">Proximity</dt>
                      <dd className="mt-1 font-medium text-sm tabular-nums">
                        {activeRisk.proximityLabel}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="pt-4 border-t border-[var(--aura-border)] space-y-1.5">
                  <div className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
                    WHY THIS WAS FLAGGED
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--aura-text)]">
                    {activeRisk.explanation}
                  </p>
                </div>

                <div className="pt-3 border-t border-[var(--aura-border)] flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[var(--aura-text-muted)] tabular-nums">
                  <span>Trajectory +{activeRisk.breakdown.trajectoryConflict}</span>
                  <span>Speed +{activeRisk.breakdown.closingSpeed}</span>
                  <span>Proximity +{activeRisk.breakdown.proximity}</span>
                  <span>TTC +{activeRisk.breakdown.ttcSignal}</span>
                </div>
              </>
            ) : (
              <p className="text-sm text-[var(--aura-text-muted)]">
                Analyzing active road-user trajectories...
              </p>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-[var(--aura-border)] flex items-center justify-between gap-3">
            <span className="text-[11px] text-[var(--aura-text-muted)]">
              AURA PoC risk thresholds
            </span>
            <button
              type="button"
              onClick={() => onLaunchScenario(heroScenarioId)}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
            >
              <span>Open Live Analysis</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </aside>
      </section>

      {/* 3. COMPACT HORIZONTAL KPI STRIP */}
      <section aria-label="Safety event summary metrics">
        <div className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 sm:gap-10 flex-1">
            <div className="flex items-baseline gap-3">
              <span className="w-2 h-2 rounded-full bg-red-500 shrink-0 self-center" aria-hidden="true" />
              <div>
                <div className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
                  CRITICAL
                </div>
                <div className="font-display text-2xl font-bold tabular-nums leading-tight mt-0.5">
                  {loading ? '—' : formatTwoDigits(criticalCount)}
                </div>
              </div>
            </div>

            <div className="flex items-baseline gap-3">
              <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0 self-center" aria-hidden="true" />
              <div>
                <div className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
                  HIGH
                </div>
                <div className="font-display text-2xl font-bold tabular-nums leading-tight mt-0.5">
                  {loading ? '—' : formatTwoDigits(highCount)}
                </div>
              </div>
            </div>

            <div className="flex items-baseline gap-3">
              <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0 self-center" aria-hidden="true" />
              <div>
                <div className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
                  MODERATE
                </div>
                <div className="font-display text-2xl font-bold tabular-nums leading-tight mt-0.5">
                  {loading ? '—' : formatTwoDigits(moderateCount)}
                </div>
              </div>
            </div>

            <div className="flex items-baseline gap-3">
              <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0 self-center" aria-hidden="true" />
              <div>
                <div className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
                  ANALYZED
                </div>
                <div className="font-display text-2xl font-bold tabular-nums leading-tight mt-0.5">
                  {loading ? '—' : formatTwoDigits(totalAnalyzed)}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:text-right text-xs font-mono text-[var(--aura-text-muted)] border-t lg:border-t-0 lg:border-l border-[var(--aura-border)] pt-3 lg:pt-0 lg:pl-6 shrink-0">
            <div>SQLite Risk Event Store</div>
            <div className="mt-0.5">Configurable PoC Thresholds</div>
          </div>
        </div>
      </section>

      {/* 4. RISK ACTIVITY + 5. RECENT SAFETY EVENTS */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Risk Activity Chart (derived strictly from recorded SQLite events) */}
        <div className="lg:col-span-7 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold">Risk Activity</h2>
              <p className="text-xs text-[var(--aura-text-muted)] mt-0.5">
                {events.length === 0
                  ? 'No recorded events yet — activity reflects persisted SQLite observations'
                  : timeline.isProvisional
                    ? 'Recorded SQLite events over time (provisional sample)'
                    : 'Recorded SQLite events grouped chronologically'}
              </p>
            </div>
            <span className="font-mono text-[11px] text-[var(--aura-text-muted)]">
              SQLite Event History
            </span>
          </div>

          {timeline.points.length === 0 ? (
            <div className="flex-1 min-h-[220px] flex flex-col items-center justify-center text-center px-4 border border-dashed border-[var(--aura-border)] rounded-md space-y-2">
              <p className="text-xs text-[var(--aura-text-muted)]">
                Run a Live Analysis scenario to record safety events and populate timeline activity.
              </p>
              <button
                type="button"
                onClick={() => onLaunchScenario(heroScenarioId)}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline focus-visible:outline-2 focus-visible:outline-blue-500 rounded cursor-pointer"
              >
                Open Live Analysis
              </button>
            </div>
          ) : (
            <>
              <div className="flex-1 min-h-[210px]">
                <ResponsiveContainer width="100%" height={215}>
                  <BarChart
                    data={timeline.points}
                    margin={{ top: 8, right: 10, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(148,163,184,0.12)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: '#94A3B8', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: '#94A3B8', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F141D',
                        borderColor: 'rgba(255,255,255,0.12)',
                        borderRadius: '6px',
                        color: '#F4F6FA',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="count" name="Recorded Events" radius={[4, 4, 0, 0]} maxBarSize={38}>
                      {timeline.points.map((pt) => (
                        <Cell key={pt.label} fill={SEVERITY_HEX[pt.highestSeverity]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="pt-2 mt-2 border-t border-[var(--aura-border)] flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-[var(--aura-text-muted)] tabular-nums">
                {timeline.points.map((pt) => (
                  <span key={pt.label}>
                    {pt.label}: {pt.count} ({pt.highestSeverity})
                  </span>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Recent Safety Events */}
        <div className="lg:col-span-5 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel flex flex-col">
          <div className="px-6 py-4 border-b border-[var(--aura-border)] flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold">Recent Safety Events</h2>
              <p className="text-xs text-[var(--aura-text-muted)] mt-0.5">
                Click any event to inspect factor breakdown
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('risk-events')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <span>All Events</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 divide-y divide-[var(--aura-border)]">
            {loading ? (
              <div className="p-6 text-xs text-[var(--aura-text-muted)]">
                Loading safety events...
              </div>
            ) : recentEvents.length === 0 ? (
              <div className="p-6 text-xs text-[var(--aura-text-muted)]">
                No risk events recorded yet.
              </div>
            ) : (
              recentEvents.map((ev) => {
                const timeStr = new Date(ev.timestampIso).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                  hour12: false,
                });
                const levelLabel: Record<RiskLevel, string> = {
                  CRITICAL: 'Critical',
                  HIGH: 'High',
                  MODERATE: 'Moderate',
                  LOW: 'Low',
                };
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onSelectEvent(ev)}
                    className="w-full text-left px-6 py-3.5 hover:bg-[var(--aura-surface-elevated)] transition-colors flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <RiskIndicator level={ev.riskLevel} compact />
                        <span className="font-mono text-xs text-[var(--aura-text-muted)] tabular-nums">
                          {timeStr}
                        </span>
                      </div>
                      <div className="text-sm font-medium truncate">
                        {ev.primaryUserType} × {ev.secondaryUserType}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono text-xs font-semibold tabular-nums">
                        {levelLabel[ev.riskLevel]} · {ev.riskScore}
                      </div>
                      <div className="font-mono text-[11px] text-[var(--aura-text-muted)] tabular-nums">
                        {ev.ttcSeconds !== null ? `TTC ${ev.ttcSeconds.toFixed(1)}s` : ev.eventCode}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* 6. EMERGING RISK AREAS (Derived strictly from SQLite contexts) */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold">Emerging Risk Contexts</h2>
            <p className="text-xs text-[var(--aura-text-muted)] mt-0.5">
              Recorded road contexts prioritized by observed conflict severity
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="font-mono text-[11px] text-[var(--aura-text-muted)]">
              SQLITE EVENT CONTEXTS
            </span>
            <button
              type="button"
              onClick={() => onNavigate('hotspots')}
              className="font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-500 rounded"
            >
              <span>All Hotspots</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {emergingHotspots.length === 0 ? (
          <div className="p-6 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] text-xs text-[var(--aura-text-muted)] flex flex-wrap items-center justify-between gap-3">
            <span>
              No emerging risk contexts recorded yet. Run Live Analysis to populate SQLite context observations.
            </span>
            <button
              type="button"
              onClick={() => onLaunchScenario(heroScenarioId)}
              className="text-blue-600 dark:text-blue-400 font-medium hover:underline cursor-pointer"
            >
              Open Live Analysis
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {emergingHotspots.map((spot) => (
              <button
                key={spot.context}
                type="button"
                onClick={() =>
                  spot.scenarioId
                    ? onLaunchScenario(spot.scenarioId)
                    : onNavigate('hotspots')
                }
                className="text-left p-5 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel hover:bg-[var(--aura-surface-elevated)] transition-colors flex items-center justify-between gap-4 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="font-display text-sm font-semibold truncate">
                    {spot.context}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--aura-text-muted)]">
                    <RiskIndicator level={spot.highestSeverity} compact />
                    <span className="truncate">{spot.dominantInteraction}</span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-display text-xl font-bold tabular-nums">
                    {spot.eventCount}
                  </div>
                  <div className="text-[11px] text-[var(--aura-text-muted)]">
                    event(s)
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
