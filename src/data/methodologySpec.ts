import { classifyRiskScore, DEFAULT_RISK_ENGINE_CONFIG } from '../engine/riskEngine.ts';
import type { RiskEngineConfig, RiskFactorBreakdown, RiskLevel } from '../types/aura.ts';

export interface PipelineStageSpec {
  code: string;
  name: string;
  summary: string;
  input: string;
  output: string;
}

export const AURA_PIPELINE_STAGES: PipelineStageSpec[] = [
  {
    code: '01',
    name: 'VIDEO',
    summary: 'Ingests street-intersection video streams or user-uploaded road clips frame by frame.',
    input: 'Demo road scenario keyframes or uploaded MP4/WebM/MOV clip',
    output: 'Sequential visual frames & calibrated ground-plane geometry',
  },
  {
    code: '02',
    name: 'DETECTION',
    summary: 'Identifies pedestrians, two-wheelers, bicycles, auto-rickshaws, cars, and buses in scene frames.',
    input: 'Decoded road-scene image frame',
    output: 'Road-user bounding boxes, class labels & confidence signals',
  },
  {
    code: '03',
    name: 'TRACKING',
    summary: 'Associates detections across consecutive frames using temporary IDs to follow motion over time.',
    input: 'Per-frame detections (e.g., PED-17, 2W-24)',
    output: 'Time-indexed track trails & frame-to-frame velocity estimates',
  },
  {
    code: '04',
    name: 'TRAJECTORY ANALYSIS',
    summary: 'Evaluates relative movement, spatial separation, path convergence, and TTC-style buffers.',
    input: 'Tracked positions & short-horizon velocity projections',
    output: 'Closest-Point-of-Approach conflict flag, separation (m) & closing speed (m/s)',
  },
  {
    code: '05',
    name: 'RISK ENGINE',
    summary: 'Combines five deterministic signals into a weighted, transparent 0–100 PoC score.',
    input: 'Trajectory conflict, closing rate, proximity, TTC buffer & VRU exposure',
    output: 'Decomposable 0–100 score & risk tier (LOW / MODERATE / HIGH / CRITICAL)',
  },
  {
    code: '06',
    name: 'SAFETY EVENT',
    summary: 'Captures threshold-crossing interactions into a durable audit record for operator review.',
    input: 'Peak interaction state ≥ Moderate threshold + timestamped timeline',
    output: 'Persisted SQLite safety event with factor breakdown & status workflow',
  },
  {
    code: '07',
    name: 'INTERVENTION INSIGHT',
    summary: 'Aggregates recorded events into patterns, emerging contexts, and civil-engineering guidance.',
    input: 'Recorded SQLite risk_events history',
    output: 'Deterministic insights, engineering options & optional Gemini narrative brief',
  },
];

export const INSIGHTS_AGGREGATION_CHAIN = [
  'Safety Events',
  'Aggregation',
  'Risk Distribution',
  'Interaction Patterns',
  'Observed Risk Periods',
  'Emerging Contexts',
  'Intervention Recommendations',
] as const;

export interface RiskBandSpec {
  level: RiskLevel;
  min: number;
  max: number;
  rangeLabel: string;
  meaning: string;
}

export function buildRiskBands(
  config: RiskEngineConfig = DEFAULT_RISK_ENGINE_CONFIG
): RiskBandSpec[] {
  const { moderateMin, highMin, criticalMin } = config.thresholds;
  return [
    {
      level: classifyRiskScore(0, config),
      min: 0,
      max: moderateMin - 1,
      rangeLabel: `0–${moderateMin - 1}`,
      meaning: 'Nominal separation along non-conflicting paths',
    },
    {
      level: classifyRiskScore(moderateMin, config),
      min: moderateMin,
      max: highMin - 1,
      rangeLabel: `${moderateMin}–${highMin - 1}`,
      meaning: 'Early proximity caution in shared road space',
    },
    {
      level: classifyRiskScore(highMin, config),
      min: highMin,
      max: criticalMin - 1,
      rangeLabel: `${highMin}–${criticalMin - 1}`,
      meaning: 'Converging paths narrowing safety margin',
    },
    {
      level: classifyRiskScore(criticalMin, config),
      min: criticalMin,
      max: 100,
      rangeLabel: `${criticalMin}–100`,
      meaning: 'Critical near-miss requiring priority review',
    },
  ];
}

export interface ImplementedFactorSpec {
  key: Exclude<keyof RiskFactorBreakdown, 'total'>;
  label: string;
  maxWeight: number;
  signalBasis: string;
}

