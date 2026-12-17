export type RoadUserCategory =
  | 'Pedestrian'
  | 'Two-wheeler'
  | 'Car'
  | 'Bus'
  | 'Auto-rickshaw'
  | 'Bicycle';

export type RiskLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';

export type DataOrigin = 'DEMO_SCENARIO' | 'UPLOADED_VIDEO';

export interface Point2D {
  x: number; // Normalized 0..1000 scene coordinate X
  y: number; // Normalized 0..600 scene coordinate Y
}

export interface TrackedObjectState {
  trackId: string;
  category: RoadUserCategory;
  confidence: number;
  position: Point2D;
  velocity: { vx: number; vy: number }; // scene units per second
  speedMps: number; // estimated ground speed in m/s (calibrated plane)
  headingDeg: number;
  bbox: { width: number; height: number };
  trail: Point2D[];
  predictedPath: Point2D[];
}

export interface RiskFactorBreakdown {
  trajectoryConflict: number;
  closingSpeed: number;
  proximity: number;
  ttcSignal: number;
  vulnerableUserWeight: number;
  total: number;
}

export interface RiskTimelineEntry {
  timeLabel: string;
  offsetSeconds: number;
  message: string;
  level: RiskLevel;
}

export interface PairwiseInteractionAssessment {
  primaryTrackId: string;
  primaryCategory: RoadUserCategory;
  secondaryTrackId: string;
  secondaryCategory: RoadUserCategory;
  distanceMeters: number;
  closingSpeedMps: number;
  ttcSeconds: number | null;
  trajectoryConflict: boolean;
  proximityLabel: 'Low' | 'Moderate' | 'High';
  confidenceLabel: 'Low' | 'Moderate' | 'High';
  riskScore: number;
  riskLevel: RiskLevel;
  breakdown: RiskFactorBreakdown;
  explanation: string;
  interventions: string[];
}

export interface RiskEngineConfig {
  weights: {
    trajectoryConflictMax: number;
    closingSpeedMax: number;
    proximityMax: number;
    ttcSignalMax: number;
    vulnerableUserMax: number;
  };
  thresholds: {
    moderateMin: number;
    highMin: number;
    criticalMin: number;
  };
  ttcWarningSeconds: number;
  ttcCriticalSeconds: number;
  proximityAlertMeters: number;
}

export interface ScenarioKeyframe {
  t: number; // seconds from start
  x: number;
  y: number;
}

export interface ScenarioActor {
  trackId: string;
  category: RoadUserCategory;
  confidence: number;
  bbox: { width: number; height: number };
  keyframes: ScenarioKeyframe[];
}

export interface ScenarioConfig {
  id: string;
  code: string;
  name: string;
  shortLabel: string;
  expectedClassification: RiskLevel;
  locationLabel: string;
  peakPeriod: string;
  durationSeconds: number;
  pixelsPerMeter: number;
  roadLayout: 'four_way_crosswalk' | 'urban_t_junction' | 'corridor_crossing' | 'dense_market_corridor';
  description: string;
  isDemoScenario: true;
  actors: ScenarioActor[];
}

export type EventStatus = 'Recorded' | 'Reviewed' | 'Flagged';

export interface RiskEvent {
  id: number;
  eventCode: string;
  timestampIso: string;
  scenarioId: string;
  scenarioName: string;
  dataOrigin: DataOrigin;
  locationLabel: string;
  primaryUserType: RoadUserCategory;
  secondaryUserType: RoadUserCategory;
  primaryTrackId: string;
  secondaryTrackId: string;
  riskLevel: RiskLevel;
  riskScore: number;
  ttcSeconds: number | null;
  proximityLabel: 'Low' | 'Moderate' | 'High';
  trajectoryConflict: boolean;
  confidenceLabel: 'Low' | 'Moderate' | 'High';
  status: EventStatus;
  reason: string;
  breakdown: RiskFactorBreakdown;
  timeline: RiskTimelineEntry[];
  recommendedInterventions: string[];
  aiExplanation: string | null;
  createdAt: string;
}

export interface HotspotSummary {
  id: string;
  name: string;
  corridorType: string;
  riskyInteractions: number;
  criticalCount: number;
  highCount: number;
  dominantPair: {
    primary: RoadUserCategory;
    secondary: RoadUserCategory;
  };
  averageRiskScore: number;
  peakPeriod: string;
  recommendedIntervention: string;
  dataLabel: 'Illustrative PoC Data' | 'Recorded Session Data';
}

export interface VideoFrameAnalysisResponse {
  detectedUsers: Array<{
    trackId: string;
    category: RoadUserCategory;
    confidence: number;
    positionHint: string;
    normalizedBox: { x: number; y: number; w: number; h: number };
  }>;
  interactionObserved: {
    primaryCategory: RoadUserCategory;
    secondaryCategory: RoadUserCategory;
    estimatedDistanceMeters: number;
    estimatedClosingSpeedMps: number;
    trajectoryConflictDetected: boolean;
    sceneSummary: string;
  } | null;
  assessment: PairwiseInteractionAssessment | null;
}
