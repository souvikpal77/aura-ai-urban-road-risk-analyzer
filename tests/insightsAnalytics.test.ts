import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  GeminiServiceError,
  generateInsightsBriefWithGemini,
} from '../server/gemini.ts';
import { HotspotsPage } from '../src/components/HotspotsPage.tsx';
import { InsightsPage } from '../src/components/InsightsPage.tsx';
import type { RiskEvent } from '../src/types/aura.ts';
import {
  buildDeterministicInsightsBrief,
  computeEventsOverTime,
  computeHotspotContexts,
  computeInsightsSummary,
  computeInteractionIntelligence,
  computePeakPeriods,
  computeRiskDistribution,
  generatePatternRecommendations,
} from '../src/utils/insightsAnalytics.ts';

function makeEvent(overrides: Partial<RiskEvent> = {}): RiskEvent {
  return {
    id: 1,
    eventCode: 'EVT-2027-0001',
    timestampIso: '2027-03-15T18:15:00Z',
    scenarioId: 'scenario_critical',
    scenarioName: 'Critical Near-Miss',
    dataOrigin: 'DEMO_SCENARIO',
    locationLabel: 'Junction A · Northbound Crosswalk',
    primaryUserType: 'Pedestrian',
    secondaryUserType: 'Two-wheeler',
    primaryTrackId: 'PED-01',
    secondaryTrackId: '2W-02',
    riskLevel: 'CRITICAL',
    riskScore: 84,
    ttcSeconds: 1.6,
    proximityLabel: 'High',
    trajectoryConflict: true,
    confidenceLabel: 'High',
    status: 'Recorded',
    reason: 'Converging trajectories with short TTC buffer.',
    breakdown: {
      trajectoryConflict: 32,
      closingSpeed: 22,
      proximity: 17,
      ttcSignal: 5,
      vulnerableUserWeight: 8,
      total: 84,
    },
    timeline: [
      {
        timeLabel: '00:00:02',
        offsetSeconds: 2.0,
        message: 'Conflict flagged',
        level: 'CRITICAL',
      },
    ],
    recommendedInterventions: ['Review pedestrian crossing sightlines.'],
    aiExplanation: null,
    createdAt: '2027-03-15T18:15:00Z',
    ...overrides,
  };
}

test('1. Empty event dataset renders honest empty states with zero fabricated metrics', () => {
  const empty: RiskEvent[] = [];
  const summary = computeInsightsSummary(empty);
  const distribution = computeRiskDistribution(empty);
  const timeline = computeEventsOverTime(empty);
  const interactions = computeInteractionIntelligence(empty);
  const peakPeriods = computePeakPeriods(empty);
  const hotspots = computeHotspotContexts(empty);
  const recs = generatePatternRecommendations(empty);
  const brief = buildDeterministicInsightsBrief(summary, hotspots, recs);

  assert.equal(summary.total, 0);
  assert.equal(summary.isLowData, false);
  assert.equal(summary.mostFrequentInteraction, null);
  assert.equal(summary.peakRiskPeriod, null);
  assert.equal(timeline.mode, 'empty');
  assert.deepEqual(timeline.points, []);
  assert.deepEqual(interactions, []);
  assert.equal(peakPeriods.sufficientData, false);
  assert.deepEqual(hotspots, []);
  assert.deepEqual(recs, []);
  assert.ok(distribution.every((d) => d.count === 0 && d.percentage === null));
  assert.equal(brief.sourceMode, 'deterministic');

  const insightsHtml = renderToStaticMarkup(
    createElement(InsightsPage, {
      events: [],
      aiConfigured: false,
      onOpenLiveAnalysis: () => {},
      onLaunchScenario: () => {},
    })
  );
  assert.ok(insightsHtml.includes('No recorded risk events yet'));
  assert.ok(insightsHtml.includes('Open Live Analysis'));

  const hotspotsHtml = renderToStaticMarkup(
    createElement(HotspotsPage, {
      events: [],
      onLaunchScenario: () => {},
      onOpenLiveAnalysis: () => {},
      onOpenInsights: () => {},
    })
  );
  assert.ok(hotspotsHtml.includes('No hotspot contexts recorded yet'));
  assert.ok(hotspotsHtml.includes('Geographic hotspot analysis requires location-enabled observations.'));
});

