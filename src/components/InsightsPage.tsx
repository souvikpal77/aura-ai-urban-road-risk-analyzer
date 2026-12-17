import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Loader2,
  MapPin,
  Sparkles,
} from 'lucide-react';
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
import { DEFAULT_RISK_ENGINE_CONFIG } from '../engine/riskEngine.ts';
import { requestInsightsBrief } from '../services/api.ts';
import type { RiskEngineConfig, RiskEvent, RiskLevel } from '../types/aura.ts';
import {
  buildDeterministicInsightsBrief,
  computeEventsOverTime,
  computeHotspotContexts,
  computeInsightsSummary,
  computeInteractionIntelligence,
  computePeakPeriods,
  computeRiskDistribution,
  generatePatternRecommendations,
  type InsightsBriefNarrative,
} from '../utils/insightsAnalytics.ts';
import { getRiskBarColor, RiskIndicator } from './RiskIndicator.tsx';

interface InsightsPageProps {
  events: RiskEvent[];
  aiConfigured: boolean;
  riskConfig?: RiskEngineConfig;
  onOpenLiveAnalysis: () => void;
  onLaunchScenario: (scenarioId: string) => void;
}

const SEVERITY_COLORS: Record<RiskLevel, string> = {
  CRITICAL: '#EF4444',
  HIGH: '#F97316',
  MODERATE: '#F59E0B',
  LOW: '#10B981',
};

function formatTwoDigits(n: number): string {
  return String(n).padStart(2, '0');
}

