import type { RiskEvent, RiskLevel, RoadUserCategory } from '../types/aura.ts';

export type TimePeriodBucket = 'Morning' | 'Afternoon' | 'Evening' | 'Night';

export interface InsightsSummary {
  total: number;
  critical: number;
  high: number;
  moderate: number;
  low: number;
  demoCount: number;
  uploadedCount: number;
  isLowData: boolean;
  mostFrequentInteraction: {
    label: string;
    count: number;
  } | null;
  peakRiskPeriod: {
    period: TimePeriodBucket;
    count: number;
    highestSeverity: RiskLevel;
  } | null;
  dataOriginSummary: string;
}

export interface RiskDistributionItem {
  level: RiskLevel;
  count: number;
  percentage: number | null;
}

export interface TimelineBucketPoint {
  label: string;
  count: number;
  maxScore: number;
  highestSeverity: RiskLevel;
  demoCount: number;
  uploadedCount: number;
}

export interface InsightsTimelineResult {
  mode: 'empty' | 'chronological' | 'daily';
  isProvisional: boolean;
  points: TimelineBucketPoint[];
}

export interface InteractionIntelligenceItem {
  label: string;
  count: number;
  percentage: number | null;
  avgRiskScore: number;
  highestSeverity: RiskLevel;
  conflictCount: number;
}

export interface PeakPeriodItem {
  period: TimePeriodBucket;
  count: number;
  elevatedCount: number;
  highestSeverity: RiskLevel;
}

export interface PeakPeriodsResult {
  sufficientData: boolean;
  validTimestampCount: number;
  highestConcentrationPeriod: TimePeriodBucket | null;
  periods: PeakPeriodItem[];
}

export interface HotspotContextItem {
  context: string;
  scenarioId: string | null;
  eventCount: number;
  criticalCount: number;
  highCount: number;
  moderateCount: number;
  lowCount: number;
  highestSeverity: RiskLevel;
  avgRiskScore: number;
  dominantInteraction: string;
  originType: 'Demo Scenario' | 'Uploaded Video' | 'Mixed';
  hasCoordinates: false;
}

export interface PatternRecommendation {
  id: string;
  observedSignal: string;
  recommendedAction: string;
  provenance: string;
  relatedEventCount: number;
}

export interface InsightsBriefNarrative {
  whatObserved: string;
  whatItMayIndicate: string;
  recommendedNextStep: string;
  sourceMode: 'deterministic' | 'gemini';
}

const SEVERITY_RANK: Record<RiskLevel, number> = {
  LOW: 1,
  MODERATE: 2,
  HIGH: 3,
  CRITICAL: 4,
};

const USER_PRIORITY: Record<RoadUserCategory, number> = {
  Pedestrian: 1,
  'Two-wheeler': 2,
  Bicycle: 3,
  'Auto-rickshaw': 4,
  Car: 5,
  Bus: 6,
};

