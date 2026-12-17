import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Flag,
  Loader2,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import { getScenarioById } from '../data/scenarios.ts';
import { evaluateSceneFrame, sampleScenarioActorsAtTime } from '../engine/riskEngine.ts';
import {
  askEventQuestion,
  requestEventExplanation,
  updateEventStatus,
} from '../services/api.ts';
import type { EventStatus, RiskEvent } from '../types/aura.ts';
import {
  buildDeterministicExplanation,
  buildEventEvidence,
} from '../utils/eventInvestigation.ts';
import { RiskIndicator } from './RiskIndicator.tsx';

interface EventInvestigationContentProps {
  event: RiskEvent;
  aiConfigured: boolean;
  onEventUpdated: (updated: RiskEvent) => void;
  onLaunchScenario?: (scenarioId: string) => void;
}

const EVENT_STATUS_OPTIONS: EventStatus[] = ['Recorded', 'Reviewed', 'Flagged'];

function ScenarioPreviewCanvas({ scenarioId }: { scenarioId: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scenario = useMemo(() => getScenarioById(scenarioId), [scenarioId]);

  const peakSnapshot = useMemo(() => {
    let bestT = 2.8;
    let bestScore = -1;
    for (let t = 0; t <= scenario.durationSeconds; t += 0.25) {
      const actors = sampleScenarioActorsAtTime(scenario, t);
      const { peakInteraction } = evaluateSceneFrame(actors, scenario.pixelsPerMeter);
      if (peakInteraction && peakInteraction.riskScore > bestScore) {
        bestScore = peakInteraction.riskScore;
        bestT = t;
      }
    }
    const actors = sampleScenarioActorsAtTime(scenario, bestT);
    const { peakInteraction } = evaluateSceneFrame(actors, scenario.pixelsPerMeter);
    return { bestT, actors, peakInteraction };
  }, [scenario]);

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
    ctx.fillStyle = '#0B0F17';
    ctx.fillRect(0, 0, w, h);

    // Subtle grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= w; gx += 40) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }

    // Roadways
    ctx.fillStyle = '#131A26';
    ctx.fillRect(0, 205 * sy, w, 205 * sy);
    if (
      scenario.roadLayout === 'four_way_crosswalk' ||
      scenario.roadLayout === 'urban_t_junction'
    ) {
      ctx.fillRect(465 * sx, 0, 150 * sx, h);
    }

    // Crosswalk
    const crosswalkX = scenario.roadLayout === 'dense_market_corridor' ? 545 : 505;
    ctx.fillStyle = 'rgba(241, 245, 249, 0.16)';
    for (let stripeY = 218; stripeY <= 392; stripeY += 28) {
      ctx.fillRect(crosswalkX * sx, stripeY * sy, 66 * sx, 12 * sy);
    }

    const peak = peakSnapshot.peakInteraction;
    for (const actor of peakSnapshot.actors) {
      const isPeakActor =
        peak &&
        (actor.trackId === peak.primaryTrackId ||
          actor.trackId === peak.secondaryTrackId);
      const color =
        isPeakActor && peak.riskLevel === 'CRITICAL'
          ? '#EF4444'
          : isPeakActor && peak.riskLevel === 'HIGH'
            ? '#F97316'
            : isPeakActor && peak.riskLevel === 'MODERATE'
              ? '#F59E0B'
              : '#3B82F6';

      if (actor.trail.length > 1) {
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.6;
        ctx.lineWidth = 1.5;
        actor.trail.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x * sx, pt.y * sy);
          else ctx.lineTo(pt.x * sx, pt.y * sy);
        });
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      const cx = actor.position.x * sx;
      const cy = actor.position.y * sy;
      const bw = Math.max(12, actor.bbox.width * sx);
      const bh = Math.max(10, actor.bbox.height * sy);

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh);

      ctx.font = '500 9.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(actor.trackId, cx - bw / 2, cy - bh / 2 - 4);
    }
  }, [scenario, peakSnapshot]);

  return (
    <div className="rounded-md border border-[var(--aura-border)] overflow-hidden bg-[#0B0F17]">
      <canvas
        ref={canvasRef}
        width={480}
        height={210}
        aria-label={`Scene reference diagram for ${scenario.name}`}
        className="w-full h-auto block"
      />
      <div className="px-3.5 py-2 border-t border-[var(--aura-border)] bg-[var(--aura-surface-elevated)] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--aura-text-muted)]">
        <span>SCENARIO: {scenario.name.toUpperCase()}</span>
        <span>Illustrative PoC reference · t={peakSnapshot.bestT.toFixed(1)}s</span>
      </div>
    </div>
  );
}

