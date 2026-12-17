import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { DEFAULT_RISK_ENGINE_CONFIG } from '../src/engine/riskEngine.ts';
import type {
  DataOrigin,
  EventStatus,
  RiskEngineConfig,
  RiskEvent,
  RiskFactorBreakdown,
  RiskLevel,
  RiskTimelineEntry,
  RoadUserCategory,
} from '../src/types/aura.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'aura.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS risk_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_code TEXT NOT NULL UNIQUE,
    timestamp_iso TEXT NOT NULL,
    scenario_id TEXT NOT NULL,
    scenario_name TEXT NOT NULL,
    data_origin TEXT NOT NULL CHECK (data_origin IN ('DEMO_SCENARIO', 'UPLOADED_VIDEO')),
    location_label TEXT NOT NULL,
    primary_user_type TEXT NOT NULL,
    secondary_user_type TEXT NOT NULL,
    primary_track_id TEXT NOT NULL,
    secondary_track_id TEXT NOT NULL,
    risk_level TEXT NOT NULL CHECK (risk_level IN ('LOW', 'MODERATE', 'HIGH', 'CRITICAL')),
    risk_score INTEGER NOT NULL CHECK (risk_score >= 0 AND risk_score <= 100),
    ttc_seconds REAL,
    proximity_label TEXT NOT NULL,
    trajectory_conflict INTEGER NOT NULL,
    confidence_label TEXT NOT NULL,
    reason TEXT NOT NULL,
    factor_breakdown_json TEXT NOT NULL,
    timeline_json TEXT NOT NULL,
    recommended_interventions_json TEXT NOT NULL,
    ai_explanation TEXT,
    status TEXT NOT NULL DEFAULT 'Recorded' CHECK (status IN ('Recorded', 'Reviewed', 'Flagged')),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS risk_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    config_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_risk_events_level ON risk_events(risk_level);
  CREATE INDEX IF NOT EXISTS idx_risk_events_created ON risk_events(created_at DESC);
