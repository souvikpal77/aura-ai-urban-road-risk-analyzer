import { ArrowDown, ArrowRight, Eye, ShieldCheck } from 'lucide-react';
import { DEFAULT_RISK_ENGINE_CONFIG } from '../engine/riskEngine.ts';
import {
  AURA_PIPELINE_STAGES,
  buildImplementedRiskFactors,
  buildRiskBands,
  DEPLOYMENT_EVOLUTION_STAGES,
  INSIGHTS_AGGREGATION_CHAIN,
  POC_LIMITATIONS,
  RESPONSIBLE_AI_PRINCIPLES,
} from '../data/methodologySpec.ts';
import type { RiskEngineConfig } from '../types/aura.ts';
import type { NavSection } from './ConsoleShell.tsx';
import { RiskIndicator } from './RiskIndicator.tsx';

interface MethodologyPageProps {
  riskConfig?: RiskEngineConfig;
  onNavigate?: (section: NavSection) => void;
}

const TRACKING_EXAMPLE_FRAMES = ['Frame 01', 'Frame 02', 'Frame 03', 'Frame 04'] as const;

const TRACKING_EXAMPLE_ACTORS = [
  {
    id: 'PED-17',
    role: 'Pedestrian',
    accent: 'text-blue-600 dark:text-blue-400',
    nodeBorder: 'border-blue-500/40 bg-blue-500/10',
  },
  {
    id: '2W-24',
    role: 'Two-wheeler',
    accent: 'text-amber-600 dark:text-amber-400',
    nodeBorder: 'border-amber-500/40 bg-amber-500/10',
  },
] as const;