export function EventInvestigationContent({
  event,
  aiConfigured,
  onEventUpdated,
  onLaunchScenario,
}: EventInvestigationContentProps) {
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [explaining, setExplaining] = useState(false);
  const [explainFallbackNote, setExplainFallbackNote] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaHistory, setQaHistory] = useState<Array<{ q: string; a: string }>>([]);
  const [qaError, setQaError] = useState<string | null>(null);

  // Reset Q&A & transient notices when switching to a different event
  useEffect(() => {
    setQaHistory([]);
    setQaError(null);
    setStatusError(null);
    setExplainFallbackNote(null);
    setQuestion('');
  }, [event.id]);

  const evidence = useMemo(() => buildEventEvidence(event), [event]);
  const deterministicNarrative = useMemo(
    () => buildDeterministicExplanation(event),
    [event]
  );

  const handleStatusChange = async (nextStatus: EventStatus) => {
    if (nextStatus === event.status || updatingStatus) return;
    setUpdatingStatus(true);
    setStatusError(null);
    try {
      const updated = await updateEventStatus(event.id, nextStatus);
      onEventUpdated(updated);
    } catch (err: unknown) {
      setStatusError(
        err instanceof Error ? err.message : 'Unable to update event status.'
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleGenerateBriefing = async () => {
    setExplaining(true);
    setExplainFallbackNote(null);
    try {
      const res = await requestEventExplanation(event.id);
      onEventUpdated(res.event);
    } catch {
      setExplainFallbackNote(
        'Gemini explanation service is currently unavailable; displaying deterministic evidence explanation.'
      );
    } finally {
      setExplaining(false);
    }
  };

  const handleAsk = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length < 3) return;
    setAsking(true);
    setQaError(null);
    try {
      const res = await askEventQuestion(event.id, trimmed);
      setQaHistory((prev) => [...prev, { q: trimmed, a: res.answer }]);
      setQuestion('');
    } catch (err: unknown) {
      setQaError(
        err instanceof Error
          ? `${err.message} Deterministic telemetry remains visible in the Evidence panel.`
          : 'Unable to answer question right now.'
      );
    } finally {
      setAsking(false);
    }
  };

  const hasKnownScenario =
    event.dataOrigin === 'DEMO_SCENARIO' &&
    [
      'scenario_critical',
      'scenario_moderate',
      'scenario_safe',
      'scenario_mixed',
    ].includes(event.scenarioId);

  return (
    <div className="space-y-6">
      {/* Header Summary + Status Controls */}
      <div className="pb-5 border-b border-[var(--aura-border)] space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <div className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
              EVENT {event.eventCode}
            </div>
            <div className="mt-1.5 flex items-center gap-3">
              <RiskIndicator level={event.riskLevel} />
            </div>
          </div>

          <div className="text-right">
            <div className="font-display text-3xl font-bold tabular-nums leading-none">
              {event.riskScore}
              <span className="text-base font-normal text-[var(--aura-text-muted)]">
                {' '}
                / 100
              </span>
            </div>
            <div className="mt-1 font-mono text-[11px] text-[var(--aura-text-muted)] tabular-nums">
              {new Date(event.timestampIso).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false,
              })}
            </div>
          </div>
        </div>

        {/* Event State Toggle (Recorded | Reviewed | Flagged) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="font-mono text-[11px] text-[var(--aura-text-muted)]">
            Event status
          </span>
          <div
            className="inline-flex items-center p-0.5 rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)]"
            role="group"
            aria-label="Event investigation status"
          >
            {EVENT_STATUS_OPTIONS.map((st) => {
              const active = event.status === st;
              return (
                <button
                  key={st}
                  type="button"
                  disabled={updatingStatus}
                  onClick={() => handleStatusChange(st)}
                  aria-pressed={active}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                    active
                      ? st === 'Flagged'
                        ? 'bg-red-600 text-white'
                        : st === 'Reviewed'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-blue-600 text-white'
                      : 'text-[var(--aura-text-muted)] hover:text-[var(--aura-text)]'
                  }`}
                >
                  {st === 'Flagged' && <Flag className="w-3 h-3" aria-hidden="true" />}
                  <span>{st}</span>
                </button>
              );
            })}
          </div>
        </div>
        {statusError && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {statusError}
          </p>
        )}
      </div>

      {/* Interaction & What Happened */}
      <section className="space-y-4">
        <div>
          <h3 className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
            Interaction
          </h3>
          <div className="mt-1 font-display text-base font-semibold">
            {event.primaryUserType} × {event.secondaryUserType}
          </div>
          <div className="mt-0.5 font-mono text-xs text-[var(--aura-text-muted)]">
            {event.primaryTrackId} ↔ {event.secondaryTrackId} · {event.locationLabel}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
              What happened?
            </h3>
            <button
              type="button"
              onClick={handleGenerateBriefing}
              disabled={explaining}
              className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
            >
              {explaining ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Sparkles className="w-3 h-3" aria-hidden="true" />
              )}
              <span>
                {event.aiExplanation
                  ? 'Refresh Gemini explanation'
                  : aiConfigured
                    ? 'Generate Gemini explanation'
                    : 'Try Gemini explanation'}
              </span>
            </button>
          </div>

          <p className="text-sm text-[var(--aura-text)] leading-relaxed whitespace-pre-line">
            {event.aiExplanation || event.reason || deterministicNarrative}
          </p>

          {!event.aiExplanation && (
            <p className="text-[11px] font-mono text-[var(--aura-text-muted)]">
              {explainFallbackNote ??
                'Showing deterministic explanation derived strictly from structured telemetry.'}
            </p>
          )}
        </div>
      </section>

      {/* Evidence Panel */}
      <section className="pt-5 border-t border-[var(--aura-border)] space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold">Evidence</h3>
          <span className="font-mono text-[11px] text-[var(--aura-text-muted)]">
            Confidence: {event.confidenceLabel}
          </span>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] p-4">
          <div className="flex items-center justify-between sm:block">
            <dt className="text-[var(--aura-text-muted)]">Trajectory conflict</dt>
            <dd className="sm:mt-0.5 font-medium">{evidence.trajectoryConflictText}</dd>
          </div>
          <div className="flex items-center justify-between sm:block">
            <dt className="text-[var(--aura-text-muted)]">Relative proximity</dt>
            <dd className="sm:mt-0.5 font-medium">{evidence.relativeProximity}</dd>
          </div>
          <div className="flex items-center justify-between sm:block">
            <dt className="text-[var(--aura-text-muted)]">Relative movement</dt>
            <dd className="sm:mt-0.5 font-medium">{evidence.relativeMovement}</dd>
          </div>
          <div className="flex items-center justify-between sm:block">
            <dt className="text-[var(--aura-text-muted)]">TTC signal</dt>
            <dd className="sm:mt-0.5 font-mono font-semibold tabular-nums">
              {evidence.ttcText}
            </dd>
          </div>
          <div className="sm:col-span-2 flex items-center justify-between pt-2 border-t border-[var(--aura-border)]">
            <dt className="text-[var(--aura-text-muted)]">Risk score</dt>
            <dd className="font-mono font-semibold tabular-nums">{evidence.riskScore} / 100</dd>
          </div>
        </dl>

        <div className="space-y-2">
          <div className="font-mono text-[11px] tracking-[0.1em] uppercase text-[var(--aura-text-muted)]">
            Contributing factors
          </div>
          <div className="rounded-md border border-[var(--aura-border)] divide-y divide-[var(--aura-border)] font-mono text-xs">
            {[
              { label: 'Trajectory conflict', value: event.breakdown.trajectoryConflict },
              { label: 'Closing speed', value: event.breakdown.closingSpeed },
              { label: 'Proximity', value: event.breakdown.proximity },
              { label: 'TTC signal', value: event.breakdown.ttcSignal },
              { label: 'Vulnerable user', value: event.breakdown.vulnerableUserWeight },
            ].map((item) => (
              <div key={item.label} className="px-3.5 py-2 flex items-center justify-between">
                <span className="text-[var(--aura-text-muted)]">{item.label}</span>
                <span className="tabular-nums font-medium">+{item.value}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Event Timeline */}
      {event.timeline.length > 0 && (
        <section className="pt-5 border-t border-[var(--aura-border)] space-y-3">
          <h3 className="font-display text-sm font-semibold">Event Timeline</h3>
          <ol className="divide-y divide-[var(--aura-border)]">
            {event.timeline.map((step, idx) => (
              <li
                key={`${step.timeLabel}-${idx}`}
                className="py-2 flex items-start justify-between gap-3 text-xs"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="font-mono text-[var(--aura-text-muted)] tabular-nums shrink-0 pt-0.5">
                    {step.timeLabel}
                  </span>
                  <span className="text-[var(--aura-text)] leading-relaxed">
                    {step.message}
                  </span>
                </div>
                <RiskIndicator level={step.level} compact />
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Possible Intervention */}
      <section className="pt-5 border-t border-[var(--aura-border)] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold">Possible Intervention</h3>
          <span className="font-mono text-[10.5px] tracking-[0.08em] uppercase text-[var(--aura-text-muted)]">
            DECISION-SUPPORT SUGGESTION
          </span>
        </div>
        <ul className="space-y-1.5 text-sm text-[var(--aura-text-muted)] list-disc pl-5">
          {event.recommendedInterventions.map((rec, i) => (
            <li key={i} className="leading-relaxed">
              {rec}
            </li>
          ))}
        </ul>
      </section>

      {/* Video / Scene Reference */}
      <section className="pt-5 border-t border-[var(--aura-border)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold">Scene Reference</h3>
          {hasKnownScenario && onLaunchScenario && (
            <button
              type="button"
              onClick={() => onLaunchScenario(event.scenarioId)}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Replay in Live Analysis</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {hasKnownScenario ? (
          <ScenarioPreviewCanvas scenarioId={event.scenarioId} />
        ) : (
          <div className="p-4 rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] text-xs text-[var(--aura-text-muted)] space-y-1">
            <div className="font-mono font-semibold text-[var(--aura-text)]">
              SOURCE: UPLOADED VIDEO FRAME
            </div>
            <p>
              Recorded from user-supplied video frame inspection ({event.scenarioName}).
            </p>
          </div>
        )}
      </section>

      {/* Event Provenance */}
      <section className="pt-5 border-t border-[var(--aura-border)] space-y-3">
        <h3 className="font-display text-sm font-semibold">Event Provenance</h3>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] p-4">
          <div className="flex items-center justify-between sm:block">
            <dt className="text-[var(--aura-text-muted)]">Source</dt>
            <dd className="sm:mt-0.5 font-medium">
              {event.dataOrigin === 'DEMO_SCENARIO'
                ? 'Illustrative PoC Scenario'
                : 'Uploaded Road Footage'}
            </dd>
          </div>
          <div className="flex items-center justify-between sm:block">
            <dt className="text-[var(--aura-text-muted)]">Analysis</dt>
            <dd className="sm:mt-0.5 font-medium">AURA Risk Engine</dd>
          </div>
          <div className="flex items-center justify-between sm:block">
            <dt className="text-[var(--aura-text-muted)]">AI enrichment</dt>
            <dd className="sm:mt-0.5 font-medium">
              {event.aiExplanation ? 'Gemini' : 'Deterministic fallback'}
            </dd>
          </div>
          <div className="flex items-center justify-between sm:block">
            <dt className="text-[var(--aura-text-muted)]">Persistence</dt>
            <dd className="sm:mt-0.5 font-medium">Local SQLite</dd>
          </div>
        </dl>
      </section>

      {/* Interactive Analyst Q&A */}
      <section className="pt-5 border-t border-[var(--aura-border)] space-y-3">
        <h3 className="font-display text-sm font-semibold">Investigate with AURA</h3>
        <form onSubmit={handleAsk} className="flex flex-col sm:flex-row gap-2">
          <label htmlFor={`event-qa-${event.id}`} className="sr-only">
            Ask a question about this event
          </label>
          <input
            id={`event-qa-${event.id}`}
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder='Ask e.g. "Why was this interaction flagged?"'
            maxLength={400}
            className="flex-1 px-3 py-2 text-sm rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] text-[var(--aura-text)] placeholder:text-[var(--aura-text-muted)] focus:outline-2 focus:outline-blue-500"
          />
          <button
            type="submit"
            disabled={asking || question.trim().length < 3}
            className="px-4 py-2 text-xs font-semibold rounded-md border border-[var(--aura-border)] hover:bg-[var(--aura-surface-elevated)] disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {asking ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>Ask AURA</span>
          </button>
        </form>

        {qaError && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {qaError}
          </p>
        )}

        {qaHistory.length > 0 && (
          <div className="space-y-2.5">
            {qaHistory.map((item, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-md border border-[var(--aura-border)] space-y-1 text-sm"
              >
                <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  Q: {item.q}
                </div>
                <div className="text-[var(--aura-text)] leading-relaxed whitespace-pre-line">
                  {item.a}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
