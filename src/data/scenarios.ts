import scenarioSafe from './scenario_safe.json' with { type: 'json' };
import scenarioModerate from './scenario_moderate.json' with { type: 'json' };
import scenarioCritical from './scenario_critical.json' with { type: 'json' };
import scenarioMixed from './scenario_mixed.json' with { type: 'json' };
import type { ScenarioConfig } from '../types/aura.ts';

export const DEMO_SCENARIOS: ScenarioConfig[] = [
  scenarioCritical as ScenarioConfig,
  scenarioModerate as ScenarioConfig,
  scenarioSafe as ScenarioConfig,
  scenarioMixed as ScenarioConfig,
];

export function getScenarioById(id: string): ScenarioConfig {
  return DEMO_SCENARIOS.find((s) => s.id === id) ?? DEMO_SCENARIOS[0];
}