export function InsightsPage({
  events,
  aiConfigured,
  riskConfig = DEFAULT_RISK_ENGINE_CONFIG,
  onOpenLiveAnalysis,
  onLaunchScenario,
}: InsightsPageProps) {
  const summary = useMemo(() => computeInsightsSummary(events), [events]);
  const distribution = useMemo(() => computeRiskDistribution(events), [events]);
  const timeline = useMemo(() => computeEventsOverTime(events), [events]);
  const interactions = useMemo(() => computeInteractionIntelligence(events), [events]);
  const peakPeriods = useMemo(() => computePeakPeriods(events), [events]);
  const hotspots = useMemo(() => computeHotspotContexts(events), [events]);
  const recommendations = useMemo(
    () => generatePatternRecommendations(events),
    [events]
  );

  const deterministicBrief = useMemo(
    () => buildDeterministicInsightsBrief(summary, hotspots, recommendations),
    [summary, hotspots, recommendations]
  );

  const [geminiBrief, setGeminiBrief] = useState<InsightsBriefNarrative | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefFallbackNote, setBriefFallbackNote] = useState<string | null>(null);

  // Reset AI brief if event count changes so narrative stays synchronized with SQLite
  useEffect(() => {
    setGeminiBrief(null);
    setBriefFallbackNote(null);
  }, [events.length]);

  const activeBrief = geminiBrief ?? deterministicBrief;

  const handleGenerateBrief = async () => {
    if (events.length === 0 || briefLoading) return;
    setBriefLoading(true);
    setBriefFallbackNote(null);
    try {
      const res = await requestInsightsBrief();
      setGeminiBrief(res.brief);
    } catch {
      setGeminiBrief(null);
      setBriefFallbackNote(
        'Gemini service unavailable; showing deterministic fallback brief computed from SQLite events.'
      );
    } finally {
      setBriefLoading(false);
    }
  };

  // Empty State (Section 12)
  if (events.length === 0) {
    return (
      <div className="space-y-6 aura-enter">
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[var(--aura-border)]">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight">
              Safety Intelligence
            </h1>
            <p className="text-sm text-[var(--aura-text-muted)] mt-1">
              Turn recorded road-risk events into actionable safety insights.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 font-mono text-xs text-[var(--aura-text-muted)]">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            <span>LIVE EVENT DATA · SQLite · 0 events</span>
          </div>
        </header>

        <section
          aria-label="No recorded events"
          className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-12 text-center max-w-2xl mx-auto space-y-4"
        >
          <h2 className="font-display text-lg font-semibold">
            No recorded risk events yet
          </h2>
          <p className="text-sm text-[var(--aura-text-muted)] leading-relaxed">
            Run a Live Analysis scenario to generate safety events. Once events are recorded, AURA will surface severity patterns, interaction trends, and emerging risk contexts here.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenLiveAnalysis}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Open Live Analysis</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-7 aura-enter">
      {/* 2. HEADER */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[var(--aura-border)]">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            Safety Intelligence
          </h1>
          <p className="text-sm text-[var(--aura-text-muted)] mt-1">
            Turn recorded road-risk events into actionable safety insights.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-[var(--aura-text-muted)]">
          <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            <span>LIVE EVENT DATA · SQLite</span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{summary.total} recorded event(s)</span>
        </div>
      </header>

      {/* Low-Data Honesty Banner (Section 12) */}
      {summary.isLowData && (
        <div
          role="note"
          className="px-4 py-3 rounded-lg border border-amber-500/30 bg-amber-500/8 text-xs text-[var(--aura-text)] flex flex-wrap items-center justify-between gap-2"
        >
          <div>
            <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 mr-2">
              LIMITED SAMPLE
            </span>
            <span>
              Insights are based on {summary.total} recorded AURA event(s) ({summary.dataOriginSummary}) and should be treated as provisional.
            </span>
          </div>
        </div>
      )}

      {/* 3. EXECUTIVE SUMMARY */}
      <section aria-label="Executive safety summary">
        <div className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-[var(--aura-border)]">
          <div className="p-4 sm:p-5">
            <div className="font-mono text-[10.5px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
              TOTAL EVENTS
            </div>
            <div className="mt-1.5 font-display text-2xl font-bold tabular-nums">
              {formatTwoDigits(summary.total)}
            </div>
            <div className="mt-1 text-[11px] text-[var(--aura-text-muted)] truncate">
              {summary.dataOriginSummary}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="font-mono text-[10.5px] tracking-[0.12em] uppercase text-red-600 dark:text-red-400">
              CRITICAL
            </div>
            <div className="mt-1.5 font-display text-2xl font-bold tabular-nums">
              {formatTwoDigits(summary.critical)}
            </div>
            <div className="mt-1 text-[11px] text-[var(--aura-text-muted)] tabular-nums">
              Score ≥ {riskConfig.thresholds.criticalMin}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="font-mono text-[10.5px] tracking-[0.12em] uppercase text-orange-600 dark:text-orange-400">
              HIGH RISK
            </div>
            <div className="mt-1.5 font-display text-2xl font-bold tabular-nums">
              {formatTwoDigits(summary.high)}
            </div>
            <div className="mt-1 text-[11px] text-[var(--aura-text-muted)] tabular-nums">
              Score {riskConfig.thresholds.highMin}–{riskConfig.thresholds.criticalMin - 1}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="font-mono text-[10.5px] tracking-[0.12em] uppercase text-amber-600 dark:text-amber-400">
              MODERATE
            </div>
            <div className="mt-1.5 font-display text-2xl font-bold tabular-nums">
              {formatTwoDigits(summary.moderate)}
            </div>
            <div className="mt-1 text-[11px] text-[var(--aura-text-muted)] tabular-nums">
              Score {riskConfig.thresholds.moderateMin}–{riskConfig.thresholds.highMin - 1}
            </div>
          </div>

          <div className="p-4 sm:p-5 col-span-2 sm:col-span-1">
            <div className="font-mono text-[10.5px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
              MOST FREQUENT PAIR
            </div>
            <div className="mt-1.5 font-display text-sm font-semibold leading-snug">
              {summary.mostFrequentInteraction?.label ?? '—'}
            </div>
            <div className="mt-1 font-mono text-[11px] text-[var(--aura-text-muted)] tabular-nums">
              {summary.mostFrequentInteraction
                ? `${summary.mostFrequentInteraction.count} event(s)`
                : 'No interaction data'}
            </div>
          </div>

          <div className="p-4 sm:p-5 col-span-2 sm:col-span-1">
            <div className="font-mono text-[10.5px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
              PEAK-RISK PERIOD
            </div>
            <div className="mt-1.5 font-display text-sm font-semibold leading-snug">
              {summary.peakRiskPeriod
                ? summary.peakRiskPeriod.period
                : 'Insufficient recorded events'}
            </div>
            <div className="mt-1 font-mono text-[11px] text-[var(--aura-text-muted)] tabular-nums">
              {summary.peakRiskPeriod
                ? `${summary.peakRiskPeriod.count} event(s) · ${summary.peakRiskPeriod.highestSeverity}`
                : 'Requires ≥ 3 timestamped events'}
            </div>
          </div>
        </div>
      </section>

      {/* 4. RISK DISTRIBUTION + 5. RISK EVENTS OVER TIME */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Risk Distribution */}
        <section
          aria-label="Severity distribution of recorded events"
          className="lg:col-span-5 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 flex flex-col justify-between space-y-5"
        >
          <div>
            <h2 className="font-display text-base font-semibold">Risk Distribution</h2>
            <p className="text-xs text-[var(--aura-text-muted)] mt-0.5">
              Recorded SQLite events grouped by deterministic AURA severity tier.
            </p>
          </div>

          {/* Segmented proportional bar */}
          <div className="space-y-4">
            <div
              className="h-3 w-full rounded-md overflow-hidden bg-[var(--aura-surface-elevated)] flex"
              role="img"
              aria-label={`Severity distribution across ${summary.total} events: ${distribution
                .map((d) => `${d.level} ${d.count}`)
                .join(', ')}`}
            >
              {distribution.map((item) => {
                if (item.count === 0) return null;
                const widthPct = (item.count / Math.max(1, summary.total)) * 100;
                return (
                  <div
                    key={item.level}
                    className={getRiskBarColor(item.level)}
                    style={{ width: `${widthPct}%` }}
                    title={`${item.level}: ${item.count}`}
                  />
                );
              })}
            </div>

            <div className="space-y-3">
              {distribution.map((item) => {
                const widthPct = (item.count / Math.max(1, summary.total)) * 100;
                return (
                  <div key={item.level} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <RiskIndicator level={item.level} compact />
                      <div className="font-mono tabular-nums">
                        <span className="font-semibold">{item.count}</span>
                        {item.percentage !== null && (
                          <span className="text-[var(--aura-text-muted)] ml-1.5">
                            ({item.percentage}%)
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--aura-surface-elevated)] overflow-hidden">
                      <div
                        className={`h-full ${getRiskBarColor(item.level)}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="sr-only">
            Distribution summary:{' '}
            {distribution.map((d) => `${d.level} has ${d.count} events`).join('. ')}.
          </p>
        </section>

        {/* Risk Events Over Time */}
        <section
          aria-label="Risk events over time"
          className="lg:col-span-7 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 flex flex-col space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold">
                Risk Events Over Time
              </h2>
              <p className="text-xs text-[var(--aura-text-muted)] mt-0.5">
                {timeline.mode === 'daily'
                  ? 'Grouped chronologically by recorded calendar date'
                  : 'Chronological grouping from recorded event timestamps'}
              </p>
            </div>
            {timeline.isProvisional && (
              <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
                Provisional · Limited history
              </span>
            )}
          </div>

          {timeline.isProvisional && (
            <p className="text-xs text-[var(--aura-text-muted)]">
              Limited event history — trend interpretation is provisional.
            </p>
          )}

          <div className="flex-1 min-h-[220px]">
            <ResponsiveContainer width="100%" height={225}>
              <BarChart
                data={timeline.points}
                margin={{ top: 8, right: 12, left: -20, bottom: 0 }}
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
                <Bar dataKey="count" name="Recorded Events" radius={[4, 4, 0, 0]} maxBarSize={42}>
                  {timeline.points.map((pt) => (
                    <Cell
                      key={pt.label}
                      fill={SEVERITY_COLORS[pt.highestSeverity]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Screen-reader & keyboard-readable count summary */}
          <div className="pt-2 border-t border-[var(--aura-border)] flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-[var(--aura-text-muted)] tabular-nums">
            {timeline.points.map((pt) => (
              <span key={pt.label}>
                {pt.label}: {pt.count} ({pt.highestSeverity})
              </span>
            ))}
          </div>
        </section>
      </div>

      {/* 6. INTERACTION INTELLIGENCE + 7. PEAK-RISK PERIODS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section
          aria-label="Most observed risk interactions"
          className="lg:col-span-7 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 space-y-4"
        >
          <div>
            <h2 className="font-display text-base font-semibold">
              Most Observed Risk Interactions
            </h2>
            <p className="text-xs text-[var(--aura-text-muted)] mt-0.5">
              Only road-user pairs present in recorded SQLite events are displayed.
            </p>
          </div>

          <div className="space-y-3">
            {interactions.map((pair) => {
              const barPct = (pair.count / Math.max(1, summary.total)) * 100;
              return (
                <div
                  key={pair.label}
                  className="p-3.5 rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="font-display text-sm font-semibold">
                        {pair.label}
                      </span>
                      <RiskIndicator level={pair.highestSeverity} compact />
                    </div>
                    <div className="font-mono text-xs tabular-nums">
                      <span className="font-semibold">{pair.count}</span>{' '}
                      <span className="text-[var(--aura-text-muted)]">
                        event(s)
                        {pair.percentage !== null ? ` (${pair.percentage}%)` : ''} · Avg{' '}
                        {pair.avgRiskScore}/100
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--aura-surface-elevated)] overflow-hidden">
                    <div
                      className="h-full bg-blue-500"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Peak-Risk Periods */}
        <section
          aria-label="Peak-risk periods in recorded events"
          className="lg:col-span-5 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 space-y-4"
        >
          <div>
            <h2 className="font-display text-base font-semibold">Peak-Risk Periods</h2>
            <p className="text-xs text-[var(--aura-text-muted)] mt-0.5">
              Observed AURA event patterns only — not city-wide traffic statistics.
            </p>
          </div>

          {!peakPeriods.sufficientData ? (
            <div className="p-4 rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] space-y-1.5 text-xs">
              <div className="font-semibold">Insufficient recorded events</div>
              <p className="text-[var(--aura-text-muted)] leading-relaxed">
                At least 3 timestamped safety events are required before summarizing concentration across time-of-day periods.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {peakPeriods.highestConcentrationPeriod && (
                <div className="p-3 rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] text-xs">
                  <span className="text-[var(--aura-text-muted)]">
                    Highest concentration in recorded events:{' '}
                  </span>
                  <span className="font-semibold">
                    {peakPeriods.highestConcentrationPeriod}
                  </span>
                </div>
              )}

              <div className="divide-y divide-[var(--aura-border)] border border-[var(--aura-border)] rounded-md">
                {peakPeriods.periods.map((item) => (
                  <div
                    key={item.period}
                    className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-medium">{item.period}</div>
                      <div className="text-[11px] text-[var(--aura-text-muted)] tabular-nums">
                        {item.elevatedCount} High/Critical
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-semibold tabular-nums">
                        {item.count} event(s)
                      </span>
                      <RiskIndicator level={item.highestSeverity} compact />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* 8. EMERGING HOTSPOTS (Context-based, honest about lack of lat/lng) */}
      <section
        aria-label="Emerging risk contexts and hotspots"
        className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-500" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold">
                Emerging Risk Contexts
              </h2>
            </div>
            <p className="text-xs text-[var(--aura-text-muted)] mt-1">
              Hotspots are inferred only from available recorded event context. Geographic hotspot analysis requires location-enabled observations.
            </p>
          </div>
          <span className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
            POC HOTSPOT INTELLIGENCE
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--aura-border)] font-mono text-[11px] uppercase tracking-wider text-[var(--aura-text-muted)]">
                <th className="py-2.5 px-3 font-medium">Context</th>
                <th className="py-2.5 px-3 font-medium text-right">Events</th>
                <th className="py-2.5 px-3 font-medium">Highest Severity</th>
                <th className="py-2.5 px-3 font-medium text-right">Avg Score</th>
                <th className="py-2.5 px-3 font-medium">Dominant Pair</th>
                <th className="py-2.5 px-3 font-medium">Source</th>
                <th className="py-2.5 px-3 font-medium text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--aura-border)] text-xs sm:text-sm">
              {hotspots.map((spot) => (
                <tr key={spot.context}>
                  <td className="py-3 px-3 font-medium">{spot.context}</td>
                  <td className="py-3 px-3 font-mono text-right tabular-nums">
                    {spot.eventCount}
                  </td>
                  <td className="py-3 px-3">
                    <RiskIndicator level={spot.highestSeverity} compact />
                  </td>
                  <td className="py-3 px-3 font-mono text-right tabular-nums">
                    {spot.avgRiskScore}/100
                  </td>
                  <td className="py-3 px-3 text-xs text-[var(--aura-text-muted)]">
                    {spot.dominantInteraction}
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px] text-[var(--aura-text-muted)]">
                    {spot.originType}
                  </td>
                  <td className="py-3 px-3 text-right whitespace-nowrap">
                    {spot.scenarioId ? (
                      <button
                        type="button"
                        onClick={() => onLaunchScenario(spot.scenarioId!)}
                        className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Scenario</span>
                        <ArrowRight className="w-3 h-3" aria-hidden="true" />
                      </button>
                    ) : (
                      <span className="font-mono text-[11px] text-[var(--aura-text-muted)]">
                        Uploaded clip
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 9. WHAT SHOULD CHANGE? + 10. AURA INTELLIGENCE BRIEF */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section
          aria-label="Recommended safety interventions"
          className="lg:col-span-6 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 space-y-4"
        >
          <div>
            <h2 className="font-display text-base font-semibold">What should change?</h2>
            <p className="text-xs text-[var(--aura-text-muted)] mt-0.5">
              Decision-support observations grounded strictly in recorded AURA event patterns.
            </p>
          </div>

          <div className="space-y-3">
            {recommendations.map((rec) => (
              <article
                key={rec.id}
                className="p-4 rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[var(--aura-text-muted)]">
                  <span>{rec.observedSignal}</span>
                  <span>{rec.relatedEventCount} event(s)</span>
                </div>
                <p className="text-sm text-[var(--aura-text)] leading-relaxed">
                  {rec.recommendedAction}
                </p>
                <div className="font-mono text-[10.5px] text-[var(--aura-text-muted)]">
                  {rec.provenance}
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* AURA Intelligence Brief (Gemini optional + deterministic fallback) */}
        <section
          aria-label="AURA Intelligence Brief"
          className="lg:col-span-6 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-500" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold">
                  AURA Intelligence Brief
                </h2>
              </div>
              <p className="text-xs text-[var(--aura-text-muted)] mt-0.5">
                {activeBrief.sourceMode === 'gemini'
                  ? 'Gemini summary of computed SQLite analytics'
                  : 'Deterministic summary from computed SQLite analytics'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleGenerateBrief}
              disabled={briefLoading}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {briefLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {geminiBrief
                  ? 'Refresh Gemini Brief'
                  : aiConfigured
                    ? 'Summarize with Gemini'
                    : 'Try Gemini Brief'}
              </span>
            </button>
          </div>

          {briefFallbackNote && (
            <p className="text-xs font-mono text-[var(--aura-text-muted)]">
              {briefFallbackNote}
            </p>
          )}

          <div className="space-y-4 text-sm">
            <div>
              <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--aura-text-muted)]">
                What AURA observed
              </div>
              <p className="mt-1 text-[var(--aura-text)] leading-relaxed">
                {activeBrief.whatObserved}
              </p>
            </div>

            <div>
              <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--aura-text-muted)]">
                What it may indicate
              </div>
              <p className="mt-1 text-[var(--aura-text)] leading-relaxed">
                {activeBrief.whatItMayIndicate}
              </p>
            </div>

            <div>
              <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--aura-text-muted)]">
                Recommended next step
              </div>
              <p className="mt-1 text-[var(--aura-text)] leading-relaxed">
                {activeBrief.recommendedNextStep}
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* 11. DATA PROVENANCE */}
      <section
        aria-label="Insights data provenance"
        className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold">Data Provenance</h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] uppercase tracking-wider text-[var(--aura-text-muted)]">
            <span>SOURCE: SQLite RECORDED EVENTS</span>
            <span aria-hidden="true">·</span>
            <span>ANALYSIS: DETERMINISTIC AURA AGGREGATION</span>
            <span aria-hidden="true">·</span>
            <span>AI: OPTIONAL GEMINI INTERPRETATION</span>
          </div>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <dt className="text-[var(--aura-text-muted)]">Source</dt>
            <dd className="mt-1 font-medium">SQLite Risk Event Store</dd>
          </div>
          <div>
            <dt className="text-[var(--aura-text-muted)]">Analysis</dt>
            <dd className="mt-1 font-medium">AURA deterministic risk/event aggregation</dd>
          </div>
          <div>
            <dt className="text-[var(--aura-text-muted)]">AI layer</dt>
            <dd className="mt-1 font-medium">
              Gemini used only for optional natural-language interpretation
            </dd>
          </div>
          <div>
            <dt className="text-[var(--aura-text-muted)]">Status</dt>
            <dd className="mt-1 font-medium">Proof of Concept</dd>
          </div>
        </dl>
        <p className="text-xs text-[var(--aura-text-muted)] pt-3 border-t border-[var(--aura-border)] leading-relaxed">
          AURA insights describe patterns within recorded analysis events. They are not official accident statistics, traffic safety standards, or predictions of real-world crashes.
        </p>
      </section>
    </div>
  );
}
