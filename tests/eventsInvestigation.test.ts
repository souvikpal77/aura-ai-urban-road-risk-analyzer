import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createRiskEvent,
  deleteRiskEvent,
  getRiskEventById,
  listRiskEvents,
  updateRiskEventStatus,
} from '../server/db.ts';
import { explainRiskEventWithGemini, GeminiServiceError } from '../server/gemini.ts';
import { EventInvestigationContent } from '../src/components/EventInvestigationContent.tsx';
import { RiskEventsPage } from '../src/components/RiskEventsPage.tsx';
import type { RiskEvent } from '../src/types/aura.ts';
import {
  buildDeterministicEventsSummary,
  buildDeterministicExplanation,
  buildEventEvidence,
  computeEventSummary,
  filterRiskEvents,
} from '../src/utils/eventInvestigation.ts';

function makeMockEvent(overrides: Partial<RiskEvent> = {}): RiskEvent {
  return {
    id: 901,
    eventCode: 'EVT-2027-0901',
    timestampIso: new Date().toISOString(),
    scenarioId: 'scenario_critical',
    scenarioName: 'Critical Near-Miss',
    dataOrigin: 'DEMO_SCENARIO',
    locationLabel: 'Junction A · Northbound Crosswalk',
    primaryUserType: 'Pedestrian',
    secondaryUserType: 'Two-wheeler',
    primaryTrackId: 'PED-17',
    secondaryTrackId: '2W-24',
    riskLevel: 'CRITICAL',
    riskScore: 82,
    ttcSeconds: 1.8,
    proximityLabel: 'High',
    trajectoryConflict: true,
    confidenceLabel: 'High',
    status: 'Recorded',
    reason:
      'Pedestrian and two-wheeler trajectories converged while estimated safety margin narrowed.',
    breakdown: {
      trajectoryConflict: 32,
      closingSpeed: 21,
      proximity: 17,
      ttcSignal: 4,
      vulnerableUserWeight: 8,
      total: 82,
    },
    timeline: [
      {
        timeLabel: '00:00:00',
        offsetSeconds: 0,
        message: 'Scene initialized',
        level: 'LOW',
      },
      {
        timeLabel: '00:00:03',
        offsetSeconds: 3.4,
        message: 'Trajectory conflict detected',
        level: 'CRITICAL',
      },
    ],
    recommendedInterventions: [
      'Review pedestrian crossing visibility and speed-calming measures.',
    ],
    aiExplanation: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

test('1-3. Event creation, SQLite persistence, status transition, and retrieval', () => {
  const created = createRiskEvent({
    scenarioId: 'scenario_critical',
    scenarioName: 'Integration Test Near-Miss',
    dataOrigin: 'DEMO_SCENARIO',
    locationLabel: 'Test Junction · Crosswalk',
    primaryUserType: 'Pedestrian',
    secondaryUserType: 'Two-wheeler',
    primaryTrackId: 'PED-99',
    secondaryTrackId: '2W-99',
    riskLevel: 'CRITICAL',
    riskScore: 82,
    ttcSeconds: 1.8,
    proximityLabel: 'High',
    trajectoryConflict: true,
    confidenceLabel: 'High',
    reason: 'Converging trajectories in deterministic test.',
    breakdown: {
      trajectoryConflict: 32,
      closingSpeed: 21,
      proximity: 17,
      ttcSignal: 4,
      vulnerableUserWeight: 8,
      total: 82,
    },
    timeline: [
      {
        timeLabel: '00:00:01',
        offsetSeconds: 1.0,
        message: 'Pedestrian PED-99 detected',
        level: 'LOW',
      },
    ],
    recommendedInterventions: ['Evaluate raised crosswalk markings.'],
  });

  try {
    assert.ok(created.id > 0);
    assert.equal(created.status, 'Recorded');
    assert.equal(created.riskScore, 82);

    const fetched = getRiskEventById(created.id);
    assert.ok(fetched);
    assert.equal(fetched.eventCode, created.eventCode);
    assert.equal(fetched.breakdown.total, 82);

    const updated = updateRiskEventStatus(created.id, 'Reviewed');
    assert.ok(updated);
    assert.equal(updated.status, 'Reviewed');

    const persisted = getRiskEventById(created.id);
    assert.equal(persisted?.status, 'Reviewed');

    const listed = listRiskEvents({ level: 'CRITICAL', search: created.eventCode });
    assert.equal(listed.length, 1);
    assert.equal(listed[0].id, created.id);
  } finally {
    const removed = deleteRiskEvent(created.id);
    assert.equal(removed, true);
    assert.equal(getRiskEventById(created.id), null);
  }
});

test('4-5. Severity, interaction, time, and session filtering + dynamic summary counts', () => {
  const nowMs = Date.parse('2026-12-17T12:00:00Z');
  const events: RiskEvent[] = [
    makeMockEvent({
      id: 1,
      riskLevel: 'CRITICAL',
      primaryUserType: 'Pedestrian',
      secondaryUserType: 'Two-wheeler',
      timestampIso: '2026-12-17T11:45:00Z',
    }),
    makeMockEvent({
      id: 2,
      riskLevel: 'HIGH',
      primaryUserType: 'Two-wheeler',
      secondaryUserType: 'Car',
      timestampIso: '2026-12-17T08:00:00Z',
    }),
    makeMockEvent({
      id: 3,
      riskLevel: 'MODERATE',
      primaryUserType: 'Pedestrian',
      secondaryUserType: 'Auto-rickshaw',
      timestampIso: '2026-12-16T18:00:00Z',
    }),
    makeMockEvent({
      id: 4,
      riskLevel: 'LOW',
      primaryUserType: 'Car',
      secondaryUserType: 'Bus',
      timestampIso: '2026-12-17T11:30:00Z',
    }),
  ];

  const summary = computeEventSummary(events);
  assert.deepEqual(summary, {
    critical: 1,
    high: 1,
    moderate: 1,
    low: 1,
    total: 4,
  });

  // Severity filtering
  const highOnly = filterRiskEvents(events, {
    severity: 'HIGH',
    interaction: 'ALL',
    time: 'ALL',
    search: '',
    nowMs,
  });
  assert.deepEqual(
    highOnly.map((e) => e.id),
    [2]
  );

  // Interaction filtering
  assert.deepEqual(
    filterRiskEvents(events, {
      severity: 'ALL',
      interaction: 'PED_2W',
      time: 'ALL',
      search: '',
      nowMs,
    }).map((e) => e.id),
    [1]
  );
  assert.deepEqual(
    filterRiskEvents(events, {
      severity: 'ALL',
      interaction: '2W_VEHICLE',
      time: 'ALL',
      search: '',
      nowMs,
    }).map((e) => e.id),
    [2]
  );
  assert.deepEqual(
    filterRiskEvents(events, {
      severity: 'ALL',
      interaction: 'PED_VEHICLE',
      time: 'ALL',
      search: '',
      nowMs,
    }).map((e) => e.id),
    [3]
  );
  assert.deepEqual(
    filterRiskEvents(events, {
      severity: 'ALL',
      interaction: 'OTHER',
      time: 'ALL',
      search: '',
      nowMs,
    }).map((e) => e.id),
    [4]
  );

  // Time & Session filtering
  assert.deepEqual(
    filterRiskEvents(events, {
      severity: 'ALL',
      interaction: 'ALL',
      time: 'RECENT',
      search: '',
      nowMs,
    }).map((e) => e.id),
    [1, 4]
  );
  assert.deepEqual(
    filterRiskEvents(events, {
      severity: 'ALL',
      interaction: 'ALL',
      time: 'SESSION',
      search: '',
      sessionEventIds: new Set([1, 3]),
      nowMs,
    }).map((e) => e.id),
    [1, 3]
  );
});

test('6. Event detail rendering outputs Evidence, Timeline, Intervention, and Provenance', () => {
  const sample = makeMockEvent({ eventCode: 'AURA-0042', riskScore: 82 });
  const html = renderToStaticMarkup(
    createElement(EventInvestigationContent, {
      event: sample,
      aiConfigured: false,
      onEventUpdated: () => {},
    })
  );

  assert.ok(html.includes('EVENT AURA-0042'));
  assert.ok(html.includes('82'));
  assert.ok(html.includes('CRITICAL'));
  assert.ok(html.includes('What happened?'));
  assert.ok(html.includes('Evidence'));
  assert.ok(html.includes('Trajectory conflict'));
  assert.ok(html.includes('+32'));
  assert.ok(html.includes('Event Timeline'));
  assert.ok(html.includes('Possible Intervention'));
  assert.ok(html.includes('DECISION-SUPPORT SUGGESTION'));
  assert.ok(html.includes('Event Provenance'));
  assert.ok(html.includes('Local SQLite'));
});

test('7. Risk Events empty state renders clear message and Open Live Analysis button', () => {
  const html = renderToStaticMarkup(
    createElement(RiskEventsPage, {
      events: [],
      loading: false,
      storeOnline: true,
      aiConfigured: false,
      sessionEventIds: new Set<number>(),
      onEventUpdated: () => {},
      onEventDeleted: () => {},
      onOpenLiveAnalysis: () => {},
      onLaunchScenario: () => {},
    })
  );

  assert.ok(html.includes('EVENT STORE ONLINE'));
  assert.ok(html.includes('No safety events recorded.'));
  assert.ok(html.includes('Run a Live Analysis scenario to generate an event.'));
  assert.ok(html.includes('Open Live Analysis'));
});

test('8. Gemini unavailability triggers structured error and clean deterministic fallback', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = '';
  const sample = makeMockEvent();

  try {
    await assert.rejects(
      () => explainRiskEventWithGemini(sample),
      (err: unknown) => err instanceof GeminiServiceError && err.statusCode === 503
    );

    const deterministicSingle = buildDeterministicExplanation(sample);
    assert.ok(deterministicSingle.includes('PED-17'));
    assert.ok(deterministicSingle.includes('1.8 s TTC'));

    const deterministicMulti = buildDeterministicEventsSummary([sample]);
    assert.ok(deterministicMulti.includes('deterministic fallback summary'));
    assert.ok(deterministicMulti.includes('EVT-2027-0901'));
  } finally {
    if (prevKey !== undefined) {
      process.env.GEMINI_API_KEY = prevKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
  }
});

test('9. Risk evidence breakdown maintains exact numeric integrity', () => {
  const sample = makeMockEvent();
  const evidence = buildEventEvidence(sample);
  assert.equal(evidence.breakdownIntegrityValid, true);
  assert.equal(evidence.factorSum, sample.riskScore);
  assert.equal(evidence.trajectoryConflictText, 'Detected');
  assert.equal(evidence.relativeProximity, 'High');
  assert.equal(evidence.relativeMovement, 'Closing');
  assert.equal(evidence.ttcText, '1.8 s');
});