`);

// Safe additive migration for pre-existing SQLite databases
const existingCols = db.prepare('PRAGMA table_info(risk_events)').all() as Array<{ name: string }>;
if (!existingCols.some((c) => c.name === 'status')) {
  db.exec(
    "ALTER TABLE risk_events ADD COLUMN status TEXT NOT NULL DEFAULT 'Recorded' CHECK (status IN ('Recorded', 'Reviewed', 'Flagged'))"
  );
}

interface RiskEventRow {
  id: number;
  event_code: string;
  timestamp_iso: string;
  scenario_id: string;
  scenario_name: string;
  data_origin: DataOrigin;
  location_label: string;
  primary_user_type: RoadUserCategory;
  secondary_user_type: RoadUserCategory;
  primary_track_id: string;
  secondary_track_id: string;
  risk_level: RiskLevel;
  risk_score: number;
  ttc_seconds: number | null;
  proximity_label: 'Low' | 'Moderate' | 'High';
  trajectory_conflict: number;
  confidence_label: 'Low' | 'Moderate' | 'High';
  reason: string;
  factor_breakdown_json: string;
  timeline_json: string;
  recommended_interventions_json: string;
  ai_explanation: string | null;
  status?: EventStatus;
  created_at: string;
}

function mapRowToEvent(row: RiskEventRow): RiskEvent {
  return {
    id: row.id,
    eventCode: row.event_code,
    timestampIso: row.timestamp_iso,
    scenarioId: row.scenario_id,
    scenarioName: row.scenario_name,
    dataOrigin: row.data_origin,
    locationLabel: row.location_label,
    primaryUserType: row.primary_user_type,
    secondaryUserType: row.secondary_user_type,
    primaryTrackId: row.primary_track_id,
    secondaryTrackId: row.secondary_track_id,
    riskLevel: row.risk_level,
    riskScore: row.risk_score,
    ttcSeconds: row.ttc_seconds,
    proximityLabel: row.proximity_label,
    trajectoryConflict: row.trajectory_conflict === 1,
    confidenceLabel: row.confidence_label,
    status: row.status ?? 'Recorded',
    reason: row.reason,
    breakdown: JSON.parse(row.factor_breakdown_json) as RiskFactorBreakdown,
    timeline: JSON.parse(row.timeline_json) as RiskTimelineEntry[],
    recommendedInterventions: JSON.parse(row.recommended_interventions_json) as string[],
    aiExplanation: row.ai_explanation ?? null,
    createdAt: row.created_at,
  };
}

function seedInitialPoCEventsIfEmpty(): void {
  const countRow = db.prepare('SELECT COUNT(*) as count FROM risk_events').get() as {
    count: number;
  };
  if (countRow.count > 0) return;

  const seedEvents: Array<{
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
    reason: string;
    breakdown: RiskFactorBreakdown;
    timeline: RiskTimelineEntry[];
    recommendedInterventions: string[];
  }> = [
    {
      eventCode: 'EVT-2027-0104',
      timestampIso: '2026-12-17T08:42:11Z',
      scenarioId: 'scenario_critical',
      scenarioName: 'Pedestrian–Two-wheeler Conflict',
      dataOrigin: 'DEMO_SCENARIO',
      locationLabel: 'Junction A · Northbound Crosswalk',
      primaryUserType: 'Pedestrian',
      secondaryUserType: 'Two-wheeler',
      primaryTrackId: 'PED-17',
      secondaryTrackId: '2W-24',
      riskLevel: 'CRITICAL',
      riskScore: 84,
      ttcSeconds: 1.6,
      proximityLabel: 'High',
      trajectoryConflict: true,
      confidenceLabel: 'High',
      reason:
        'Two road users approached a shared crosswalk trajectory with rapidly decreasing spatial separation and an estimated 1.6s TTC buffer.',
      breakdown: {
        trajectoryConflict: 31,
        closingSpeed: 19,
        proximity: 15,
        ttcSignal: 11,
        vulnerableUserWeight: 8,
        total: 84,
      },
      timeline: [
        { timeLabel: '08:42:08', offsetSeconds: 1.0, message: 'Pedestrian PED-17 entered crosswalk zone', level: 'LOW' },
        { timeLabel: '08:42:09', offsetSeconds: 2.0, message: 'Two-wheeler 2W-24 entered northbound approach', level: 'MODERATE' },
        { timeLabel: '08:42:10', offsetSeconds: 2.8, message: 'Trajectory conflict detected on crosswalk path', level: 'HIGH' },
        { timeLabel: '08:42:11', offsetSeconds: 3.4, message: 'Risk escalated to CRITICAL (TTC 1.6 s)', level: 'CRITICAL' },
        { timeLabel: '08:42:12', offsetSeconds: 4.9, message: 'Two-wheeler swerved; interaction separated', level: 'LOW' },
      ],
      recommendedInterventions: [
        'Improve pedestrian crossing visibility with high-contrast markings and advance warning signage.',
        'Evaluate speed-calming measures (raised crosswalk or rumble strips) prior to the conflict zone.',
        'Review curb-line sightlines and consider dedicated pedestrian lead intervals.',
      ],
    },
    {
      eventCode: 'EVT-2027-0103',
      timestampIso: '2026-12-17T08:19:04Z',
      scenarioId: 'scenario_mixed',
      scenarioName: 'High-Density Mixed Traffic',
      dataOrigin: 'DEMO_SCENARIO',
      locationLabel: 'Station Road · Transit Spine',
      primaryUserType: 'Pedestrian',
      secondaryUserType: 'Two-wheeler',
      primaryTrackId: 'PED-09',
      secondaryTrackId: '2W-31',
      riskLevel: 'HIGH',
      riskScore: 67,
      ttcSeconds: 2.3,
      proximityLabel: 'High',
      trajectoryConflict: true,
      confidenceLabel: 'High',
      reason:
        'Two-wheeler filtering alongside transit bus narrowed clearance toward a crossing pedestrian.',
      breakdown: {
        trajectoryConflict: 24,
        closingSpeed: 14,
        proximity: 13,
        ttcSignal: 8,
        vulnerableUserWeight: 8,
        total: 67,
      },
      timeline: [
        { timeLabel: '08:19:01', offsetSeconds: 1.2, message: 'Pedestrian PED-09 stepped from median', level: 'LOW' },
        { timeLabel: '08:19:02', offsetSeconds: 2.4, message: 'Two-wheeler 2W-31 accelerated past bus lane', level: 'MODERATE' },
        { timeLabel: '08:19:04', offsetSeconds: 3.9, message: 'Risk escalated to HIGH (TTC 2.3 s)', level: 'HIGH' },
        { timeLabel: '08:19:05', offsetSeconds: 5.3, message: 'Two-wheeler adjusted trajectory; margin restored', level: 'LOW' },
      ],
      recommendedInterventions: [
        'Evaluate lane-channelization markings to separate two-wheelers from bus stop boarding zones.',
        'Improve corridor illumination and advance crosswalk visibility.',
      ],
    },
    {
      eventCode: 'EVT-2027-0102',
      timestampIso: '2026-12-17T07:51:33Z',
      scenarioId: 'scenario_moderate',
      scenarioName: 'Busy Urban Intersection',
      dataOrigin: 'DEMO_SCENARIO',
      locationLabel: 'Junction C · Market Approach',
      primaryUserType: 'Pedestrian',
      secondaryUserType: 'Two-wheeler',
      primaryTrackId: 'PED-12',
      secondaryTrackId: '2W-19',
      riskLevel: 'MODERATE',
      riskScore: 42,
      ttcSeconds: 3.1,
      proximityLabel: 'Moderate',
      trajectoryConflict: false,
      confidenceLabel: 'High',
      reason:
        'Moderate lateral proximity recorded as two-wheeler passed behind crossing pedestrian at reduced speed.',
      breakdown: {
        trajectoryConflict: 9,
        closingSpeed: 10,
        proximity: 11,
        ttcSignal: 4,
        vulnerableUserWeight: 8,
        total: 42,
      },
      timeline: [
        { timeLabel: '07:51:30', offsetSeconds: 1.4, message: 'Pedestrian PED-12 tracked on curb edge', level: 'LOW' },
        { timeLabel: '07:51:33', offsetSeconds: 3.8, message: 'Moderate proximity zone entered', level: 'MODERATE' },
        { timeLabel: '07:51:35', offsetSeconds: 5.6, message: 'Clearance restored after pass', level: 'LOW' },
      ],
      recommendedInterventions: [
        'Review pedestrian crossing phase timing and refuge island protection.',
      ],
    },
    {
      eventCode: 'EVT-2027-0101',
      timestampIso: '2026-12-17T07:24:18Z',
      scenarioId: 'scenario_safe',
      scenarioName: 'Safe Crossing',
      dataOrigin: 'DEMO_SCENARIO',
      locationLabel: 'Corridor B · Signalized Crosswalk',
      primaryUserType: 'Pedestrian',
      secondaryUserType: 'Two-wheeler',
      primaryTrackId: 'PED-04',
      secondaryTrackId: '2W-11',
      riskLevel: 'LOW',
      riskScore: 18,
      ttcSeconds: null,
      proximityLabel: 'Low',
      trajectoryConflict: false,
      confidenceLabel: 'High',
      reason:
        'Two-wheeler yielded ahead of the crosswalk stop line; pedestrian maintained wide separation.',
      breakdown: {
        trajectoryConflict: 0,
        closingSpeed: 4,
        proximity: 6,
        ttcSignal: 0,
        vulnerableUserWeight: 8,
        total: 18,
      },
      timeline: [
        { timeLabel: '07:24:16', offsetSeconds: 1.0, message: 'Pedestrian PED-04 entered crosswalk', level: 'LOW' },
        { timeLabel: '07:24:18', offsetSeconds: 3.5, message: 'Two-wheeler 2W-11 decelerated ahead of stop line', level: 'LOW' },
        { timeLabel: '07:24:22', offsetSeconds: 7.0, message: 'Crossing completed with nominal clearance', level: 'LOW' },
      ],
      recommendedInterventions: [
        'Maintain existing stop-line visibility and signal phase compliance.',
      ],
    },
    {
      eventCode: 'EVT-2027-0100',
      timestampIso: '2026-12-17T06:58:42Z',
      scenarioId: 'scenario_critical',
      scenarioName: 'Pedestrian–Two-wheeler Conflict',
      dataOrigin: 'DEMO_SCENARIO',
      locationLabel: 'Junction A · Northbound Crosswalk',
      primaryUserType: 'Pedestrian',
      secondaryUserType: 'Auto-rickshaw',
      primaryTrackId: 'PED-03',
      secondaryTrackId: 'AUTO-04',
      riskLevel: 'HIGH',
      riskScore: 63,
      ttcSeconds: 2.1,
      proximityLabel: 'High',
      trajectoryConflict: true,
      confidenceLabel: 'Moderate',
      reason:
        'Turning auto-rickshaw crossed pedestrian path on inner lane before yielding.',
      breakdown: {
        trajectoryConflict: 26,
        closingSpeed: 12,
        proximity: 12,
        ttcSignal: 8,
        vulnerableUserWeight: 5,
        total: 63,
      },
      timeline: [
        { timeLabel: '06:58:40', offsetSeconds: 1.2, message: 'Pedestrian PED-03 detected in crosswalk', level: 'LOW' },
        { timeLabel: '06:58:42', offsetSeconds: 3.1, message: 'Turning path overlap detected', level: 'HIGH' },
        { timeLabel: '06:58:44', offsetSeconds: 5.0, message: 'Auto-rickshaw yielded; separation achieved', level: 'LOW' },
      ],
      recommendedInterventions: [
        'Review turning-radius channelization and pedestrian refuge visibility.',
      ],
    },
  ];

  const insertStmt = db.prepare(`
    INSERT INTO risk_events (
      event_code, timestamp_iso, scenario_id, scenario_name, data_origin,
      location_label, primary_user_type, secondary_user_type, primary_track_id,
      secondary_track_id, risk_level, risk_score, ttc_seconds, proximity_label,
      trajectory_conflict, confidence_label, reason, factor_breakdown_json,
      timeline_json, recommended_interventions_json, ai_explanation, created_at
    ) VALUES (
      @event_code, @timestamp_iso, @scenario_id, @scenario_name, @data_origin,
      @location_label, @primary_user_type, @secondary_user_type, @primary_track_id,
      @secondary_track_id, @risk_level, @risk_score, @ttc_seconds, @proximity_label,
      @trajectory_conflict, @confidence_label, @reason, @factor_breakdown_json,
      @timeline_json, @recommended_interventions_json, @ai_explanation, @created_at
    )
  `);

  const insertMany = db.transaction(() => {
    for (const ev of seedEvents) {
      insertStmt.run({
        event_code: ev.eventCode,
        timestamp_iso: ev.timestampIso,
        scenario_id: ev.scenarioId,
        scenario_name: ev.scenarioName,
        data_origin: ev.dataOrigin,
        location_label: ev.locationLabel,
        primary_user_type: ev.primaryUserType,
        secondary_user_type: ev.secondaryUserType,
        primary_track_id: ev.primaryTrackId,
        secondary_track_id: ev.secondaryTrackId,
        risk_level: ev.riskLevel,
        risk_score: ev.riskScore,
        ttc_seconds: ev.ttcSeconds,
        proximity_label: ev.proximityLabel,
        trajectory_conflict: ev.trajectoryConflict ? 1 : 0,
        confidence_label: ev.confidenceLabel,
        reason: ev.reason,
        factor_breakdown_json: JSON.stringify(ev.breakdown),
        timeline_json: JSON.stringify(ev.timeline),
        recommended_interventions_json: JSON.stringify(ev.recommendedInterventions),
        ai_explanation: null,
        created_at: ev.timestampIso,
      });
    }
  });

  insertMany();
}

function seedDefaultSettingsIfEmpty(): void {
  const existing = db.prepare('SELECT id FROM risk_settings WHERE id = 1').get();
  if (!existing) {
    db.prepare(
      'INSERT INTO risk_settings (id, config_json, updated_at) VALUES (1, ?, ?)'
    ).run(JSON.stringify(DEFAULT_RISK_ENGINE_CONFIG), new Date().toISOString());
  }
}

seedInitialPoCEventsIfEmpty();
seedDefaultSettingsIfEmpty();

export function listRiskEvents(filters?: {
  level?: string;
  search?: string;
}): RiskEvent[] {
  const conditions: string[] = [];
  const params: Record<string, string> = {};

  if (filters?.level && ['LOW', 'MODERATE', 'HIGH', 'CRITICAL'].includes(filters.level)) {
    conditions.push('risk_level = @level');
    params.level = filters.level;
  }

  if (filters?.search && filters.search.trim().length > 0) {
    conditions.push(
      '(LOWER(event_code) LIKE @search OR LOWER(location_label) LIKE @search OR LOWER(scenario_name) LIKE @search OR LOWER(primary_track_id) LIKE @search OR LOWER(secondary_track_id) LIKE @search)'
    );
    params.search = `%${filters.search.trim().toLowerCase()}%`;
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM risk_events ${whereClause} ORDER BY created_at DESC, id DESC LIMIT 200`)
    .all(params) as RiskEventRow[];

  return rows.map(mapRowToEvent);
}

