import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import {
  createRiskEvent,
  deleteRiskEvent,
  getRiskEventById,
  getRiskSettings,
  listRiskEvents,
  saveEventAiExplanation,
  updateRiskEventStatus,
  updateRiskSettings,
  type CreateRiskEventInput,
} from './server/db.ts';
import {
  analyzeUploadedFrameWithGemini,
  answerEventQuestionWithGemini,
  explainRiskEventWithGemini,
  GeminiServiceError,
  generateInsightsBriefWithGemini,
  summarizeEventsWithGemini,
} from './server/gemini.ts';
import {
  computeEventsOverTime,
  computeHotspotContexts,
  computeInsightsSummary,
  computeInteractionIntelligence,
  computePeakPeriods,
  computeRiskDistribution,
  generatePatternRecommendations,
} from './src/utils/insightsAnalytics.ts';
import type { EventStatus, RiskEngineConfig, RiskLevel, RoadUserCategory } from './src/types/aura.ts';

const ALLOWED_EVENT_STATUSES: EventStatus[] = ['Recorded', 'Reviewed', 'Flagged'];

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_ROAD_USERS: RoadUserCategory[] = [
  'Pedestrian',
  'Two-wheeler',
  'Car',
  'Bus',
  'Auto-rickshaw',
  'Bicycle',
];
const ALLOWED_RISK_LEVELS: RiskLevel[] = ['LOW', 'MODERATE', 'HIGH', 'CRITICAL'];
const ALLOWED_PROXIMITY = ['Low', 'Moderate', 'High'] as const;

function sanitizeShortText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function validateCreateEventPayload(body: unknown): CreateRiskEventInput | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;

  const scenarioId = sanitizeShortText(b.scenarioId, 80);
  const scenarioName = sanitizeShortText(b.scenarioName, 140);
  const locationLabel = sanitizeShortText(b.locationLabel, 140);
  const primaryTrackId = sanitizeShortText(b.primaryTrackId, 32);
  const secondaryTrackId = sanitizeShortText(b.secondaryTrackId, 32);
  const reason = sanitizeShortText(b.reason, 500);

  if (
    !scenarioId ||
    !scenarioName ||
    !locationLabel ||
    !primaryTrackId ||
    !secondaryTrackId ||
    !reason
  ) {
    return null;
  }

  const dataOrigin = b.dataOrigin === 'UPLOADED_VIDEO' ? 'UPLOADED_VIDEO' : 'DEMO_SCENARIO';
  if (
    !ALLOWED_ROAD_USERS.includes(b.primaryUserType as RoadUserCategory) ||
    !ALLOWED_ROAD_USERS.includes(b.secondaryUserType as RoadUserCategory) ||
    !ALLOWED_RISK_LEVELS.includes(b.riskLevel as RiskLevel) ||
    !ALLOWED_PROXIMITY.includes(b.proximityLabel as 'Low' | 'Moderate' | 'High') ||
    !ALLOWED_PROXIMITY.includes(b.confidenceLabel as 'Low' | 'Moderate' | 'High')
  ) {
    return null;
  }

  const riskScore = Number(b.riskScore);
  if (!Number.isFinite(riskScore) || riskScore < 0 || riskScore > 100) {
    return null;
  }

  const ttcSeconds =
    b.ttcSeconds === null || b.ttcSeconds === undefined
      ? null
      : Number.isFinite(Number(b.ttcSeconds))
        ? Number(Number(b.ttcSeconds).toFixed(1))
        : null;

  const bd = b.breakdown as Record<string, unknown> | undefined;
  if (!bd || typeof bd !== 'object') return null;

  const breakdown = {
    trajectoryConflict: Number(bd.trajectoryConflict) || 0,
    closingSpeed: Number(bd.closingSpeed) || 0,
    proximity: Number(bd.proximity) || 0,
    ttcSignal: Number(bd.ttcSignal) || 0,
    vulnerableUserWeight: Number(bd.vulnerableUserWeight) || 0,
    total: Math.round(riskScore),
  };

  const rawTimeline = Array.isArray(b.timeline) ? b.timeline.slice(0, 20) : [];
  const timeline = rawTimeline
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      timeLabel: sanitizeShortText(item.timeLabel, 24) || '00:00:00',
      offsetSeconds: Number(item.offsetSeconds) || 0,
      message: sanitizeShortText(item.message, 180) || 'Event checkpoint',
      level: ALLOWED_RISK_LEVELS.includes(item.level as RiskLevel)
        ? (item.level as RiskLevel)
        : 'LOW',
    }));

  const rawInterventions = Array.isArray(b.recommendedInterventions)
    ? b.recommendedInterventions.slice(0, 8)
    : [];
  const recommendedInterventions = rawInterventions
    .map((item) => sanitizeShortText(item, 220))
    .filter((s) => s.length > 0);

  return {
    scenarioId,
    scenarioName,
    dataOrigin,
    locationLabel,
    primaryUserType: b.primaryUserType as RoadUserCategory,
    secondaryUserType: b.secondaryUserType as RoadUserCategory,
    primaryTrackId,
    secondaryTrackId,
    riskLevel: b.riskLevel as RiskLevel,
    riskScore: Math.round(riskScore),
    ttcSeconds,
    proximityLabel: b.proximityLabel as 'Low' | 'Moderate' | 'High',
    trajectoryConflict: Boolean(b.trajectoryConflict),
    confidenceLabel: b.confidenceLabel as 'Low' | 'Moderate' | 'High',
    reason,
    breakdown,
    timeline,
    recommendedInterventions,
  };
}

