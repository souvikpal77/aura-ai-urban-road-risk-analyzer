import { useEffect, useMemo, useRef, useState } from 'react';
import { getScenarioById } from '../data/scenarios.ts';
import { evaluateSceneFrame, sampleScenarioActorsAtTime } from '../engine/riskEngine.ts';

/**
 * Signature road-intelligence centerpiece for the AURA landing hero.
 * Communicates Detection -> Tracking -> Trajectory -> Risk in slow, restrained motion.
 */
export function AuraVisionHeroPanel() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scenario = useMemo(() => getScenarioById('scenario_critical'), []);
  const [simTime, setSimTime] = useState<number>(3.05);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      setSimTime(3.15);
      return;
    }

    let animId = 0;
    let lastMs = performance.now();

    // Slow, controlled 0.38x loop across the pre-conflict and escalation window (1.4s -> 4.6s)
    const WINDOW_START = 1.4;
    const WINDOW_END = 4.6;

    const tick = (nowMs: number) => {
      const dt = ((nowMs - lastMs) / 1000) * 0.38;
      lastMs = nowMs;
      setSimTime((prev) => {
        const next = prev + dt;
        return next >= WINDOW_END ? WINDOW_START : next;
      });
      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, []);

  const actors = useMemo(
    () => sampleScenarioActorsAtTime(scenario, simTime),
    [scenario, simTime]
  );

  const { peakInteraction } = useMemo(
    () => evaluateSceneFrame(actors, scenario.pixelsPerMeter),
    [actors, scenario.pixelsPerMeter]
  );

  const isConflictActive = Boolean(
    peakInteraction && (peakInteraction.trajectoryConflict || peakInteraction.riskScore >= 40)
  );
  const isElevated = Boolean(peakInteraction && peakInteraction.riskScore >= 60);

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

    // Charcoal road-intelligence canvas
    ctx.fillStyle = '#090D14';
    ctx.fillRect(0, 0, w, h);

    // Subtle spatial reference grid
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

    // Simplified intersection geometry
    ctx.fillStyle = '#111722';
    ctx.fillRect(0, 208 * sy, w, 200 * sy);
    ctx.fillRect(468 * sx, 0, 146 * sx, h);

    // Subtle curb edges
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.12)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, 208 * sy);
    ctx.lineTo(w, 208 * sy);
    ctx.moveTo(0, 408 * sy);
    ctx.lineTo(w, 408 * sy);
    ctx.stroke();

    // Dashed centerline
    ctx.save();
    ctx.setLineDash([12, 12]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 308 * sy);
    ctx.lineTo(465 * sx, 308 * sy);
    ctx.moveTo(616 * sx, 308 * sy);
    ctx.lineTo(w, 308 * sy);
    ctx.stroke();
    ctx.restore();

    // Crosswalk bars
    ctx.fillStyle = 'rgba(241, 245, 249, 0.13)';
    for (let stripeY = 220; stripeY <= 392; stripeY += 26) {
      ctx.fillRect(508 * sx, stripeY * sy, 64 * sx, 11 * sy);
    }

    // Highlighted interaction zone around convergence point
    const zoneProgress = Math.max(0, Math.min(1, (simTime - 1.6) / 1.5));
    const zoneStroke = isElevated
      ? `rgba(239, 68, 68, ${0.22 + zoneProgress * 0.25})`
      : isConflictActive
        ? `rgba(245, 158, 11, ${0.18 + zoneProgress * 0.22})`
        : 'rgba(59, 130, 246, 0.18)';
    const zoneFill = isElevated
      ? 'rgba(239, 68, 68, 0.06)'
      : isConflictActive
        ? 'rgba(245, 158, 11, 0.05)'
        : 'rgba(59, 130, 246, 0.03)';

    ctx.save();
    ctx.fillStyle = zoneFill;
    ctx.strokeStyle = zoneStroke;
    ctx.setLineDash([4, 5]);
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.ellipse(534 * sx, 295 * sy, 84 * sx, 68 * sy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Draw historical trails + progressive predicted trajectory paths
    const drawRatio = 0.45 + 0.55 * zoneProgress;
    for (const actor of actors) {
      const isPeakActor =
        peakInteraction &&
        (actor.trackId === peakInteraction.primaryTrackId ||
          actor.trackId === peakInteraction.secondaryTrackId);

      const accent =
        isPeakActor && isElevated
          ? '#EF4444'
          : isPeakActor && isConflictActive
            ? '#F59E0B'
            : '#3B82F6';

      if (actor.trail.length > 1) {
        ctx.beginPath();
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.4;
        ctx.lineWidth = 1.5;
        actor.trail.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x * sx, pt.y * sy);
          else ctx.lineTo(pt.x * sx, pt.y * sy);
        });
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      if (actor.predictedPath.length > 1) {
        const startPt = actor.predictedPath[0];
        const endPt = actor.predictedPath[actor.predictedPath.length - 1];
        const projX = startPt.x + (endPt.x - startPt.x) * drawRatio;
        const projY = startPt.y + (endPt.y - startPt.y) * drawRatio;

        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(startPt.x * sx, startPt.y * sy);
        ctx.lineTo(projX * sx, projY * sy);
        ctx.stroke();
        ctx.restore();

        // Subtle trajectory endpoint node
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.8;
        ctx.beginPath();
        ctx.arc(projX * sx, projY * sy, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    // Proximity line between PED-17 and 2W-24
    if (peakInteraction && isConflictActive) {
      const a = actors.find((x) => x.trackId === peakInteraction.primaryTrackId);
      const b = actors.find((x) => x.trackId === peakInteraction.secondaryTrackId);
      if (a && b) {
        const lineColor = isElevated ? '#EF4444' : '#F59E0B';
        ctx.save();
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(a.position.x * sx, a.position.y * sy);
        ctx.lineTo(b.position.x * sx, b.position.y * sy);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Thin detection boundaries + realistic simplified geometry + track IDs
    const pulseAlpha = 0.72 + 0.25 * Math.sin(simTime * 3.5);
    for (const actor of actors) {
      const cx = actor.position.x * sx;
      const cy = actor.position.y * sy;
      const bw = actor.bbox.width * sx;
      const bh = actor.bbox.height * sy;
      const bx = cx - bw / 2;
      const by = cy - bh / 2;

      const isPeakActor =
        peakInteraction &&
        (actor.trackId === peakInteraction.primaryTrackId ||
          actor.trackId === peakInteraction.secondaryTrackId);

      const frameColor =
        isPeakActor && isElevated
          ? '#EF4444'
          : isPeakActor && isConflictActive
            ? '#F59E0B'
            : actor.category === 'Pedestrian' || actor.category === 'Two-wheeler'
              ? '#60A5FA'
              : '#94A3B8';

      // Clean silhouette
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((actor.headingDeg * Math.PI) / 180);
      if (actor.category === 'Pedestrian') {
        ctx.fillStyle = 'rgba(241, 245, 249, 0.82)';
        ctx.beginPath();
        ctx.arc(0, 0, Math.min(bw, bh) * 0.23, 0, Math.PI * 2);
        ctx.fill();
      } else if (actor.category === 'Two-wheeler') {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
        ctx.fillRect(-bw * 0.34, -bh * 0.16, bw * 0.68, bh * 0.32);
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
        ctx.fillRect(-bw * 0.38, -bh * 0.34, bw * 0.76, bh * 0.68);
      }
      ctx.restore();

      // Subtle corner-bracket detection frame
      ctx.strokeStyle = frameColor;
      ctx.globalAlpha = 0.28 * pulseAlpha;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, bw, bh);

      ctx.globalAlpha = pulseAlpha;
      const tick = 5;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(bx, by + tick);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + tick, by);
      ctx.moveTo(bx + bw - tick, by);
      ctx.lineTo(bx + bw, by);
      ctx.lineTo(bx + bw, by + tick);
      ctx.moveTo(bx, by + bh - tick);
      ctx.lineTo(bx, by + bh);
      ctx.lineTo(bx + tick, by + bh);
      ctx.moveTo(bx + bw - tick, by + bh);
      ctx.lineTo(bx + bw, by + bh);
      ctx.lineTo(bx + bw, by + bh - tick);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Crisp track label
      ctx.font = '500 10.5px "IBM Plex Mono", monospace';
      const label = actor.trackId;
      const lw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(9, 13, 20, 0.88)';
      ctx.fillRect(bx, by - 17, lw + 8, 15);
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(label, bx + 4, by - 6);
    }
  }, [actors, peakInteraction, isConflictActive, isElevated, simTime]);

  const displayTtc =
    peakInteraction?.ttcSeconds !== null && peakInteraction?.ttcSeconds !== undefined
      ? `${peakInteraction.ttcSeconds.toFixed(1)}s`
      : '—';

  return (
    <div className="rounded-lg border border-white/[0.1] bg-[#0F141D] shadow-[0_20px_50px_-24px_rgba(0,0,0,0.8)] overflow-hidden flex flex-col">
      {/* Top Status Strip */}
      <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-4">
        <span className="font-mono text-[11px] font-semibold tracking-[0.14em] uppercase text-slate-300">
          AURA VISION
        </span>
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tracking-[0.12em] uppercase text-emerald-400">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
          <span>ANALYSIS READY</span>
        </span>
      </div>

      {/* Road-Intelligence Canvas */}
      <div className="relative bg-[#090D14]">
        <canvas
          ref={canvasRef}
          width={800}
          height={480}
          aria-label="AURA Vision road-scene detection, tracking, and trajectory conflict preview"
          className="w-full h-auto block"
        />

        {/* Restrained Infrastructure Telemetry Readout Overlay */}
        <div className="border-t border-white/[0.08] bg-[#0C111A]/95 px-4 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.12em] uppercase">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isElevated
                    ? 'bg-red-500'
                    : isConflictActive
                      ? 'bg-amber-400'
                      : 'bg-blue-400'
                }`}
                aria-hidden="true"
              />
              <span
                className={
                  isElevated
                    ? 'text-red-400 font-semibold'
                    : isConflictActive
                      ? 'text-amber-300 font-semibold'
                      : 'text-slate-300'
                }
              >
                {isConflictActive ? 'RISK DETECTED' : 'MONITORING'}
              </span>
            </div>
            <div className="text-xs text-slate-400">
              {isConflictActive
                ? 'Potential Conflict · Pedestrian × Two-wheeler'
                : 'Tracking nominal trajectories'}
            </div>
          </div>

          <div className="flex items-center gap-6 font-mono">
            <div className="text-right">
              <div className="text-[10px] tracking-[0.12em] uppercase text-slate-500">
                TTC
              </div>
              <div
                className={`text-base font-semibold tabular-nums ${
                  isElevated
                    ? 'text-red-400'
                    : isConflictActive
                      ? 'text-amber-300'
                      : 'text-slate-200'
                }`}
              >
                {displayTtc}
              </div>
            </div>

            <div className="text-right border-l border-white/[0.08] pl-5">
              <div className="text-[10px] tracking-[0.12em] uppercase text-slate-500">
                SCORE
              </div>
              <div className="text-base font-semibold tabular-nums text-white">
                {peakInteraction ? `${peakInteraction.riskScore}` : '—'}
                <span className="text-xs font-normal text-slate-500">/100</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle Footer Metadata */}
      <div className="px-4 py-2.5 border-t border-white/[0.08] bg-[#0B0E14] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
        <span>PED-17 · 2W-24 · CAR-08</span>
        <span>DEMO SCENARIO · Junction A</span>
      </div>
    </div>
  );
}
