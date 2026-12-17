import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyRiskScore,
  DEFAULT_RISK_ENGINE_CONFIG,
  evaluateSceneFrame,
  sampleScenarioActorsAtTime,
  scoreObservedInteraction,
} from '../src/engine/riskEngine.ts';
import { getScenarioById } from '../src/data/scenarios.ts';

test('classifyRiskScore maps PoC ranges accurately', () => {
  assert.equal(classifyRiskScore(0), 'LOW');
  assert.equal(classifyRiskScore(24), 'LOW');
  assert.equal(classifyRiskScore(25), 'MODERATE');
  assert.equal(classifyRiskScore(49), 'MODERATE');
  assert.equal(classifyRiskScore(50), 'HIGH');
  assert.equal(classifyRiskScore(74), 'HIGH');
  assert.equal(classifyRiskScore(75), 'CRITICAL');
  assert.equal(classifyRiskScore(100), 'CRITICAL');
});

test('Scenario 01 (Safe Crossing) remains LOW risk across playback', () => {
  const safeScenario = getScenarioById('scenario_safe');
  let maxScore = 0;
  for (let t = 0; t <= safeScenario.durationSeconds; t += 0.25) {
    const actors = sampleScenarioActorsAtTime(safeScenario, t);
    const { peakInteraction } = evaluateSceneFrame(
      actors,
      safeScenario.pixelsPerMeter,
      DEFAULT_RISK_ENGINE_CONFIG
    );
    if (peakInteraction && peakInteraction.riskScore > maxScore) {
      maxScore = peakInteraction.riskScore;
    }
  }
  assert.ok(maxScore < 25, `Expected safe crossing peak < 25, got ${maxScore}`);
});

test('Scenario 02 (Moderate Interaction) escalates to MODERATE without hitting HIGH and separates cleanly', () => {
  const modScenario = getScenarioById('scenario_moderate');
  let maxScore = 0;
  let initialLevel: string | null = null;
  let endLevel: string | null = null;

  for (let t = 0; t <= modScenario.durationSeconds; t += 0.2) {
    const actors = sampleScenarioActorsAtTime(modScenario, Number(t.toFixed(2)));
    const { peakInteraction } = evaluateSceneFrame(
      actors,
      modScenario.pixelsPerMeter,
      DEFAULT_RISK_ENGINE_CONFIG
    );
    if (peakInteraction) {
      if (t === 0) initialLevel = peakInteraction.riskLevel;
      endLevel = peakInteraction.riskLevel;
      if (peakInteraction.riskScore > maxScore) maxScore = peakInteraction.riskScore;
    }
  }

  assert.equal(initialLevel, 'LOW');
  assert.ok(maxScore >= 25 && maxScore < 50, `Expected moderate peak 25..49, got ${maxScore}`);
  assert.equal(endLevel, 'LOW');
});

test('Scenario 03 (Critical Near-Miss) escalates LOW -> MODERATE -> HIGH -> CRITICAL and returns LOW', () => {
  const critScenario = getScenarioById('scenario_critical');
  let maxScore = 0;
  let sawConflict = false;
  let minTtc: number | null = null;
  const visitedLevels: string[] = [];

  for (let t = 0; t <= critScenario.durationSeconds; t += 0.2) {
    const actors = sampleScenarioActorsAtTime(critScenario, Number(t.toFixed(2)));
    const { peakInteraction } = evaluateSceneFrame(
      actors,
      critScenario.pixelsPerMeter,
      DEFAULT_RISK_ENGINE_CONFIG
    );
    if (peakInteraction) {
      if (visitedLevels[visitedLevels.length - 1] !== peakInteraction.riskLevel) {
        visitedLevels.push(peakInteraction.riskLevel);
      }
      if (peakInteraction.riskScore > maxScore) maxScore = peakInteraction.riskScore;
      if (peakInteraction.trajectoryConflict) sawConflict = true;
      if (
        peakInteraction.ttcSeconds !== null &&
        (minTtc === null || peakInteraction.ttcSeconds < minTtc)
      ) {
        minTtc = peakInteraction.ttcSeconds;
      }
    }
  }

  assert.ok(sawConflict, 'Expected trajectory conflict detection');
  assert.ok(maxScore >= 75, `Expected CRITICAL risk score >= 75, got ${maxScore}`);
  assert.ok(minTtc !== null && minTtc <= 2.2, `Expected low TTC signal, got ${minTtc}`);
  for (const required of ['LOW', 'MODERATE', 'HIGH', 'CRITICAL']) {
    assert.ok(visitedLevels.includes(required), `Expected scenario to pass through ${required}, visited: ${visitedLevels.join(' -> ')}`);
  }
  assert.equal(visitedLevels[0], 'LOW');
  assert.equal(visitedLevels[visitedLevels.length - 1], 'LOW');
});

test('scoreObservedInteraction produces decomposable breakdown summing to total', () => {
  const result = scoreObservedInteraction(
    'Pedestrian',
    'Two-wheeler',
    3.0,
    6.5,
    true,
    0.92,
    DEFAULT_RISK_ENGINE_CONFIG
  );
  const sum =
    result.breakdown.trajectoryConflict +
    result.breakdown.closingSpeed +
    result.breakdown.proximity +
    result.breakdown.ttcSignal +
    result.breakdown.vulnerableUserWeight;
  assert.equal(result.breakdown.total, result.riskScore);
  assert.equal(Math.min(100, sum), result.riskScore);
  assert.ok(result.interventions.length > 0);
});