function validateSettingsPayload(body: unknown): RiskEngineConfig | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const w = b.weights as Record<string, unknown> | undefined;
  const t = b.thresholds as Record<string, unknown> | undefined;
  if (!w || !t) return null;

  const trajectoryConflictMax = Number(w.trajectoryConflictMax);
  const closingSpeedMax = Number(w.closingSpeedMax);
  const proximityMax = Number(w.proximityMax);
  const ttcSignalMax = Number(w.ttcSignalMax);
  const vulnerableUserMax = Number(w.vulnerableUserMax);

  const moderateMin = Number(t.moderateMin);
  const highMin = Number(t.highMin);
  const criticalMin = Number(t.criticalMin);
  const ttcWarningSeconds = Number(b.ttcWarningSeconds);
  const ttcCriticalSeconds = Number(b.ttcCriticalSeconds);
  const proximityAlertMeters = Number(b.proximityAlertMeters);

  const nums = [
    trajectoryConflictMax,
    closingSpeedMax,
    proximityMax,
    ttcSignalMax,
    vulnerableUserMax,
    moderateMin,
    highMin,
    criticalMin,
    ttcWarningSeconds,
    ttcCriticalSeconds,
    proximityAlertMeters,
  ];
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (!(moderateMin < highMin && highMin < criticalMin && criticalMin <= 95)) return null;

  return {
    weights: {
      trajectoryConflictMax: Math.round(trajectoryConflictMax),
      closingSpeedMax: Math.round(closingSpeedMax),
      proximityMax: Math.round(proximityMax),
      ttcSignalMax: Math.round(ttcSignalMax),
      vulnerableUserMax: Math.round(vulnerableUserMax),
    },
    thresholds: {
      moderateMin: Math.round(moderateMin),
      highMin: Math.round(highMin),
      criticalMin: Math.round(criticalMin),
    },
    ttcWarningSeconds: Number(ttcWarningSeconds.toFixed(1)),
    ttcCriticalSeconds: Number(ttcCriticalSeconds.toFixed(1)),
    proximityAlertMeters: Number(proximityAlertMeters.toFixed(1)),
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);

  app.use(express.json({ limit: '6mb' }));
  app.use((_, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health Check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'operational',
      database: 'sqlite',
      aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
      timestamp: new Date().toISOString(),
    });
  });

  // List Events
  app.get('/api/events', (req: Request, res: Response) => {
    const level = typeof req.query.level === 'string' ? req.query.level.toUpperCase() : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const events = listRiskEvents({ level, search });
    res.json({ events });
  });

  // Get Single Event
  app.get('/api/events/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid event ID.' });
      return;
    }
    const event = getRiskEventById(id);
    if (!event) {
      res.status(404).json({ error: 'Risk event not found.' });
      return;
    }
    res.json({ event });
  });

  // Record New Event
  app.post('/api/events', (req: Request, res: Response) => {
    const payload = validateCreateEventPayload(req.body);
    if (!payload) {
      res.status(400).json({ error: 'Invalid risk event payload.' });
      return;
    }
    try {
      const event = createRiskEvent(payload);
      res.status(201).json({ event });
    } catch {
      res.status(500).json({ error: 'Unable to persist safety event.' });
    }
  });

  // Update Event Status (Recorded | Reviewed | Flagged)
  app.patch('/api/events/:id/status', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid event ID.' });
      return;
    }
    const status = req.body?.status;
    if (typeof status !== 'string' || !ALLOWED_EVENT_STATUSES.includes(status as EventStatus)) {
      res.status(400).json({ error: 'Invalid event status.' });
      return;
    }
    const updated = updateRiskEventStatus(id, status as EventStatus);
    if (!updated) {
      res.status(404).json({ error: 'Risk event not found.' });
      return;
    }
    res.json({ event: updated });
  });

  // Delete Event
  app.delete('/api/events/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid event ID.' });
      return;
    }
    const deleted = deleteRiskEvent(id);
    if (!deleted) {
      res.status(404).json({ error: 'Risk event not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  // Risk Engine Settings
  app.get('/api/settings', (_req: Request, res: Response) => {
    res.json({ config: getRiskSettings() });
  });

  app.put('/api/settings', (req: Request, res: Response) => {
    const validated = validateSettingsPayload(req.body);
    if (!validated) {
      res.status(400).json({ error: 'Invalid risk threshold configuration.' });
      return;
    }
    const config = updateRiskSettings(validated);
    res.json({ config });
  });

  // Gemini: Explain Structured Event
  app.post('/api/ai/explain-event', async (req: Request, res: Response) => {
    const eventId = Number(req.body?.eventId);
    if (!Number.isInteger(eventId) || eventId <= 0) {
      res.status(400).json({ error: 'Valid eventId is required.' });
      return;
    }
    const event = getRiskEventById(eventId);
    if (!event) {
      res.status(404).json({ error: 'Risk event not found.' });
      return;
    }

    try {
      const explanation = await explainRiskEventWithGemini(event);
      const updated = saveEventAiExplanation(eventId, explanation);
      res.json({ explanation, event: updated });
    } catch (error: unknown) {
      if (error instanceof GeminiServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      res.status(500).json({ error: 'Unable to generate safety explanation.' });
    }
  });

  // Gemini: Ask Question About an Analyzed Event
  app.post('/api/ai/ask-event', async (req: Request, res: Response) => {
    const eventId = Number(req.body?.eventId);
    const question = sanitizeShortText(req.body?.question, 400);
    if (!Number.isInteger(eventId) || eventId <= 0 || question.length < 3) {
      res.status(400).json({ error: 'Valid eventId and question (min 3 characters) are required.' });
      return;
    }
    const event = getRiskEventById(eventId);
    if (!event) {
      res.status(404).json({ error: 'Risk event not found.' });
      return;
    }

    try {
      const answer = await answerEventQuestionWithGemini(event, question);
      res.json({ answer });
    } catch (error: unknown) {
      if (error instanceof GeminiServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      res.status(500).json({ error: 'Unable to answer event question.' });
    }
  });

  // Gemini: Summarize Multiple Events
  app.post('/api/ai/summarize-events', async (req: Request, res: Response) => {
    const level = typeof req.body?.level === 'string' ? req.body.level.toUpperCase() : undefined;
    const rawEventIds = req.body?.eventIds;

    let events: ReturnType<typeof listRiskEvents>;
    if (rawEventIds !== undefined) {
      if (!Array.isArray(rawEventIds) || rawEventIds.length > 200) {
        res.status(400).json({ error: 'Invalid eventIds list.' });
        return;
      }

      const uniqueIds: number[] = [];
      const seen = new Set<number>();
      for (const candidate of rawEventIds) {
        const id = Number(candidate);
        if (!Number.isInteger(id) || id <= 0) {
          res.status(400).json({ error: 'Invalid eventIds list.' });
          return;
        }
        if (!seen.has(id)) {
          seen.add(id);
          uniqueIds.push(id);
        }
      }

      if (uniqueIds.length === 0) {
        res.status(400).json({ error: 'No recorded safety events available to summarize.' });
        return;
      }

      events = uniqueIds
        .map((id) => getRiskEventById(id))
        .filter((ev): ev is NonNullable<typeof ev> => ev !== null);
    } else {
      events = listRiskEvents({ level });
    }

    if (events.length === 0) {
      res.status(400).json({ error: 'No recorded safety events available to summarize.' });
      return;
    }

    try {
      const summary = await summarizeEventsWithGemini(events);
      res.json({ summary, analyzedCount: Math.min(events.length, 25) });
    } catch (error: unknown) {
      if (error instanceof GeminiServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      res.status(500).json({ error: 'Unable to summarize safety events.' });
    }
  });

  // Gemini: Multimodal Video Keyframe Inspection + Deterministic Risk Scoring
  app.post('/api/analyze/frame', async (req: Request, res: Response) => {
    const rawDataUrl = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
    const mimeType = req.body?.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';

    const cleanedBase64 = rawDataUrl.replace(/^data:image\/(jpeg|png);base64,/, '').trim();
    if (!cleanedBase64 || cleanedBase64.length > 4_500_000) {
      res.status(400).json({ error: 'Valid JPEG or PNG frame under 3MB is required.' });
      return;
    }

    try {
      const config = getRiskSettings();
      const result = await analyzeUploadedFrameWithGemini(cleanedBase64, mimeType, config);
      res.json(result);
    } catch (error: unknown) {
      if (error instanceof GeminiServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      res.status(500).json({ error: 'Frame analysis unavailable. Check the input source and try again.' });
    }
  });

  // Server-side deterministic Insights Summary (derived strictly from SQLite)
  app.get('/api/insights/summary', (_req: Request, res: Response) => {
    const events = listRiskEvents();
    const summary = computeInsightsSummary(events);
    const distribution = computeRiskDistribution(events);
    const timeline = computeEventsOverTime(events);
    const interactions = computeInteractionIntelligence(events);
    const peakPeriods = computePeakPeriods(events);
    const hotspots = computeHotspotContexts(events);
    const recommendations = generatePatternRecommendations(events);

    res.json({
      summary,
      distribution,
      timeline,
      interactions,
      peakPeriods,
      hotspots,
      recommendations,
    });
  });

  // Gemini: Optional natural-language Insights Brief (computed from SQLite analytics)
  app.post('/api/ai/insights-brief', async (_req: Request, res: Response) => {
    const events = listRiskEvents();
    if (events.length === 0) {
      res.status(400).json({ error: 'No recorded safety events available for briefing.' });
      return;
    }

    const summary = computeInsightsSummary(events);
    const interactions = computeInteractionIntelligence(events);
    const hotspots = computeHotspotContexts(events);
    const peakPeriods = computePeakPeriods(events);
    const recommendations = generatePatternRecommendations(events);

    try {
      const brief = await generateInsightsBriefWithGemini({
        summary,
        interactions,
        hotspots,
        peakPeriods,
        recommendations,
      });
      res.json({ brief });
    } catch (error: unknown) {
      if (error instanceof GeminiServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      res.status(500).json({ error: 'Unable to generate intelligence brief.' });
    }
  });

  // Malformed JSON error handler
  app.use((err: unknown, _req: Request, res: Response, next: express.NextFunction) => {
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    next(err);
  });

  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distPath)) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AURA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