test('2. Single event suppresses misleading percentages and marks peak-risk period insufficient', () => {
  const single = [makeEvent({ id: 10, riskLevel: 'HIGH', riskScore: 62 })];
  const summary = computeInsightsSummary(single, true);
  const distribution = computeRiskDistribution(single);
  const interactions = computeInteractionIntelligence(single);
  const peakPeriods = computePeakPeriods(single, true);

  assert.equal(summary.total, 1);
  assert.equal(summary.high, 1);
  assert.equal(summary.isLowData, true);
  assert.equal(summary.peakRiskPeriod, null);
  assert.ok(distribution.every((d) => d.percentage === null));
  assert.equal(interactions.length, 1);
  assert.equal(interactions[0].percentage, null);
  assert.equal(peakPeriods.sufficientData, false);
  assert.equal(peakPeriods.highestConcentrationPeriod, null);
});

test('3. Mixed severity events compute exact tier counts and percentages matching records', () => {
  const events: RiskEvent[] = [
    makeEvent({ id: 1, riskLevel: 'CRITICAL', riskScore: 86 }),
    makeEvent({ id: 2, riskLevel: 'CRITICAL', riskScore: 81 }),
    makeEvent({ id: 3, riskLevel: 'HIGH', riskScore: 64 }),
    makeEvent({ id: 4, riskLevel: 'MODERATE', riskScore: 38 }),
    makeEvent({ id: 5, riskLevel: 'LOW', riskScore: 14 }),
  ];

  const summary = computeInsightsSummary(events, true);
  const dist = computeRiskDistribution(events);

  assert.equal(summary.total, 5);
  assert.equal(summary.critical, 2);
  assert.equal(summary.high, 1);
  assert.equal(summary.moderate, 1);
  assert.equal(summary.low, 1);
  assert.equal(summary.isLowData, true);

  assert.deepEqual(dist, [
    { level: 'CRITICAL', count: 2, percentage: 40 },
    { level: 'HIGH', count: 1, percentage: 20 },
    { level: 'MODERATE', count: 1, percentage: 20 },
    { level: 'LOW', count: 1, percentage: 20 },
  ]);
});

test('4. Multiple interaction types aggregate strictly from observed pairs and compute averages', () => {
  const events: RiskEvent[] = [
    makeEvent({
      id: 1,
      primaryUserType: 'Two-wheeler',
      secondaryUserType: 'Pedestrian',
      riskLevel: 'CRITICAL',
      riskScore: 90,
      trajectoryConflict: true,
    }),
    makeEvent({
      id: 2,
      primaryUserType: 'Pedestrian',
      secondaryUserType: 'Two-wheeler',
      riskLevel: 'HIGH',
      riskScore: 70,
      trajectoryConflict: true,
    }),
    makeEvent({
      id: 3,
      primaryUserType: 'Pedestrian',
      secondaryUserType: 'Car',
      riskLevel: 'MODERATE',
      riskScore: 40,
      trajectoryConflict: false,
    }),
  ];

  const pairs = computeInteractionIntelligence(events);
  assert.equal(pairs.length, 2);
  assert.equal(pairs[0].label, 'Pedestrian × Two-wheeler');
  assert.equal(pairs[0].count, 2);
  assert.equal(pairs[0].avgRiskScore, 80);
  assert.equal(pairs[0].highestSeverity, 'CRITICAL');
  assert.equal(pairs[0].conflictCount, 2);
  assert.equal(pairs[0].percentage, 67);

  assert.equal(pairs[1].label, 'Pedestrian × Car');
  assert.equal(pairs[1].count, 1);
  assert.equal(pairs[1].avgRiskScore, 40);
  assert.equal(pairs[1].percentage, 33);
});