export function buildImplementedRiskFactors(
  config: RiskEngineConfig = DEFAULT_RISK_ENGINE_CONFIG
): ImplementedFactorSpec[] {
  return [
    {
      key: 'trajectoryConflict',
      label: 'Trajectory convergence & interaction-zone overlap',
      maxWeight: config.weights.trajectoryConflictMax,
      signalBasis:
        'Evaluates Closest Point of Approach (CPA ≤ 2.6 m within lookahead horizon) and converging paths.',
    },
    {
      key: 'closingSpeed',
      label: 'Movement relationship & closing speed',
      maxWeight: config.weights.closingSpeedMax,
      signalBasis:
        'Measures radial approach speed along the line of sight between tracked road users.',
    },
    {
      key: 'proximity',
      label: 'Decreasing spatial separation',
      maxWeight: config.weights.proximityMax,
      signalBasis: `Scales inversely with pairwise ground distance relative to the ${config.proximityAlertMeters} m alert threshold.`,
    },
    {
      key: 'ttcSignal',
      label: 'Temporal proximity (TTC-style buffer)',
      maxWeight: config.weights.ttcSignalMax,
      signalBasis: `Activates when converging paths fall within the ${config.ttcWarningSeconds} s warning window (critical ≤ ${config.ttcCriticalSeconds} s).`,
    },
    {
      key: 'vulnerableUserWeight',
      label: 'Vulnerable-road-user involvement',
      maxWeight: config.weights.vulnerableUserMax,
      signalBasis:
        'Applies higher exposure priority when Pedestrians, Two-wheelers, or Bicycles are involved.',
    },
  ];
}

export const RESPONSIBLE_AI_PRINCIPLES = [
  {
    title: 'Explainability',
    description:
      'Every risk assessment surfaces its five contributing factor scores, separation distance, and trajectory signal rather than returning an opaque score.',
  },
  {
    title: 'Human Oversight',
    description:
      'AURA supports traffic engineers and safety operators in reviewing scenes and interventions; it does not trigger automated enforcement or emergency dispatch.',
  },
  {
    title: 'No Crash Prediction Claim',
    description:
      'Scores highlight potentially hazardous interactions from observed kinematics and visual cues. AURA does not claim to predict collisions with certainty.',
  },
  {
    title: 'Configurable PoC Model',
    description:
      'All weights, TTC thresholds, and severity bands are configurable demonstration parameters in Settings, not official regulatory safety standards.',
  },
  {
    title: 'Data Provenance',
    description:
      'Insights, distributions, and hotspot contexts are strictly aggregated from persisted SQLite event records and clearly distinguish Demo Scenarios from Uploaded Video.',
  },
  {
    title: 'AI Boundaries',
    description:
      'Gemini is scoped to optional natural-language briefings and keyframe user observation—never the deterministic risk arithmetic.',
  },
  {
    title: 'Graceful AI Failure',
    description:
      'If Gemini is unconfigured, rate-limited, or unavailable, all deterministic risk scoring, event recording, and SQLite analytics remain operational with deterministic fallbacks.',
  },
  {
    title: 'Privacy-Aware Design',
    description:
      'Analysis uses temporary track IDs (such as PED-17 or 2W-24) without facial recognition or license-plate extraction, though full statutory compliance requires deployment-level governance.',
  },
] as const;

export const POC_LIMITATIONS = [
  'Recorded events currently lack GPS latitude and longitude coordinates, limiting hotspot views to named context labels.',
  'No city-wide traffic-volume denominator is captured, so event counts cannot normalize for total intersection exposure.',
  'No multi-camera cross-corridor identity tracking links road users across separate camera fields of view.',
  'Event history in demonstration environments is intentionally compact and should be treated as provisional evidence.',
  'Risk thresholds (0–100 bands, TTC cutoffs, and factor weights) are configurable PoC values requiring local field calibration.',
  'Recorded scenarios are structured evaluation cases and should not be interpreted as representative city-wide traffic statistics.',
] as const;

export const DEPLOYMENT_EVOLUTION_STAGES = [
  {
    stage: 'Current PoC',
    status: 'Implemented',
    steps: [
      'Video analysis',
      'risk events',
      'SQLite',
      'explainable insights',
    ],
    note: 'Single-scene deterministic risk engine, SQLite event persistence, and optional Gemini explanation layer.',
  },
  {
    stage: 'Next Stage',
    status: 'Planned extension',
    steps: [
      'GPS-enabled observations',
      'richer road context',
      'larger event history',
      'calibrated thresholds',
    ],
    note: 'Planned field integration adding camera homography calibration, geospatial coordinates, and exposure counts.',
  },
  {
    stage: 'City Scale',
    status: 'Planned extension',
    steps: [
      'Multi-camera infrastructure',
      'corridor-level analytics',
      'location-aware hotspots',
      'longitudinal safety intelligence',
    ],
    note: 'Planned municipal deployment connecting corridor intersections for before/after infrastructure evaluation.',
  },
] as const;