export function getRiskEventById(id: number): RiskEvent | null {
  const row = db.prepare('SELECT * FROM risk_events WHERE id = ?').get(id) as
    | RiskEventRow
    | undefined;
  return row ? mapRowToEvent(row) : null;
}

export interface CreateRiskEventInput {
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
  reason: string;
  breakdown: RiskFactorBreakdown;
  timeline: RiskTimelineEntry[];
  recommendedInterventions: string[];
}

export function createRiskEvent(input: CreateRiskEventInput): RiskEvent {
  const nowIso = new Date().toISOString();
  const nextSeq =
    ((db.prepare('SELECT COALESCE(MAX(id), 100) as maxId FROM risk_events').get() as {
      maxId: number;
    }).maxId ?? 100) + 101;
  const eventCode = `EVT-2027-${String(nextSeq).padStart(4, '0')}`;

  const info = db
    .prepare(
      `
      INSERT INTO risk_events (
        event_code, timestamp_iso, scenario_id, scenario_name, data_origin,
        location_label, primary_user_type, secondary_user_type, primary_track_id,
        secondary_track_id, risk_level, risk_score, ttc_seconds, proximity_label,
        trajectory_conflict, confidence_label, reason, factor_breakdown_json,
        timeline_json, recommended_interventions_json, ai_explanation, created_at
      ) VALUES (
        @event_code, @timestamp_iso, @scenario_id, @scenario_name, @data_origin,
        @location_label, @primary_user_type, @secondary_user_type, @primary_track_id,
        @secondary_track_id, @risk_level, @risk_score, @ttc_seconds, @proximity_label,
        @trajectory_conflict, @confidence_label, @reason, @factor_breakdown_json,
        @timeline_json, @recommended_interventions_json, NULL, @created_at
      )
    `
    )
    .run({
      event_code: eventCode,
      timestamp_iso: nowIso,
      scenario_id: input.scenarioId,
      scenario_name: input.scenarioName,
      data_origin: input.dataOrigin,
      location_label: input.locationLabel,
      primary_user_type: input.primaryUserType,
      secondary_user_type: input.secondaryUserType,
      primary_track_id: input.primaryTrackId,
      secondary_track_id: input.secondaryTrackId,
      risk_level: input.riskLevel,
      risk_score: Math.round(input.riskScore),
      ttc_seconds: input.ttcSeconds ?? null,
      proximity_label: input.proximityLabel,
      trajectory_conflict: input.trajectoryConflict ? 1 : 0,
      confidence_label: input.confidenceLabel,
      reason: input.reason,
      factor_breakdown_json: JSON.stringify(input.breakdown),
      timeline_json: JSON.stringify(input.timeline),
      recommended_interventions_json: JSON.stringify(input.recommendedInterventions),
      created_at: nowIso,
    });

  const created = getRiskEventById(Number(info.lastInsertRowid));
  if (!created) {
    throw new Error('Failed to retrieve persisted risk event.');
  }
  return created;
}