test('5. Timeline aggregation chooses chronological vs daily grouping and tracks provisional flag', () => {
  const sameDay = [
    makeEvent({ id: 1, timestampIso: '2027-03-15T08:10:00Z', riskLevel: 'MODERATE', riskScore: 36 }),
    makeEvent({ id: 2, timestampIso: '2027-03-15T08:10:00Z', riskLevel: 'HIGH', riskScore: 60 }),
    makeEvent({ id: 3, timestampIso: '2027-03-15T14:25:00Z', riskLevel: 'LOW', riskScore: 15 }),
  ];

  const chrono = computeEventsOverTime(sameDay, true);
  assert.equal(chrono.mode, 'chronological');
  assert.equal(chrono.isProvisional, true);
  assert.equal(chrono.points.length, 2);
  assert.equal(chrono.points[0].label, '08:10');
  assert.equal(chrono.points[0].count, 2);
  assert.equal(chrono.points[0].highestSeverity, 'HIGH');
  assert.equal(chrono.points[1].label, '14:25');
  assert.equal(chrono.points[1].count, 1);

  const multiDay = Array.from({ length: 8 }, (_, idx) =>
    makeEvent({
      id: idx + 1,
      timestampIso: `2027-03-${String(10 + Math.floor(idx / 2)).padStart(2, '0')}T10:00:00Z`,
      riskLevel: idx === 0 ? 'CRITICAL' : 'MODERATE',
      riskScore: idx === 0 ? 85 : 34,
    })
  );

  const daily = computeEventsOverTime(multiDay, true);
  assert.equal(daily.mode, 'daily');
  assert.equal(daily.isProvisional, false);
  assert.equal(daily.points.length, 4);
  assert.equal(daily.points[0].label, '03-10');
  assert.equal(daily.points[0].count, 2);
  assert.equal(daily.points[0].highestSeverity, 'CRITICAL');
});

test('6. Limited-data (< 6 events) renders LIMITED SAMPLE notice and provisional timeline cue', () => {
  const smallSample = [
    makeEvent({ id: 1, timestampIso: '2027-03-15T09:00:00Z', riskLevel: 'CRITICAL', riskScore: 84 }),
    makeEvent({ id: 2, timestampIso: '2027-03-15T09:30:00Z', riskLevel: 'HIGH', riskScore: 60 }),
    makeEvent({ id: 3, timestampIso: '2027-03-15T18:00:00Z', riskLevel: 'MODERATE', riskScore: 36 }),
  ];

  const summary = computeInsightsSummary(smallSample, true);
  assert.equal(summary.isLowData, true);
  assert.equal(summary.peakRiskPeriod?.period, 'Morning');

  const html = renderToStaticMarkup(
    createElement(InsightsPage, {
      events: smallSample,
      aiConfigured: false,
      onOpenLiveAnalysis: () => {},
      onLaunchScenario: () => {},
    })
  );
  assert.ok(html.includes('LIMITED SAMPLE'));
  assert.ok(html.includes('Limited event history — trend interpretation is provisional.'));
  assert.ok(html.includes('POC HOTSPOT INTELLIGENCE'));
});

test('7. Hotspot context aggregation groups by context, preserves origin, and marks hasCoordinates false', () => {
  const events: RiskEvent[] = [
    makeEvent({
      id: 1,
      locationLabel: 'Market Junction · West',
      dataOrigin: 'DEMO_SCENARIO',
      scenarioId: 'scenario_critical',
      riskLevel: 'CRITICAL',
      riskScore: 86,
    }),
    makeEvent({
      id: 2,
      locationLabel: 'Market Junction · West',
      dataOrigin: 'UPLOADED_VIDEO',
      scenarioId: 'uploaded_video',
      riskLevel: 'HIGH',
      riskScore: 64,
    }),
    makeEvent({
      id: 3,
      locationLabel: 'School Gate Crossing',
      dataOrigin: 'DEMO_SCENARIO',
      scenarioId: 'scenario_moderate',
      riskLevel: 'MODERATE',
      riskScore: 35,
    }),
  ];

  const hotspots = computeHotspotContexts(events);
  assert.equal(hotspots.length, 2);
  assert.equal(hotspots[0].context, 'Market Junction · West');
  assert.equal(hotspots[0].eventCount, 2);
  assert.equal(hotspots[0].criticalCount, 1);
  assert.equal(hotspots[0].highCount, 1);
  assert.equal(hotspots[0].highestSeverity, 'CRITICAL');
  assert.equal(hotspots[0].avgRiskScore, 75);
  assert.equal(hotspots[0].originType, 'Mixed');
  assert.equal(hotspots[0].hasCoordinates, false);
  assert.equal(hotspots[0].scenarioId, 'scenario_critical');

  assert.equal(hotspots[1].context, 'School Gate Crossing');
  assert.equal(hotspots[1].originType, 'Demo Scenario');
  assert.equal(hotspots[1].hasCoordinates, false);
});