export function MethodologyPage({
  riskConfig = DEFAULT_RISK_ENGINE_CONFIG,
  onNavigate,
}: MethodologyPageProps) {
  const riskBands = buildRiskBands(riskConfig);
  const implementedFactors = buildImplementedRiskFactors(riskConfig);
  const totalMaxWeight = implementedFactors.reduce((sum, f) => sum + f.maxWeight, 0);

  return (
    <div className="space-y-10 aura-enter">
      {/* 1. PAGE HEADER */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[var(--aura-border)]">
        <div className="max-w-3xl">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
            How AURA Detects Road Risk
          </h1>
          <p className="text-sm text-[var(--aura-text-muted)] mt-1.5 leading-relaxed">
            An explainable computer-vision and trajectory-analysis pipeline for proactive road-safety intelligence.
          </p>
        </div>

        <div className="flex items-center gap-3 font-mono text-xs text-[var(--aura-text-muted)] shrink-0">
          <span>DETERMINISTIC PIPELINE</span>
          <span aria-hidden="true">·</span>
          <span>EXPLAINABLE PoC</span>
        </div>
      </header>

      {/* 2. SEVEN-STAGE AURA PIPELINE */}
      <section aria-labelledby="methodology-pipeline-heading" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2
              id="methodology-pipeline-heading"
              className="font-display text-lg font-semibold tracking-tight"
            >
              End-to-End Detection &amp; Risk Pipeline
            </h2>
            <p className="text-xs text-[var(--aura-text-muted)] mt-0.5">
              Sequential data flow from raw road-scene video to deterministic event evidence and engineering insight.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('live-analysis')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Inspect Live Pipeline</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <ol
          aria-label="Seven-stage AURA road-risk analysis pipeline"
          className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel divide-y divide-[var(--aura-border)]"
        >
          {AURA_PIPELINE_STAGES.map((stage, idx) => (
            <li
              key={stage.code}
              className="p-5 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start"
            >
              <div className="lg:col-span-3 flex items-start gap-3">
                <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums pt-0.5">
                  {stage.code}
                </span>
                <div>
                  <div className="font-display text-sm font-bold tracking-wide">
                    {stage.name}
                  </div>
                  {idx < AURA_PIPELINE_STAGES.length - 1 && (
                    <div className="mt-1 inline-flex items-center gap-1 font-mono text-[10.5px] text-[var(--aura-text-muted)]">
                      <ArrowDown className="w-3 h-3" aria-hidden="true" />
                      <span>Feeds stage {AURA_PIPELINE_STAGES[idx + 1].code}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-4 text-xs sm:text-sm text-[var(--aura-text)] leading-relaxed">
                {stage.summary}
              </div>

              <dl className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
                <div>
                  <dt className="text-[10.5px] uppercase tracking-wider text-[var(--aura-text-muted)]">
                    Input
                  </dt>
                  <dd className="mt-0.5 font-sans text-[var(--aura-text-muted)] leading-snug">
                    {stage.input}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10.5px] uppercase tracking-wider text-[var(--aura-text-muted)]">
                    Output
                  </dt>
                  <dd className="mt-0.5 font-sans text-[var(--aura-text)] leading-snug">
                    {stage.output}
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </ol>
      </section>

      {/* 3, 4, 5. DETECTION -> TRACKING -> TRAJECTORY ANALYSIS */}
      <section aria-labelledby="perception-stages-heading" className="space-y-4">
        <div>
          <h2
            id="perception-stages-heading"
            className="font-display text-lg font-semibold tracking-tight"
          >
            Perception &amp; Motion Reasoning
          </h2>
          <p className="text-xs text-[var(--aura-text-muted)] mt-0.5">
            How individual scene frames become continuous trajectories and spatial interaction measurements.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {/* 3. DETECTION */}
          <article className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-mono text-[var(--aura-text-muted)]">
                <span>STAGE 02 · DETECTION</span>
                <Eye className="w-4 h-4 text-blue-500" aria-hidden="true" />
              </div>
              <h3 className="font-display text-base font-semibold">
                Road-User Identification
              </h3>
              <p className="text-xs sm:text-sm text-[var(--aura-text-muted)] leading-relaxed">
                AURA&apos;s computer-vision layer identifies relevant road users—focusing on vulnerable pedestrians and two-wheelers alongside motorized vehicles—and assigns temporary identifiers for frame analysis.
              </p>
              <div className="pt-2 border-t border-[var(--aura-border)]">
                <div className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--aura-text-muted)] mb-2">
                  Supported Classes
                </div>
                <div className="text-xs font-mono text-[var(--aura-text)] leading-relaxed">
                  Pedestrian · Two-wheeler · Bicycle · Auto-rickshaw · Car · Bus
                </div>
              </div>
            </div>

            <p className="text-xs text-[var(--aura-text-muted)] pt-3 border-t border-[var(--aura-border)] leading-relaxed">
              The PoC is designed around object detection and tracking pipelines compatible with modern computer-vision models. No unmeasured accuracy benchmarks are claimed.
            </p>
          </article>

          {/* 4. TRACKING */}
          <article className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="font-mono text-xs text-[var(--aura-text-muted)]">
                STAGE 03 · TRACKING
              </div>
              <h3 className="font-display text-base font-semibold">
                Cross-Frame Identity Association
              </h3>
              <p className="text-xs sm:text-sm text-[var(--aura-text-muted)] leading-relaxed">
                Tracking maintains temporary object identities across consecutive frames so AURA reasons about movement over time rather than treating each frame in isolation. Tracking enables trajectory reasoning across time.
              </p>

              {/* Conceptual Frame Persistence Diagram */}
              <div
                className="pt-2 space-y-2.5"
                role="img"
                aria-label="Conceptual tracking persistence showing PED-17 and 2W-24 tracked sequentially across Frame 01, Frame 02, Frame 03, and Frame 04"
              >
                {TRACKING_EXAMPLE_ACTORS.map((actor) => (
                  <div
                    key={actor.id}
                    className="p-3 rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className={`font-semibold ${actor.accent}`}>{actor.id}</span>
                      <span className="text-[11px] text-[var(--aura-text-muted)]">
                        {actor.role}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1 font-mono text-[11px] text-[var(--aura-text)]">
                      {TRACKING_EXAMPLE_FRAMES.map((frame, i) => (
                        <span key={frame} className="inline-flex items-center gap-1">
                          <span className={`px-1.5 py-0.5 rounded border ${actor.nodeBorder}`}>
                            {frame.replace('Frame ', 'F')}
                          </span>
                          {i < TRACKING_EXAMPLE_FRAMES.length - 1 && (
                            <ArrowRight
                              className="w-3 h-3 text-[var(--aura-text-muted)] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <p className="text-xs text-[var(--aura-text-muted)] pt-3 border-t border-[var(--aura-border)] leading-relaxed">
              Occlusion, glare, and dense traffic can interrupt track persistence; identity continuity is never assumed to be error-free.
            </p>
          </article>

          {/* 5. TRAJECTORY ANALYSIS */}
          <article className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="font-mono text-xs text-[var(--aura-text-muted)]">
                STAGE 04 · TRAJECTORY ANALYSIS
              </div>
              <h3 className="font-display text-base font-semibold">
                Movement Relationships &amp; Buffers
              </h3>
              <p className="text-xs sm:text-sm text-[var(--aura-text-muted)] leading-relaxed">
                AURA evaluates pairwise movement geometry on a calibrated plane using implemented signals:
              </p>
              <ul className="space-y-1.5 text-xs text-[var(--aura-text)] list-disc pl-4">
                <li>Relative movement direction (Closing, Steady, Diverging)</li>
                <li>Pairwise ground proximity in meters</li>
                <li>Trajectory convergence via Closest Point of Approach</li>
                <li>Interaction-zone overlap in crossing corridors</li>
                <li>Temporal proximity / TTC-style buffer when converging</li>
              </ul>
            </div>

            <dl className="pt-3 border-t border-[var(--aura-border)] space-y-2 text-xs">
              <div>
                <dt className="font-mono text-[10.5px] uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  Observed / computed signal
                </dt>
                <dd className="text-[var(--aura-text-muted)] leading-snug mt-0.5">
                  Derived mathematically from uploaded clip frame inspections or velocity vectors.
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--aura-text-muted)]">
                  Illustrative PoC scenario
                </dt>
                <dd className="text-[var(--aura-text-muted)] leading-snug mt-0.5">
                  Simulated demonstration timelines used to test escalation behavior—never presented as measured physical crash truth.
                </dd>
              </div>
            </dl>
          </article>
        </div>
      </section>

      {/* 6, 7, 8. EXPLAINABLE RISK ENGINE + CONTRIBUTING FACTORS + ESCALATION */}
      <section
        aria-labelledby="risk-engine-heading"
        className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 sm:p-7 space-y-7"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[var(--aura-border)]">
          <div className="max-w-3xl">
            <h2
              id="risk-engine-heading"
              className="font-display text-lg font-semibold tracking-tight"
            >
              Explainable Risk Engine
            </h2>
            <p className="text-xs sm:text-sm text-[var(--aura-text-muted)] mt-1 leading-relaxed">
              AURA combines configurable spatial and kinematic signals into a normalized 0–100 PoC risk score. The score prioritizes operator attention and infrastructure review—it does not predict that a crash will occur.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Inspect Threshold Configuration</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Severity Bands synchronized with live RiskEngineConfig */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--aura-text-muted)]">
              Configured Severity Bands (0–100 Scale)
            </h3>
            <span className="font-mono text-xs text-[var(--aura-text-muted)]">
              These thresholds are AURA PoC configuration values and are not official road-safety standards.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {riskBands.map((band) => (
              <div
                key={band.level}
                className="p-4 rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] space-y-2"
              >
                <RiskIndicator level={band.level} compact />
                <div className="font-mono text-lg font-bold tabular-nums">
                  {band.rangeLabel}
                </div>
                <p className="text-xs text-[var(--aura-text-muted)] leading-snug">
                  {band.meaning}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* 7. Contributing Factors + 8. Escalation Progression */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2 border-t border-[var(--aura-border)]">
          {/* Contributing Factors */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-display text-sm font-semibold">
                Implemented Contributing Factors
              </h3>
              <span className="font-mono text-xs text-[var(--aura-text-muted)] tabular-nums">
                Max sum: {totalMaxWeight} pts
              </span>
            </div>

            <div className="divide-y divide-[var(--aura-border)] border border-[var(--aura-border)] rounded-md">
              {implementedFactors.map((factor) => (
                <div
                  key={factor.key}
                  className="p-3.5 flex items-start justify-between gap-4 text-xs"
                >
                  <div>
                    <div className="font-medium text-[var(--aura-text)]">
                      {factor.label}
                    </div>
                    <p className="text-[var(--aura-text-muted)] mt-0.5 leading-snug">
                      {factor.signalBasis}
                    </p>
                  </div>
                  <div className="font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums whitespace-nowrap shrink-0">
                    +{factor.maxWeight} max
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 8. Risk Escalation */}
          <div className="lg:col-span-5 space-y-3">
            <h3 className="font-display text-sm font-semibold">
              Risk Escalation Progression
            </h3>
            <div
              className="p-4 rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] space-y-4"
              aria-label="Risk escalation progression from LOW to MODERATE to HIGH to CRITICAL"
            >
              <div className="flex flex-wrap items-center gap-2">
                {riskBands.map((band, idx) => (
                  <span key={band.level} className="inline-flex items-center gap-2">
                    <RiskIndicator level={band.level} compact />
                    {idx < riskBands.length - 1 && (
                      <ArrowRight
                        className="w-3.5 h-3.5 text-[var(--aura-text-muted)] shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                ))}
              </div>
              <p className="text-xs text-[var(--aura-text-muted)] leading-relaxed">
                When the interaction becomes progressively more hazardous according to the configured PoC signals, AURA can escalate the risk state and create a safety event. This progression reflects deterministic factor summation—not a machine-learning collision probability.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 9. SAFETY EVENTS + 10. HOW INSIGHTS ARE AGGREGATED */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* 9. Safety Events */}
        <section
          aria-labelledby="safety-events-explain-heading"
          className="lg:col-span-5 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 flex flex-col justify-between space-y-4"
        >
          <div className="space-y-3">
            <h2
              id="safety-events-explain-heading"
              className="font-display text-base font-semibold"
            >
              From Threshold Crossing to Safety Event
            </h2>
            <p className="text-xs sm:text-sm text-[var(--aura-text-muted)] leading-relaxed">
              A safety event is persisted to SQLite when an interaction reaches the configured threshold ({riskConfig.thresholds.moderateMin}+ score) or is recorded manually by an operator.
            </p>
            <div className="pt-2 border-t border-[var(--aura-border)]">
              <div className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--aura-text-muted)] mb-2">
                Preserved Event Evidence
              </div>
              <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-[var(--aura-text)]">
                <li>• Severity tier &amp; score</li>
                <li>• Timestamp &amp; timeline</li>
                <li>• Road-user pair &amp; IDs</li>
                <li>• 5 contributing factors</li>
                <li>• Scenario / location context</li>
                <li>• Intervention guidance</li>
                <li>• Data origin provenance</li>
                <li>• Review workflow status</li>
              </ul>
            </div>
          </div>

          {onNavigate && (
            <div className="pt-3 border-t border-[var(--aura-border)]">
              <button
                type="button"
                onClick={() => onNavigate('risk-events')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Open Risk Events Workspace</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </section>

        {/* 10. Insights Aggregation */}
        <section
          aria-labelledby="insights-explain-heading"
          className="lg:col-span-7 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 flex flex-col justify-between space-y-5"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2
                id="insights-explain-heading"
                className="font-display text-base font-semibold"
              >
                How Events Become Aggregate Intelligence
              </h2>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('insights')}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Open Insights</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <p className="text-xs sm:text-sm text-[var(--aura-text-muted)] leading-relaxed">
              Every metric in Insights is computed deterministically from recorded AURA events in SQLite. When datasets are empty or small, percentages, trends, and period summaries remain suppressed or marked provisional.
            </p>

            {/* 7-Step Insights Aggregation Flow */}
            <ol
              aria-label="Insights aggregation pipeline from Safety Events to Intervention Recommendations"
              className="pt-2 flex flex-wrap items-center gap-2 text-xs font-mono"
            >
              {INSIGHTS_AGGREGATION_CHAIN.map((step, idx) => (
                <li key={step} className="inline-flex items-center gap-2">
                  <span className="px-2.5 py-1.5 rounded border border-[var(--aura-border)] bg-[var(--aura-bg)] text-[var(--aura-text)]">
                    {step}
                  </span>
                  {idx < INSIGHTS_AGGREGATION_CHAIN.length - 1 && (
                    <ArrowRight
                      className="w-3.5 h-3.5 text-[var(--aura-text-muted)] shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </li>
              ))}
            </ol>
          </div>

          <p className="text-xs font-medium text-[var(--aura-text)] pt-3 border-t border-[var(--aura-border)]">
            AURA does not manufacture analytics to fill sparse datasets.
          </p>
        </section>
      </div>

      {/* 11. RESPONSIBLE AI + 14. GEMINI ROLE */}
      <section aria-labelledby="responsible-ai-heading" className="space-y-5">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-blue-500 shrink-0" aria-hidden="true" />
          <div>
            <h2
              id="responsible-ai-heading"
              className="font-display text-xl font-semibold tracking-tight"
            >
              Responsible AI
            </h2>
            <p className="text-xs text-[var(--aura-text-muted)]">
              Operational boundaries, human accountability, and separation between deterministic math and generative AI.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x-0">
            {RESPONSIBLE_AI_PRINCIPLES.map((item) => (
              <div
                key={item.title}
                className="p-5 border-b border-[var(--aura-border)] sm:odd:border-r"
              >
                <h3 className="font-display text-sm font-semibold">{item.title}</h3>
                <p className="mt-1.5 text-xs text-[var(--aura-text-muted)] leading-relaxed">
                  {item.description}
                </p>
              </div>
            ))}
          </div>

          {/* 14. GEMINI ROLE */}
          <aside
            aria-label="Separation between deterministic engine and Gemini interpretation"
            className="lg:col-span-4 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 space-y-4"
          >
            <div>
              <div className="font-mono text-[11px] uppercase tracking-wider text-blue-600 dark:text-blue-400">
                SYSTEM BOUNDARY
              </div>
              <h3 className="mt-1 font-display text-base font-semibold">
                Role of Gemini
              </h3>
            </div>

            <div
              className="space-y-2.5 text-xs"
              role="img"
              aria-label="Three-layer separation: Deterministic Layer feeds AI Interpretation Layer with Gemini, which outputs human-readable explanation"
            >
              <div className="p-3.5 rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)]">
                <div className="font-semibold">Deterministic Layer</div>
                <div className="text-[var(--aura-text-muted)] mt-0.5 font-mono text-[11px]">
                  Detection / tracking / risk / event / aggregation
                </div>
              </div>
              <div className="flex justify-center text-[var(--aura-text-muted)]">
                <ArrowDown className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="p-3.5 rounded-md border border-blue-500/30 bg-blue-500/8">
                <div className="font-semibold text-blue-600 dark:text-blue-400">
                  AI Interpretation Layer
                </div>
                <div className="text-[var(--aura-text-muted)] mt-0.5 font-mono text-[11px]">
                  Gemini (server-side API with fallback)
                </div>
              </div>
              <div className="flex justify-center text-[var(--aura-text-muted)]">
                <ArrowDown className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="p-3.5 rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)]">
                <div className="font-semibold">Human-readable explanation</div>
                <div className="text-[var(--aura-text-muted)] mt-0.5 font-mono text-[11px]">
                  Event briefing &amp; operator Q&amp;A
                </div>
              </div>
            </div>

            <p className="text-xs text-[var(--aura-text-muted)] leading-relaxed pt-2 border-t border-[var(--aura-border)]">
              Gemini does not determine the underlying risk score. It translates already-computed AURA analytics into concise natural-language insights.
            </p>
          </aside>
        </div>
      </section>

      {/* 12. CURRENT POC LIMITATIONS & 13. DEPLOYMENT EVOLUTION */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section
          aria-labelledby="poc-limitations-heading"
          className="lg:col-span-6 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 space-y-4"
        >
          <div>
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--aura-text-muted)]">
              NEXT-STAGE DEPLOYMENT REQUIREMENTS
            </div>
            <h2
              id="poc-limitations-heading"
              className="mt-1 font-display text-base font-semibold"
            >
              Current PoC Limitations
            </h2>
          </div>

          <ul className="space-y-2.5 text-xs sm:text-sm text-[var(--aura-text-muted)] list-disc pl-5">
            {POC_LIMITATIONS.map((item) => (
              <li key={item} className="leading-relaxed">
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="deployment-evolution-heading"
          className="lg:col-span-6 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel p-6 space-y-4"
        >
          <div>
            <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--aura-text-muted)]">
              SYSTEM ROADMAP
            </div>
            <h2
              id="deployment-evolution-heading"
              className="mt-1 font-display text-base font-semibold"
            >
              From PoC to City-Scale Safety Intelligence
            </h2>
          </div>

          <div className="space-y-3">
            {DEPLOYMENT_EVOLUTION_STAGES.map((stage) => (
              <article
                key={stage.stage}
                className="p-4 rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold">{stage.stage}</h3>
                  <span
                    className={`font-mono text-[11px] uppercase tracking-wider ${
                      stage.status === 'Implemented'
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : 'text-[var(--aura-text-muted)]'
                    }`}
                  >
                    {stage.status}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-[var(--aura-text)]">
                  {stage.steps.map((step, i) => (
                    <span key={step} className="inline-flex items-center gap-1.5">
                      <span>{step}</span>
                      {i < stage.steps.length - 1 && (
                        <ArrowRight
                          className="w-3 h-3 text-[var(--aura-text-muted)]"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-[var(--aura-text-muted)] leading-snug">
                  {stage.note}
                </p>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
