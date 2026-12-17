import type { RiskEvent, RiskLevel, RoadUserCategory } from '../types/aura.ts';

export type SeverityFilter = 'ALL' | RiskLevel;
export type InteractionFilter =
  | 'ALL'
  | 'PED_2W'
  | '2W_VEHICLE'
  | 'PED_VEHICLE'
  | 'OTHER';
export type TimeFilter = 'ALL' | 'RECENT' | 'TODAY' | 'SESSION';

export interface EventFilterCriteria {
  severity: SeverityFilter;
  interaction: InteractionFilter;
  time: TimeFilter;
  search: string;
  sessionEventIds?: ReadonlySet<number>;
  nowMs?: number;
}

export interface EventSummaryCounts {
  critical: number;
  high: number;
  moderate: number;
  low: number;
  total: number;
}

function isVehicleCategory(cat: RoadUserCategory): boolean {
  return cat === 'Car' || cat === 'Bus' || cat === 'Auto-rickshaw';
}

function isTwoWheelerCategory(cat: RoadUserCategory): boolean {
  return cat === 'Two-wheeler' || cat === 'Bicycle';
}

export function classifyInteractionGroup(
  primary: RoadUserCategory,
  secondary: RoadUserCategory
): Exclude<InteractionFilter, 'ALL'> {
  const hasPed = primary === 'Pedestrian' || secondary === 'Pedestrian';
  const has2W = isTwoWheelerCategory(primary) || isTwoWheelerCategory(secondary);
  const hasVeh = isVehicleCategory(primary) || isVehicleCategory(secondary);

  if (hasPed && has2W) return 'PED_2W';
  if (has2W && hasVeh) return '2W_VEHICLE';
  if (hasPed && hasVeh) return 'PED_VEHICLE';
  return 'OTHER';
}

export function formatInteractionLabel(
  primary: RoadUserCategory,
  secondary: RoadUserCategory
): string {
  return `${primary} × ${secondary}`;
}

export function computeEventSummary(events: readonly RiskEvent[]): EventSummaryCounts {
  let critical = 0;
  let high = 0;
  let moderate = 0;
  let low = 0;

  for (const ev of events) {
    if (ev.riskLevel === 'CRITICAL') critical += 1;
    else if (ev.riskLevel === 'HIGH') high += 1;
    else if (ev.riskLevel === 'MODERATE') moderate += 1;
    else low += 1;
  }

  return {
    critical,
    high,
    moderate,
    low,
    total: events.length,
  };
}