test('8. Invalid timestamps and missing location metadata degrade gracefully without crashing', () => {
  const malformed: RiskEvent[] = [
    makeEvent({
      id: 1,
      timestampIso: 'not-a-valid-date',
      locationLabel: '   ',
      scenarioName: '',
      dataOrigin: 'UPLOADED_VIDEO',
      scenarioId: 'uploaded_clip',
      riskLevel: 'HIGH',
      riskScore: 55,
    }),
  ];

  const timeline = computeEventsOverTime(malformed, true);
  assert.equal(timeline.mode, 'empty');
  assert.deepEqual(timeline.points, []);

  const peaks = computePeakPeriods(malformed, true);
  assert.equal(peaks.validTimestampCount, 0);
  assert.equal(peaks.sufficientData, false);

  const hotspots = computeHotspotContexts(malformed);
  assert.equal(hotspots.length, 1);
  assert.equal(hotspots[0].context, 'Unspecified road context');
  assert.equal(hotspots[0].originType, 'Uploaded Video');
  assert.equal(hotspots[0].scenarioId, null);
});

test('9. Pattern-grounded recommendations reflect elevated interactions vs nominal LOW baseline', () => {
  const elevatedEvents: RiskEvent[] = [
    makeEvent({
      id: 1,
      timestampIso: '2027-03-15T18:10:00Z',
      primaryUserType: 'Pedestrian',
      secondaryUserType: 'Two-wheeler',
      riskLevel: 'CRITICAL',
      ttcSeconds: 1.5,
      breakdown: {
        trajectoryConflict: 32,
        closingSpeed: 22,
        proximity: 17,
        ttcSignal: 5,
        vulnerableUserWeight: 8,
        total: 84,
      },
    }),
    makeEvent({
      id: 2,
      timestampIso: '2027-03-15T18:20:00Z',
      primaryUserType: 'Pedestrian',
      secondaryUserType: 'Car',
      riskLevel: 'HIGH',
      ttcSeconds: 2.0,
    }),
    makeEvent({
      id: 3,
      timestampIso: '2027-03-15T18:45:00Z',
      primaryUserType: 'Pedestrian',
      secondaryUserType: 'Two-wheeler',
      riskLevel: 'MODERATE',
      ttcSeconds: 3.1,
    }),
  ];

  const elevatedRecs = generatePatternRecommendations(elevatedEvents, true);
  const ids = elevatedRecs.map((r) => r.id);
  assert.ok(ids.includes('ped-2w-crossing'));
  assert.ok(ids.includes('approach-speed'));
  assert.ok(ids.includes('ped-vehicle-turns'));
  assert.ok(ids.includes('period-monitoring'));

  const nominalOnly: RiskEvent[] = [
    makeEvent({
      id: 10,
      riskLevel: 'LOW',
      riskScore: 12,
      ttcSeconds: null,
      breakdown: {
        trajectoryConflict: 0,
        closingSpeed: 4,
        proximity: 4,
        ttcSignal: 0,
        vulnerableUserWeight: 4,
        total: 12,
      },
    }),
  ];
  const nominalRecs = generatePatternRecommendations(nominalOnly, true);
  assert.equal(nominalRecs.length, 1);
  assert.equal(nominalRecs[0].id, 'nominal-baseline');
});

test('10. Gemini insights brief throws structured 503 when unconfigured and deterministic fallback succeeds', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = '';

  const sample = [
    makeEvent({
      id: 1,
      locationLabel: 'Station Road Crosswalk',
      riskLevel: 'CRITICAL',
      riskScore: 84,
    }),
  ];
  const summary = computeInsightsSummary(sample, true);
  const interactions = computeInteractionIntelligence(sample);
  const hotspots = computeHotspotContexts(sample);
  const peakPeriods = computePeakPeriods(sample, true);
  const recommendations = generatePatternRecommendations(sample, true);

  try {
    await assert.rejects(
      () =>
        generateInsightsBriefWithGemini({
          summary,
          interactions,
          hotspots,
          peakPeriods,
          recommendations,
        }),
      (err: unknown) => err instanceof GeminiServiceError && err.statusCode === 503
    );

    const fallback = buildDeterministicInsightsBrief(summary, hotspots, recommendations);
    assert.equal(fallback.sourceMode, 'deterministic');
    assert.ok(fallback.whatObserved.includes('1 recorded SQLite event(s)'));
    assert.ok(fallback.whatObserved.includes('CRITICAL'));
    assert.ok(fallback.whatItMayIndicate.includes('Station Road Crosswalk'));
    assert.ok(fallback.recommendedNextStep.length > 20);
  } finally {
    if (prevKey !== undefined) {
      process.env.GEMINI_API_KEY = prevKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
  }
});
