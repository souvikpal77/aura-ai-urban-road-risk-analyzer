import { useMemo } from 'react';
import { ArrowRight, MapPin } from 'lucide-react';
import type { RiskEvent } from '../types/aura.ts';
import { computeHotspotContexts } from '../utils/insightsAnalytics.ts';
import { RiskIndicator } from './RiskIndicator.tsx';

interface HotspotsPageProps {
  events: RiskEvent[];
  onLaunchScenario: (scenarioId: string) => void;
  onOpenLiveAnalysis: () => void;
  onOpenInsights: () => void;
}

export function HotspotsPage({
  events,
  onLaunchScenario,
  onOpenLiveAnalysis,
  onOpenInsights,
}: HotspotsPageProps) {
  const hotspots = useMemo(() => computeHotspotContexts(events), [events]);

  return (
    <div className="space-y-6 aura-enter">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[var(--aura-border)]">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            Emerging Risk Contexts
          </h1>
          <p className="text-sm text-[var(--aura-text-muted)] mt-1">
            Hotspot intelligence inferred strictly from recorded SQLite event context metadata.
          </p>
        </div>
        <div className="flex items-center gap-3 font-mono text-xs text-[var(--aura-text-muted)]">
          <span>POC HOTSPOT INTELLIGENCE</span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onOpenInsights}
            className="text-blue-600 dark:text-blue-400 hover:underline font-sans font-medium cursor-pointer"
          >
            View Full Safety Intelligence
          </button>
        </div>
      </header>

      <div className="p-4 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] text-xs text-[var(--aura-text-muted)] leading-relaxed">
        <span className="font-semibold text-[var(--aura-text)]">
          Geographic Transparency Notice:{' '}
        </span>
        Hotspots are inferred only from available recorded event context ({events.length} SQLite event(s)). Geographic hotspot analysis requires location-enabled observations.
      </div>

      {hotspots.length === 0 ? (
        <section className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-12 text-center space-y-3">
          <MapPin className="w-6 h-6 text-[var(--aura-text-muted)] mx-auto" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold">
            No hotspot contexts recorded yet
          </h2>
          <p className="text-xs text-[var(--aura-text-muted)] max-w-md mx-auto">
            Run a Live Analysis scenario to record safety events. Recorded locations and scenarios will aggregate here automatically.
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={onOpenLiveAnalysis}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md cursor-pointer"
            >
              Open Live Analysis
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {hotspots.map((spot, idx) => (
            <article
              key={spot.context}
              className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 flex flex-col justify-between space-y-5"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="font-mono text-xs text-[var(--aura-text-muted)]">
                      CONTEXT #{idx + 1} · {spot.originType.toUpperCase()}
                    </div>
                    <h2 className="mt-1 font-display text-lg font-semibold">
                      {spot.context}
                    </h2>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-display text-2xl font-bold tabular-nums">
                      {spot.eventCount}
                    </div>
                    <div className="text-[11px] text-[var(--aura-text-muted)]">
                      recorded event(s)
                    </div>
                  </div>
                </div>

                <dl className="grid grid-cols-3 gap-4 py-4 border-y border-[var(--aura-border)] text-xs">
                  <div>
                    <dt className="text-[var(--aura-text-muted)]">Dominant pair</dt>
                    <dd className="mt-1 font-medium">{spot.dominantInteraction}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--aura-text-muted)]">Highest severity</dt>
                    <dd className="mt-1">
                      <RiskIndicator level={spot.highestSeverity} compact />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--aura-text-muted)]">Average risk</dt>
                    <dd className="mt-1 font-mono font-semibold tabular-nums">
                      {spot.avgRiskScore} / 100
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="pt-2 flex items-center justify-between gap-3 text-xs">
                <span className="font-mono text-[var(--aura-text-muted)] tabular-nums">
                  {spot.criticalCount} Critical · {spot.highCount} High · {spot.moderateCount} Moderate
                </span>
                {spot.scenarioId && (
                  <button
                    type="button"
                    onClick={() => onLaunchScenario(spot.scenarioId!)}
                    className="inline-flex items-center gap-1.5 font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    <span>Inspect Scenario</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