export function filterRiskEvents(
  events: readonly RiskEvent[],
  criteria: EventFilterCriteria
): RiskEvent[] {
  const nowMs = criteria.nowMs ?? Date.now();
  const q = criteria.search.trim().toLowerCase();

  return events.filter((ev) => {
    if (criteria.severity !== 'ALL' && ev.riskLevel !== criteria.severity) {
      return false;
    }

    if (criteria.interaction !== 'ALL') {
      const group = classifyInteractionGroup(ev.primaryUserType, ev.secondaryUserType);
      if (group !== criteria.interaction) return false;
    }

    if (criteria.time !== 'ALL') {
      const ts = Date.parse(ev.timestampIso);
      if (criteria.time === 'RECENT') {
        if (!Number.isFinite(ts) || nowMs - ts > 2 * 60 * 60 * 1000) {
          return false;
        }
      } else if (criteria.time === 'TODAY') {
        if (!Number.isFinite(ts)) return false;
        const dEv = new Date(ts);
        const dNow = new Date(nowMs);
        if (
          dEv.getFullYear() !== dNow.getFullYear() ||
          dEv.getMonth() !== dNow.getMonth() ||
          dEv.getDate() !== dNow.getDate()
        ) {
          return false;
        }
      } else if (criteria.time === 'SESSION') {
        if (!criteria.sessionEventIds || !criteria.sessionEventIds.has(ev.id)) {
          return false;
        }
      }
    }

    if (q.length > 0) {
      const haystack = [
        ev.eventCode,
        ev.locationLabel,
        ev.scenarioName,
        ev.primaryTrackId,
        ev.secondaryTrackId,
        ev.primaryUserType,
        ev.secondaryUserType,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export function deriveRelativeMovementFromEvent(
  event: RiskEvent
): 'Closing' | 'Steady' | 'Diverging' {
  if (event.trajectoryConflict || event.breakdown.closingSpeed >= 6) {
    return 'Closing';
  }
  return 'Steady';
}

export function buildDeterministicExplanation(event: RiskEvent): string {
  const pair = `${event.primaryUserType.toLowerCase()} (${event.primaryTrackId}) and ${event.secondaryUserType.toLowerCase()} (${event.secondaryTrackId})`;
  if (event.riskLevel === 'CRITICAL') {
    const ttcPhrase =
      event.ttcSeconds !== null
        ? ` with an estimated ${event.ttcSeconds.toFixed(1)} s TTC signal`
        : '';
    return `${pair} trajectories converged at ${event.locationLabel} while spatial separation dropped into ${event.proximityLabel.toLowerCase()} proximity${ttcPhrase}.`;
  }
  if (event.riskLevel === 'HIGH') {
    return `${pair} paths approached a shared conflict corridor at ${event.locationLabel} with elevated closing speed (+${event.breakdown.closingSpeed}) and narrowed safety margin.`;
  }
  if (event.riskLevel === 'MODERATE') {
    return `${pair} entered a shared corridor at ${event.locationLabel} with moderate spatial proximity; separation was maintained without critical trajectory overlap.`;
  }
  return `${pair} maintained stable lateral clearance across ${event.locationLabel} within nominal LOW-risk thresholds.`;
}

export interface EventEvidenceSummary {
  trajectoryConflictText: string;
  relativeProximity: 'Low' | 'Moderate' | 'High';
  relativeMovement: 'Closing' | 'Steady' | 'Diverging';
  ttcText: string;
  riskScore: number;
  factorSum: number;
  breakdownIntegrityValid: boolean;
}

export function buildEventEvidence(event: RiskEvent): EventEvidenceSummary {
  const bd = event.breakdown;
  const rawSum =
    bd.trajectoryConflict +
    bd.closingSpeed +
    bd.proximity +
    bd.ttcSignal +
    bd.vulnerableUserWeight;
  return {
    trajectoryConflictText: event.trajectoryConflict ? 'Detected' : 'Not detected',
    relativeProximity: event.proximityLabel,
    relativeMovement: deriveRelativeMovementFromEvent(event),
    ttcText: event.ttcSeconds !== null ? `${event.ttcSeconds.toFixed(1)} s` : '—',
    riskScore: event.riskScore,
    factorSum: rawSum,
    breakdownIntegrityValid: Math.min(100, rawSum) === event.riskScore && bd.total === event.riskScore,
  };
}

export function buildDeterministicEventsSummary(events: readonly RiskEvent[]): string {
  if (events.length === 0) {
    return 'No recorded safety events match the active filter.';
  }
  const summary = computeEventSummary(events);
  const ped2wCount = events.filter(
    (e) => classifyInteractionGroup(e.primaryUserType, e.secondaryUserType) === 'PED_2W'
  ).length;
  const highest = [...events].sort((a, b) => b.riskScore - a.riskScore)[0];
  return [
    `Analyzed ${summary.total} recorded event(s): ${summary.critical} CRITICAL, ${summary.high} HIGH, ${summary.moderate} MODERATE, ${summary.low} LOW (deterministic fallback summary).`,
    `Dominant pattern: ${ped2wCount} event(s) involve Pedestrian × Two-wheeler interactions; peak recorded interaction is ${highest.eventCode} (${highest.riskScore}/100) at ${highest.locationLabel}.`,
    `Priority non-enforcement focus: evaluate crosswalk visibility, curb sightlines, and speed-calming geometry where recurring elevated interactions appear.`,
  ].join('\n');
}
