import type {
  PairwiseInteractionAssessment,
  Point2D,
  RiskEngineConfig,
  RiskFactorBreakdown,
  RiskLevel,
  RoadUserCategory,
  ScenarioActor,
  ScenarioConfig,
  TrackedObjectState,
} from '../types/aura.ts';

export const DEFAULT_RISK_ENGINE_CONFIG: RiskEngineConfig = {
  weights: {
    trajectoryConflictMax: 32,
    closingSpeedMax: 24,
    proximityMax: 20,
    ttcSignalMax: 16,
    vulnerableUserMax: 8,
  },
  thresholds: {
    moderateMin: 25,
    highMin: 50,
    criticalMin: 75,
  },
  ttcWarningSeconds: 3.5,
  ttcCriticalSeconds: 1.8,
  proximityAlertMeters: 7.5,
};

export function classifyRiskScore(
  score: number,
  config: RiskEngineConfig = DEFAULT_RISK_ENGINE_CONFIG
): RiskLevel {
  if (score >= config.thresholds.criticalMin) return 'CRITICAL';
  if (score >= config.thresholds.highMin) return 'HIGH';
  if (score >= config.thresholds.moderateMin) return 'MODERATE';
  return 'LOW';
}

function isVulnerableUser(category: RoadUserCategory): boolean {
  return category === 'Pedestrian' || category === 'Two-wheeler' || category === 'Bicycle';
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Interpolates scenario actor states at a given timestamp `t` (in seconds)
 * using deterministic piecewise-linear trajectory sampling and lookahead projection.
 */
export function sampleScenarioActorsAtTime(
  scenario: ScenarioConfig,
  t: number
): TrackedObjectState[] {
  const clampedT = clamp(t, 0, scenario.durationSeconds);

  return scenario.actors
    .map((actor: ScenarioActor): TrackedObjectState | null => {
      const kfs = actor.keyframes;
      if (kfs.length === 0) return null;

      // Before first keyframe or after last keyframe
      if (clampedT < kfs[0].t || clampedT > kfs[kfs.length - 1].t) {
        return null;
      }

      let segIndex = 0;
      for (let i = 0; i < kfs.length - 1; i++) {
        if (clampedT >= kfs[i].t && clampedT <= kfs[i + 1].t) {
          segIndex = i;
          break;
        }
      }

      const start = kfs[segIndex];
      const end = kfs[Math.min(segIndex + 1, kfs.length - 1)];
      const dt = Math.max(0.001, end.t - start.t);
      const ratio = segIndex === kfs.length - 1 ? 0 : (clampedT - start.t) / dt;

      const x = start.x + (end.x - start.x) * ratio;
      const y = start.y + (end.y - start.y) * ratio;
      const vx = (end.x - start.x) / dt;
      const vy = (end.y - start.y) / dt;

      const speedPxPerSec = Math.hypot(vx, vy);
      const speedMps = Number((speedPxPerSec / scenario.pixelsPerMeter).toFixed(2));
      const headingDeg = ((Math.atan2(vy, vx) * 180) / Math.PI + 360) % 360;

      // Historical trail (last 1.8 seconds sampled at 0.2s intervals)
      const trail: Point2D[] = [];
      for (let past = Math.max(kfs[0].t, clampedT - 1.8); past <= clampedT; past += 0.2) {
        const pt = interpolatePosition(actor, past);
        if (pt) trail.push(pt);
      }
      trail.push({ x, y });

      // Predicted movement path (next 1.6 seconds linear velocity projection)
      const predictedPath: Point2D[] = [{ x, y }];
      for (let ahead = 0.4; ahead <= 1.6; ahead += 0.4) {
        predictedPath.push({
          x: x + vx * ahead,
          y: y + vy * ahead,
        });
      }

      return {
        trackId: actor.trackId,
        category: actor.category,
        confidence: actor.confidence,
        position: { x, y },
        velocity: { vx, vy },
        speedMps,
        headingDeg,
        bbox: actor.bbox,
        trail,
        predictedPath,
      };
    })
    .filter((item): item is TrackedObjectState => item !== null);
}

function interpolatePosition(actor: ScenarioActor, t: number): Point2D | null {
  const kfs = actor.keyframes;
  if (kfs.length === 0 || t < kfs[0].t || t > kfs[kfs.length - 1].t) return null;
  for (let i = 0; i < kfs.length - 1; i++) {
    if (t >= kfs[i].t && t <= kfs[i + 1].t) {
      const dt = Math.max(0.001, kfs[i + 1].t - kfs[i].t);
      const r = (t - kfs[i].t) / dt;
      return {
        x: kfs[i].x + (kfs[i + 1].x - kfs[i].x) * r,
        y: kfs[i].y + (kfs[i + 1].y - kfs[i].y) * r,
      };
    }
  }
  const last = kfs[kfs.length - 1];
  return { x: last.x, y: last.y };
}

/**
 * Generates practical, non-enforcement road-safety engineering interventions
 * based on the road-user pair and deterministic risk signals.
 */
export function buildInterventions(
  primary: RoadUserCategory,
  secondary: RoadUserCategory,
  closingSpeedMps: number,
  trajectoryConflict: boolean
): string[] {
  const pair = new Set([primary, secondary]);
  const recommendations: string[] = [];

  if (pair.has('Pedestrian') && pair.has('Two-wheeler')) {
    recommendations.push('Improve pedestrian crossing visibility with high-contrast markings and advance warning signage.');
    recommendations.push('Evaluate speed-calming measures (raised crosswalk or rumble strips) prior to the conflict zone.');
    if (trajectoryConflict) {
      recommendations.push('Review curb-line sightlines and consider dedicated pedestrian lead intervals.');
    }
  } else if (pair.has('Pedestrian')) {
    recommendations.push('Review pedestrian crossing phase timing and refuge island protection.');
    recommendations.push('Improve corridor illumination at conflict approaches during evening peak hours.');
  } else if (pair.has('Two-wheeler') || pair.has('Bicycle')) {
    recommendations.push('Evaluate lane-channelization markings to separate vulnerable two-wheelers from turning traffic.');
    recommendations.push('Inspect junction sight triangles for turning vehicles.');
  } else {
    recommendations.push('Conduct intersection timing review for conflicting turning movements.');
  }

  if (closingSpeedMps >= 6.5) {
    recommendations.push('Investigate approach speed control and advance hazard signage upstream of the junction.');
  }

  return recommendations.slice(0, 4);
}

/**
 * Computes deterministic, explainable pairwise interaction risk from position,
 * relative velocity, trajectory intersection geometry, and TTC-style margin.
 */
export function assessPairwiseRisk(
  a: TrackedObjectState,
  b: TrackedObjectState,
  pixelsPerMeter: number,
  config: RiskEngineConfig = DEFAULT_RISK_ENGINE_CONFIG
): PairwiseInteractionAssessment {
  const dxMeters = (b.position.x - a.position.x) / pixelsPerMeter;
  const dyMeters = (b.position.y - a.position.y) / pixelsPerMeter;
  const distanceMeters = Math.max(0.2, Math.hypot(dxMeters, dyMeters));

  const rvx = (b.velocity.vx - a.velocity.vx) / pixelsPerMeter;
  const rvy = (b.velocity.vy - a.velocity.vy) / pixelsPerMeter;
  const relSpeedSq = rvx * rvx + rvy * rvy;

  // Closing speed along the line of sight (positive when approaching)
  const ux = dxMeters / distanceMeters;
  const uy = dyMeters / distanceMeters;
  const closingSpeedMps = Math.max(0, -(rvx * ux + rvy * uy));

  // Time to closest point of approach (CPA)
  let tClosest = 0;
  let minFutureDistance = distanceMeters;
  if (relSpeedSq > 0.04 && closingSpeedMps > 0.25) {
    tClosest = clamp(-(dxMeters * rvx + dyMeters * rvy) / relSpeedSq, 0, 8.0);
    const futureDx = dxMeters + rvx * tClosest;
    const futureDy = dyMeters + rvy * tClosest;
    minFutureDistance = Math.hypot(futureDx, futureDy);
  }

  const trajectoryConflict =
    closingSpeedMps > 0.6 && minFutureDistance <= 2.6 && tClosest > 0 && tClosest <= 4.5;

  const ttcSeconds =
    closingSpeedMps > 0.5 && trajectoryConflict
      ? Number(clamp(distanceMeters / closingSpeedMps, 0.2, 12.0).toFixed(1))
      : null;

  // Factor 1: Trajectory conflict score
  let trajectoryScore = 0;
  if (trajectoryConflict) {
    const conflictSeverity = clamp(1 - minFutureDistance / 2.6, 0.35, 1);
    trajectoryScore = Math.round(config.weights.trajectoryConflictMax * conflictSeverity);
  } else if (closingSpeedMps > 0.8 && minFutureDistance <= 4.5) {
    trajectoryScore = Math.round(config.weights.trajectoryConflictMax * 0.28);
  }

  // Factor 2: Closing speed score
  const speedRatio = clamp(closingSpeedMps / 11.0, 0, 1);
  const closingSpeedScore = Math.round(config.weights.closingSpeedMax * speedRatio);

  // Factor 3: Relative proximity score
  const proxRatio = clamp(1 - (distanceMeters - 1.2) / Math.max(2, config.proximityAlertMeters), 0, 1);
  const proximityScore = Math.round(config.weights.proximityMax * proxRatio);

  // Factor 4: TTC-style signal score
  let ttcScore = 0;
  if (ttcSeconds !== null && ttcSeconds <= config.ttcWarningSeconds) {
    const ttcUrgency = clamp(
      (config.ttcWarningSeconds - ttcSeconds) /
        Math.max(0.4, config.ttcWarningSeconds - config.ttcCriticalSeconds * 0.5),
      0.15,
      1
    );
    ttcScore = Math.round(config.weights.ttcSignalMax * ttcUrgency);
  }

  // Factor 5: Vulnerable road user exposure weighting (pedestrian + two-wheeler focus)
  let vulnerableScore = 0;
  if (isVulnerableUser(a.category) && isVulnerableUser(b.category)) {
    vulnerableScore = config.weights.vulnerableUserMax;
  } else if (isVulnerableUser(a.category) || isVulnerableUser(b.category)) {
    vulnerableScore = Math.round(config.weights.vulnerableUserMax * 0.65);
  }

  const total = clamp(
    trajectoryScore + closingSpeedScore + proximityScore + ttcScore + vulnerableScore,
    0,
    100
  );
  const riskLevel = classifyRiskScore(total, config);

  const proximityLabel: 'Low' | 'Moderate' | 'High' =
    distanceMeters <= 3.5 ? 'High' : distanceMeters <= 7.0 ? 'Moderate' : 'Low';

  const avgConfidence = (a.confidence + b.confidence) / 2;
  const confidenceLabel: 'Low' | 'Moderate' | 'High' =
    avgConfidence >= 0.88 ? 'High' : avgConfidence >= 0.72 ? 'Moderate' : 'Low';

  const breakdown: RiskFactorBreakdown = {
    trajectoryConflict: trajectoryScore,
    closingSpeed: closingSpeedScore,
    proximity: proximityScore,
    ttcSignal: ttcScore,
    vulnerableUserWeight: vulnerableScore,
    total,
  };

  let explanation = 'Road users are maintaining a stable separation margin along non-intersecting paths.';
  if (riskLevel === 'CRITICAL') {
    explanation =
      'Two road users are approaching a shared trajectory with a rapidly decreasing safety margin and minimal time-to-collision buffer.';
  } else if (riskLevel === 'HIGH') {
    explanation =
      'Converging trajectories and elevated closing speed are narrowing the safety buffer between vulnerable road users.';
  } else if (riskLevel === 'MODERATE') {
    explanation =
      'Moderate proximity detected in a shared zone; relative trajectories indicate early caution is warranted.';
  }

  // Order primary/secondary consistently with Pedestrian/Two-wheeler priority
  const [primary, secondary] =
    a.category === 'Pedestrian' || (b.category !== 'Pedestrian' && a.category === 'Two-wheeler')
      ? [a, b]
      : [b, a];

  return {
    primaryTrackId: primary.trackId,
    primaryCategory: primary.category,
    secondaryTrackId: secondary.trackId,
    secondaryCategory: secondary.category,
    distanceMeters: Number(distanceMeters.toFixed(1)),
    closingSpeedMps: Number(closingSpeedMps.toFixed(1)),
    ttcSeconds,
    trajectoryConflict,
    proximityLabel,
    confidenceLabel,
    riskScore: total,
    riskLevel,
    breakdown,
    explanation,
    interventions: buildInterventions(
      primary.category,
      secondary.category,
      closingSpeedMps,
      trajectoryConflict
    ),
  };
}

/**
 * Evaluates all pairs in a frame and returns the highest-risk active interaction
 * alongside all pair assessments.
 */
export function evaluateSceneFrame(
  objects: TrackedObjectState[],
  pixelsPerMeter: number,
  config: RiskEngineConfig = DEFAULT_RISK_ENGINE_CONFIG
): {
  peakInteraction: PairwiseInteractionAssessment | null;
  allInteractions: PairwiseInteractionAssessment[];
} {
  const allInteractions: PairwiseInteractionAssessment[] = [];

  for (let i = 0; i < objects.length; i++) {
    for (let j = i + 1; j < objects.length; j++) {
      const assessment = assessPairwiseRisk(objects[i], objects[j], pixelsPerMeter, config);
      allInteractions.push(assessment);
    }
  }

  allInteractions.sort((x, y) => y.riskScore - x.riskScore);
  return {
    peakInteraction: allInteractions[0] ?? null,
    allInteractions,
  };
}

/**
 * Deterministic scoring for uploaded video keyframe analysis observations.
 * Converts structured vision observations into transparent AURA PoC scores.
 */
export function scoreObservedInteraction(
  primaryCategory: RoadUserCategory,
  secondaryCategory: RoadUserCategory,
  estimatedDistanceMeters: number,
  estimatedClosingSpeedMps: number,
  trajectoryConflictDetected: boolean,
  confidenceAvg: number,
  config: RiskEngineConfig = DEFAULT_RISK_ENGINE_CONFIG
): PairwiseInteractionAssessment {
  const dist = Math.max(0.3, estimatedDistanceMeters);
  const speed = Math.max(0, estimatedClosingSpeedMps);
  const ttcSeconds =
    trajectoryConflictDetected && speed > 0.5
      ? Number(clamp(dist / speed, 0.2, 12.0).toFixed(1))
      : null;

  const trajectoryScore = trajectoryConflictDetected
    ? Math.round(config.weights.trajectoryConflictMax * 0.92)
    : Math.round(config.weights.trajectoryConflictMax * 0.2);

  const closingSpeedScore = Math.round(
    config.weights.closingSpeedMax * clamp(speed / 11.0, 0, 1)
  );
  const proximityScore = Math.round(
    config.weights.proximityMax *
      clamp(1 - (dist - 1.2) / Math.max(2, config.proximityAlertMeters), 0, 1)
  );

  let ttcScore = 0;
  if (ttcSeconds !== null && ttcSeconds <= config.ttcWarningSeconds) {
    ttcScore = Math.round(
      config.weights.ttcSignalMax *
        clamp(
          (config.ttcWarningSeconds - ttcSeconds) /
            Math.max(0.4, config.ttcWarningSeconds - config.ttcCriticalSeconds * 0.5),
          0.15,
          1
        )
    );
  }

  let vulnerableScore = 0;
  if (isVulnerableUser(primaryCategory) && isVulnerableUser(secondaryCategory)) {
    vulnerableScore = config.weights.vulnerableUserMax;
  } else if (isVulnerableUser(primaryCategory) || isVulnerableUser(secondaryCategory)) {
    vulnerableScore = Math.round(config.weights.vulnerableUserMax * 0.65);
  }

  const total = clamp(
    trajectoryScore + closingSpeedScore + proximityScore + ttcScore + vulnerableScore,
    0,
    100
  );
  const riskLevel = classifyRiskScore(total, config);

  return {
    primaryTrackId: 'VID-01',
    primaryCategory,
    secondaryTrackId: 'VID-02',
    secondaryCategory,
    distanceMeters: Number(dist.toFixed(1)),
    closingSpeedMps: Number(speed.toFixed(1)),
    ttcSeconds,
    trajectoryConflict: trajectoryConflictDetected,
    proximityLabel: dist <= 3.5 ? 'High' : dist <= 7.0 ? 'Moderate' : 'Low',
    confidenceLabel: confidenceAvg >= 0.85 ? 'High' : confidenceAvg >= 0.7 ? 'Moderate' : 'Low',
    riskScore: total,
    riskLevel,
    breakdown: {
      trajectoryConflict: trajectoryScore,
      closingSpeed: closingSpeedScore,
      proximity: proximityScore,
      ttcSignal: ttcScore,
      vulnerableUserWeight: vulnerableScore,
      total,
    },
    explanation:
      riskLevel === 'CRITICAL'
        ? 'Two road users appear on converging trajectories with a narrow spatial margin in the analyzed frame.'
        : riskLevel === 'HIGH'
          ? 'Elevated proximity and potential path overlap observed between road users.'
          : riskLevel === 'MODERATE'
            ? 'Moderate road-user proximity observed in a shared corridor.'
            : 'Road users appear separated with adequate spatial margin.',
    interventions: buildInterventions(
      primaryCategory,
      secondaryCategory,
      speed,
      trajectoryConflictDetected
    ),
  };
}
