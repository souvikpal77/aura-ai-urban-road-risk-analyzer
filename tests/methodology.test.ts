import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AURA_PIPELINE_STAGES,
  buildImplementedRiskFactors,
  buildRiskBands,
  DEPLOYMENT_EVOLUTION_STAGES,
  INSIGHTS_AGGREGATION_CHAIN,
  POC_LIMITATIONS,
} from '../src/data/methodologySpec.ts';
import {
  classifyRiskScore,
  DEFAULT_RISK_ENGINE_CONFIG,
  scoreObservedInteraction,
} from '../src/engine/riskEngine.ts';
import { InsightsPage } from '../src/components/InsightsPage.tsx';
import { MethodologyPage } from '../src/components/MethodologyPage.tsx';
import type { RiskEngineConfig } from '../src/types/aura.ts';

test('1. Methodology risk bands synchronize cleanly with Risk Engine classifyRiskScore boundaries', () => {
  const defaultBands = buildRiskBands(DEFAULT_RISK_ENGINE_CONFIG);
  assert.deepEqual(
    defaultBands.map((b) => ({ level: b.level, range: b.rangeLabel })),
    [
      { level: 'LOW', range: '0–24' },
      { level: 'MODERATE', range: '25–49' },
      { level: 'HIGH', range: '50–74' },
      { level: 'CRITICAL', range: '75–100' },
    ]
  );

  for (const band of defaultBands) {
    assert.equal(classifyRiskScore(band.min, DEFAULT_RISK_ENGINE_CONFIG), band.level);
    assert.equal(classifyRiskScore(band.max, DEFAULT_RISK_ENGINE_CONFIG), band.level);
  }

  const customConfig: RiskEngineConfig = {
    ...DEFAULT_RISK_ENGINE_CONFIG,
    thresholds: {
      moderateMin: 20,
      highMin: 45,
      criticalMin: 70,
    },
  };
  const customBands = buildRiskBands(customConfig);
  assert.deepEqual(
    customBands.map((b) => b.rangeLabel),
    ['0–19', '20–44', '45–69', '70–100']
  );
  for (const band of customBands) {
    assert.equal(classifyRiskScore(band.min, customConfig), band.level);
    assert.equal(classifyRiskScore(band.max, customConfig), band.level);
  }
});

test('2. Methodology contributing factors strictly match implemented RiskFactorBreakdown keys', () => {
  const factors = buildImplementedRiskFactors(DEFAULT_RISK_ENGINE_CONFIG);
  const sampleAssessment = scoreObservedInteraction(
    'Pedestrian',
    'Two-wheeler',
    2.4,
    6.5,
    true,
    0.9,
    DEFAULT_RISK_ENGINE_CONFIG
  );

  const breakdownKeys = Object.keys(sampleAssessment.breakdown).filter((k) => k !== 'total');
  assert.deepEqual(
    factors.map((f) => f.key),
    breakdownKeys
  );
  assert.equal(
    factors.reduce((sum, f) => sum + f.maxWeight, 0),
    100
  );
});

test('3. Pipeline stages, Insights chain, and Deployment Evolution honor PoC boundaries', () => {
  assert.deepEqual(
    AURA_PIPELINE_STAGES.map((s) => s.name),
    [
      'VIDEO',
      'DETECTION',
      'TRACKING',
      'TRAJECTORY ANALYSIS',
      'RISK ENGINE',
      'SAFETY EVENT',
      'INTERVENTION INSIGHT',
    ]
  );

  assert.deepEqual(INSIGHTS_AGGREGATION_CHAIN, [
    'Safety Events',
    'Aggregation',
    'Risk Distribution',
    'Interaction Patterns',
    'Observed Risk Periods',
    'Emerging Contexts',
    'Intervention Recommendations',
  ]);

  assert.ok(POC_LIMITATIONS.some((item) => item.includes('GPS latitude and longitude')));
  assert.ok(POC_LIMITATIONS.some((item) => item.includes('traffic-volume denominator')));
  assert.ok(POC_LIMITATIONS.some((item) => item.includes('multi-camera')));

  assert.equal(DEPLOYMENT_EVOLUTION_STAGES[0].status, 'Implemented');
  assert.equal(DEPLOYMENT_EVOLUTION_STAGES[1].status, 'Planned extension');
  assert.equal(DEPLOYMENT_EVOLUTION_STAGES[2].status, 'Planned extension');
});

test('4. Methodology page and Insights provenance render required Responsible AI and attribution details', () => {
  const methodologyHtml = renderToStaticMarkup(
    createElement(MethodologyPage, {
      riskConfig: DEFAULT_RISK_ENGINE_CONFIG,
      onNavigate: () => {},
    })
  );

  assert.ok(methodologyHtml.includes('How AURA Detects Road Risk'));
  assert.ok(methodologyHtml.includes('PED-17'));
  assert.ok(methodologyHtml.includes('2W-24'));
  assert.ok(methodologyHtml.includes('Tracking enables trajectory reasoning across time.'));
  assert.ok(
    methodologyHtml.includes(
      'These thresholds are AURA PoC configuration values and are not official road-safety standards.'
    )
  );
  assert.ok(
    methodologyHtml.includes('AURA does not manufacture analytics to fill sparse datasets.')
  );
  assert.ok(
    methodologyHtml.includes(
      'Gemini does not determine the underlying risk score. It translates already-computed AURA analytics into concise natural-language insights.'
    )
  );
  assert.ok(methodologyHtml.includes('Responsible AI'));
  assert.ok(methodologyHtml.includes('Current PoC Limitations'));
  assert.ok(methodologyHtml.includes('From PoC to City-Scale Safety Intelligence'));

  const insightsWithSample = renderToStaticMarkup(
    createElement(InsightsPage, {
      events: [
        {
          id: 1,
          eventCode: 'EVT-2027-0001',
          timestampIso: '2027-03-15T18:15:00Z',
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
          reason: 'Converging paths.',
          breakdown: {
            trajectoryConflict: 32,
            closingSpeed: 21,
            proximity: 17,
            ttcSignal: 4,
            vulnerableUserWeight: 8,
            total: 82,
          },
          timeline: [],
          recommendedInterventions: ['Review crossing markings.'],
          aiExplanation: null,
          createdAt: '2027-03-15T18:15:00Z',
        },
      ],
      aiConfigured: false,
      onOpenLiveAnalysis: () => {},
      onLaunchScenario: () => {},
    })
  );

  assert.ok(insightsWithSample.includes('SOURCE: SQLite RECORDED EVENTS'));
  assert.ok(insightsWithSample.includes('ANALYSIS: DETERMINISTIC AURA AGGREGATION'));
  assert.ok(insightsWithSample.includes('AI: OPTIONAL GEMINI INTERPRETATION'));
});