export function saveEventAiExplanation(eventId: number, explanation: string): RiskEvent | null {
  db.prepare('UPDATE risk_events SET ai_explanation = ? WHERE id = ?').run(
    explanation,
    eventId
  );
  return getRiskEventById(eventId);
}

export function updateRiskEventStatus(eventId: number, status: EventStatus): RiskEvent | null {
  const result = db
    .prepare('UPDATE risk_events SET status = ? WHERE id = ?')
    .run(status, eventId);
  if (result.changes === 0) return null;
  return getRiskEventById(eventId);
}

export function deleteRiskEvent(eventId: number): boolean {
  const result = db.prepare('DELETE FROM risk_events WHERE id = ?').run(eventId);
  return result.changes > 0;
}

export function getRiskSettings(): RiskEngineConfig {
  const row = db.prepare('SELECT config_json FROM risk_settings WHERE id = 1').get() as
    | { config_json: string }
    | undefined;
  if (!row) return DEFAULT_RISK_ENGINE_CONFIG;
  return JSON.parse(row.config_json) as RiskEngineConfig;
}

export function updateRiskSettings(config: RiskEngineConfig): RiskEngineConfig {
  db.prepare(
    'UPDATE risk_settings SET config_json = ?, updated_at = ? WHERE id = 1'
  ).run(JSON.stringify(config), new Date().toISOString());
  return getRiskSettings();
}