function higherSeverity(a: RiskLevel, b: RiskLevel): RiskLevel {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

function canonicalPairLabel(a?: RoadUserCategory, b?: RoadUserCategory): string {
  const first = a ?? 'Pedestrian';
  const second = b ?? 'Two-wheeler';
  const [u1, u2] =
    (USER_PRIORITY[first] ?? 99) <= (USER_PRIORITY[second] ?? 99)
      ? [first, second]
      : [second, first];
  return `${u1} × ${u2}`;
}

function getPeriodFromHour(hour: number): TimePeriodBucket {
  if (hour >= 6 && hour < 12) return 'Morning';
  if (hour >= 12 && hour < 17) return 'Afternoon';
  if (hour >= 17 && hour < 21) return 'Evening';
  return 'Night';
}

export function computeRiskDistribution(events: readonly RiskEvent[]): RiskDistributionItem[] {
  const total = events.length;
  const counts: Record<RiskLevel, number> = {
    CRITICAL: 0,
    HIGH: 0,
    MODERATE: 0,
    LOW: 0,
  };

  for (const ev of events) {
    if (ev.riskLevel in counts) {
      counts[ev.riskLevel] += 1;
    }
  }

  return (['CRITICAL', 'HIGH', 'MODERATE', 'LOW'] as RiskLevel[]).map((level) => ({
    level,
    count: counts[level],
    percentage: total >= 3 ? Math.round((counts[level] / total) * 100) : null,
  }));
}

export function computeInteractionIntelligence(
  events: readonly RiskEvent[]
): InteractionIntelligenceItem[] {
  const total = events.length;
  const map = new Map<
    string,
    {
      label: string;
      count: number;
      totalScore: number;
      highestSeverity: RiskLevel;
      conflictCount: number;
    }
  >();

  for (const ev of events) {
    const label = canonicalPairLabel(ev.primaryUserType, ev.secondaryUserType);
    const existing = map.get(label) ?? {
      label,
      count: 0,
      totalScore: 0,
      highestSeverity: ev.riskLevel,
      conflictCount: 0,
    };
    existing.count += 1;
    existing.totalScore += Number.isFinite(ev.riskScore) ? ev.riskScore : 0;
    existing.highestSeverity = higherSeverity(existing.highestSeverity, ev.riskLevel);
    if (ev.trajectoryConflict) existing.conflictCount += 1;
    map.set(label, existing);
  }

  return Array.from(map.values())
    .map((entry) => ({
      label: entry.label,
      count: entry.count,
      percentage: total >= 3 ? Math.round((entry.count / total) * 100) : null,
      avgRiskScore: Math.round(entry.totalScore / Math.max(1, entry.count)),
      highestSeverity: entry.highestSeverity,
      conflictCount: entry.conflictCount,
    }))
    .sort((a, b) => b.count - a.count || b.avgRiskScore - a.avgRiskScore);
}

export function computePeakPeriods(
  events: readonly RiskEvent[],
  useUtc = false
): PeakPeriodsResult {
  const order: TimePeriodBucket[] = ['Morning', 'Afternoon', 'Evening', 'Night'];
  const buckets = new Map<
    TimePeriodBucket,
    { count: number; elevatedCount: number; highestSeverity: RiskLevel }
  >();

  let validTimestampCount = 0;

  for (const ev of events) {
    const ms = Date.parse(ev.timestampIso);
    if (!Number.isFinite(ms)) continue;
    validTimestampCount += 1;
    const d = new Date(ms);
    const hour = useUtc ? d.getUTCHours() : d.getHours();
    const period = getPeriodFromHour(hour);
    const cur = buckets.get(period) ?? {
      count: 0,
      elevatedCount: 0,
      highestSeverity: 'LOW' as RiskLevel,
    };
    cur.count += 1;
    if (ev.riskLevel === 'CRITICAL' || ev.riskLevel === 'HIGH') {
      cur.elevatedCount += 1;
    }
    cur.highestSeverity = higherSeverity(cur.highestSeverity, ev.riskLevel);
    buckets.set(period, cur);
  }

  const periods: PeakPeriodItem[] = order
    .filter((period) => buckets.has(period))
    .map((period) => {
      const val = buckets.get(period)!;
      return {
        period,
        count: val.count,
        elevatedCount: val.elevatedCount,
        highestSeverity: val.highestSeverity,
      };
    });

  const sufficientData = validTimestampCount >= 3 && periods.length > 0;
  let highestConcentrationPeriod: TimePeriodBucket | null = null;
  if (sufficientData) {
    const ranked = [...periods].sort(
      (a, b) =>
        b.count - a.count ||
        b.elevatedCount - a.elevatedCount ||
        SEVERITY_RANK[b.highestSeverity] - SEVERITY_RANK[a.highestSeverity]
    );
    highestConcentrationPeriod = ranked[0]?.period ?? null;
  }

  return {
    sufficientData,
    validTimestampCount,
    highestConcentrationPeriod,
    periods,
  };
}

export function computeEventsOverTime(
  events: readonly RiskEvent[],
  useUtc = false
): InsightsTimelineResult {
  if (events.length === 0) {
    return { mode: 'empty', isProvisional: true, points: [] };
  }

  const datedEvents = events
    .map((ev) => ({ ev, ms: Date.parse(ev.timestampIso) }))
    .filter((item) => Number.isFinite(item.ms))
    .sort((a, b) => a.ms - b.ms);

  if (datedEvents.length === 0) {
    return { mode: 'empty', isProvisional: true, points: [] };
  }

  const dayKeys = new Set(
    datedEvents.map(({ ms }) => {
      const d = new Date(ms);
      const y = useUtc ? d.getUTCFullYear() : d.getFullYear();
      const m = String((useUtc ? d.getUTCMonth() : d.getMonth()) + 1).padStart(2, '0');
      const day = String(useUtc ? d.getUTCDate() : d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    })
  );

  const useDaily = dayKeys.size >= 2 && datedEvents.length >= 4;
  const bucketMap = new Map<string, TimelineBucketPoint>();

  for (const { ev, ms } of datedEvents) {
    const d = new Date(ms);
    let label: string;
    if (useDaily) {
      const m = String((useUtc ? d.getUTCMonth() : d.getMonth()) + 1).padStart(2, '0');
      const day = String(useUtc ? d.getUTCDate() : d.getDate()).padStart(2, '0');
      label = `${m}-${day}`;
    } else {
      const hh = String(useUtc ? d.getUTCHours() : d.getHours()).padStart(2, '0');
      const mm = String(useUtc ? d.getUTCMinutes() : d.getMinutes()).padStart(2, '0');
      label = `${hh}:${mm}`;
    }

    const cur = bucketMap.get(label) ?? {
      label,
      count: 0,
      maxScore: 0,
      highestSeverity: 'LOW' as RiskLevel,
      demoCount: 0,
      uploadedCount: 0,
    };
    cur.count += 1;
    cur.maxScore = Math.max(cur.maxScore, Number.isFinite(ev.riskScore) ? ev.riskScore : 0);
    cur.highestSeverity = higherSeverity(cur.highestSeverity, ev.riskLevel);
    if (ev.dataOrigin === 'DEMO_SCENARIO') cur.demoCount += 1;
    else cur.uploadedCount += 1;
    bucketMap.set(label, cur);
  }

  return {
    mode: useDaily ? 'daily' : 'chronological',
    isProvisional: datedEvents.length < 8,
    points: Array.from(bucketMap.values()),
  };
}

export function computeHotspotContexts(events: readonly RiskEvent[]): HotspotContextItem[] {
  const map = new Map<
    string,
    {
      context: string;
      scenarioId: string | null;
      events: RiskEvent[];
    }
  >();

  for (const ev of events) {
    const rawContext = (ev.locationLabel || ev.scenarioName || '').trim();
    const context = rawContext.length > 0 ? rawContext : 'Unspecified road context';
    const existing = map.get(context) ?? {
      context,
      scenarioId: ev.dataOrigin === 'DEMO_SCENARIO' ? ev.scenarioId : null,
      events: [],
    };
    existing.events.push(ev);
    if (!existing.scenarioId && ev.dataOrigin === 'DEMO_SCENARIO') {
      existing.scenarioId = ev.scenarioId;
    }
    map.set(context, existing);
  }

  return Array.from(map.values())
    .map(({ context, scenarioId, events: group }) => {
      let criticalCount = 0;
      let highCount = 0;
      let moderateCount = 0;
      let lowCount = 0;
      let highestSeverity: RiskLevel = 'LOW';
      let totalScore = 0;
      let demoCount = 0;
      let uploadedCount = 0;
      const pairCounts = new Map<string, number>();

      for (const ev of group) {
        if (ev.riskLevel === 'CRITICAL') criticalCount += 1;
        else if (ev.riskLevel === 'HIGH') highCount += 1;
        else if (ev.riskLevel === 'MODERATE') moderateCount += 1;
        else lowCount += 1;

        highestSeverity = higherSeverity(highestSeverity, ev.riskLevel);
        totalScore += Number.isFinite(ev.riskScore) ? ev.riskScore : 0;
        if (ev.dataOrigin === 'DEMO_SCENARIO') demoCount += 1;
        else uploadedCount += 1;

        const pair = canonicalPairLabel(ev.primaryUserType, ev.secondaryUserType);
        pairCounts.set(pair, (pairCounts.get(pair) ?? 0) + 1);
      }

      const dominantInteraction =
        Array.from(pairCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ??
        'Mixed road users';

      const originType: HotspotContextItem['originType'] =
        demoCount > 0 && uploadedCount > 0
          ? 'Mixed'
          : uploadedCount > 0
            ? 'Uploaded Video'
            : 'Demo Scenario';

      return {
        context,
        scenarioId,
        eventCount: group.length,
        criticalCount,
        highCount,
        moderateCount,
        lowCount,
        highestSeverity,
        avgRiskScore: Math.round(totalScore / Math.max(1, group.length)),
        dominantInteraction,
        originType,
        hasCoordinates: false as const,
      };
    })
    .sort(
      (a, b) =>
        b.criticalCount * 4 +
          b.highCount * 2 +
          b.eventCount -
          (a.criticalCount * 4 + a.highCount * 2 + a.eventCount) ||
        b.avgRiskScore - a.avgRiskScore
    );
}

export function computeInsightsSummary(
  events: readonly RiskEvent[],
  useUtc = false
): InsightsSummary {
  const dist = computeRiskDistribution(events);
  const interactions = computeInteractionIntelligence(events);
  const peakPeriods = computePeakPeriods(events, useUtc);

  let demoCount = 0;
  let uploadedCount = 0;
  for (const ev of events) {
    if (ev.dataOrigin === 'UPLOADED_VIDEO') uploadedCount += 1;
    else demoCount += 1;
  }

  const peakMatch = peakPeriods.highestConcentrationPeriod
    ? peakPeriods.periods.find(
        (p) => p.period === peakPeriods.highestConcentrationPeriod
      ) ?? null
    : null;

  let dataOriginSummary = 'No recorded events';
  if (demoCount > 0 && uploadedCount > 0) {
    dataOriginSummary = `${demoCount} Demo Scenario · ${uploadedCount} Uploaded Video`;
  } else if (demoCount > 0) {
    dataOriginSummary = `${demoCount} Demo Scenario record(s)`;
  } else if (uploadedCount > 0) {
    dataOriginSummary = `${uploadedCount} Uploaded Video record(s)`;
  }

  return {
    total: events.length,
    critical: dist.find((d) => d.level === 'CRITICAL')?.count ?? 0,
    high: dist.find((d) => d.level === 'HIGH')?.count ?? 0,
    moderate: dist.find((d) => d.level === 'MODERATE')?.count ?? 0,
    low: dist.find((d) => d.level === 'LOW')?.count ?? 0,
    demoCount,
    uploadedCount,
    isLowData: events.length > 0 && events.length < 6,
    mostFrequentInteraction: interactions[0]
      ? { label: interactions[0].label, count: interactions[0].count }
      : null,
    peakRiskPeriod: peakMatch
      ? {
          period: peakMatch.period,
          count: peakMatch.count,
          highestSeverity: peakMatch.highestSeverity,
        }
      : null,
    dataOriginSummary,
  };
}

export function generatePatternRecommendations(
  events: readonly RiskEvent[],
  useUtc = false
): PatternRecommendation[] {
  if (events.length === 0) return [];

  const recommendations: PatternRecommendation[] = [];
  const ped2wElevated = events.filter(
    (e) =>
      (e.primaryUserType === 'Pedestrian' || e.secondaryUserType === 'Pedestrian') &&
      (e.primaryUserType === 'Two-wheeler' || e.secondaryUserType === 'Two-wheeler') &&
      e.riskLevel !== 'LOW'
  );

  if (ped2wElevated.length > 0) {
    recommendations.push({
      id: 'ped-2w-crossing',
      observedSignal: `${ped2wElevated.length} elevated Pedestrian × Two-wheeler interaction(s)`,
      recommendedAction:
        'Observed pattern suggests reviewing pedestrian crossing visibility, curb-line sightlines, and advance warning markings at conflict approaches.',
      provenance: 'Derived from recorded SQLite events',
      relatedEventCount: ped2wElevated.length,
    });
  }

  const lowTtcEvents = events.filter(
    (e) =>
      (e.ttcSeconds !== null && e.ttcSeconds <= 2.2) ||
      (e.breakdown?.closingSpeed ?? 0) >= 14
  );
  if (lowTtcEvents.length > 0) {
    recommendations.push({
      id: 'approach-speed',
      observedSignal: `${lowTtcEvents.length} event(s) with narrow TTC buffer or elevated closing speed`,
      recommendedAction:
        'AURA recommends investigating upstream speed-calming measures (such as raised crosswalks or rumble strips) prior to shared pedestrian conflict zones.',
      provenance: 'Derived from TTC & closing-speed telemetry',
      relatedEventCount: lowTtcEvents.length,
    });
  }

  const pedVehicleElevated = events.filter(
    (e) =>
      (e.primaryUserType === 'Pedestrian' || e.secondaryUserType === 'Pedestrian') &&
      (['Car', 'Bus', 'Auto-rickshaw'].includes(e.primaryUserType) ||
        ['Car', 'Bus', 'Auto-rickshaw'].includes(e.secondaryUserType)) &&
      e.riskLevel !== 'LOW'
  );
  if (pedVehicleElevated.length > 0) {
    recommendations.push({
      id: 'ped-vehicle-turns',
      observedSignal: `${pedVehicleElevated.length} elevated Pedestrian × Vehicle conflict(s)`,
      recommendedAction:
        'Observed pattern suggests reviewing turning-radius channelization and pedestrian signal lead intervals to protect crossing pedestrians.',
      provenance: 'Derived from recorded SQLite events',
      relatedEventCount: pedVehicleElevated.length,
    });
  }

  const peakPeriods = computePeakPeriods(events, useUtc);
  if (peakPeriods.sufficientData && peakPeriods.highestConcentrationPeriod) {
    const peak = peakPeriods.periods.find(
      (p) => p.period === peakPeriods.highestConcentrationPeriod
    );
    if (peak && peak.elevatedCount > 0) {
      recommendations.push({
        id: 'period-monitoring',
        observedSignal: `${peak.count} recorded event(s) concentrated during ${peak.period} window`,
        recommendedAction: `AURA recommends prioritizing targeted site observation and visibility checks during the ${peak.period.toLowerCase()} period represented in recorded sessions.`,
        provenance: 'Observed session timestamp concentration',
        relatedEventCount: peak.count,
      });
    }
  }

  if (recommendations.length === 0) {
    recommendations.push({
      id: 'nominal-baseline',
      observedSignal: `${events.length} recorded event(s) remained within LOW-risk separation margins`,
      recommendedAction:
        'Observed pattern suggests maintaining existing crossing geometry and continuing periodic PoC monitoring.',
      provenance: 'Derived from recorded SQLite events',
      relatedEventCount: events.length,
    });
  }

  return recommendations.slice(0, 4);
}

export function buildDeterministicInsightsBrief(
  summary: InsightsSummary,
  hotspots: readonly HotspotContextItem[],
  recommendations: readonly PatternRecommendation[]
): InsightsBriefNarrative {
  if (summary.total === 0) {
    return {
      whatObserved: 'No safety events are currently recorded in the SQLite event store.',
      whatItMayIndicate: 'Insights require at least one analyzed road-user interaction.',
      recommendedNextStep: 'Open Live Analysis to run a demo scenario or inspect a road clip.',
      sourceMode: 'deterministic',
    };
  }

  const highestSeverity: RiskLevel =
    summary.critical > 0
      ? 'CRITICAL'
      : summary.high > 0
        ? 'HIGH'
        : summary.moderate > 0
          ? 'MODERATE'
          : 'LOW';

  const interactionText = summary.mostFrequentInteraction
    ? `${summary.mostFrequentInteraction.label} (${summary.mostFrequentInteraction.count} of ${summary.total} event(s))`
    : `${summary.total} recorded event(s)`;

  const topContext = hotspots[0]?.context ?? 'the recorded analysis context';

  const whatObserved = `Across ${summary.total} recorded SQLite event(s), the most frequent interaction was ${interactionText}, with the highest observed severity being ${highestSeverity}.`;

  const whatItMayIndicate =
    highestSeverity === 'CRITICAL' || highestSeverity === 'HIGH'
      ? `This pattern warrants reviewing vulnerable road-user interaction zones—particularly within ${topContext}—to understand why safety margins narrowed.`
      : `Recorded interactions in ${topContext} remained moderate or nominal, suggesting existing clearance margins should continue to be monitored as more footage is evaluated.`;

  const recommendedNextStep =
    recommendations[0]?.recommendedAction ??
    'Review the underlying Event Evidence and Timeline records in Risk Events to verify sightlines and crossing conditions.';

  return {
    whatObserved,
    whatItMayIndicate,
    recommendedNextStep,
    sourceMode: 'deterministic',
  };
}
