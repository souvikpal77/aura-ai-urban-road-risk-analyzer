import type {
  CreateRiskEventInput,
} from '../../server/db.ts';
import type {
  EventStatus,
  RiskEngineConfig,
  RiskEvent,
  VideoFrameAnalysisResponse,
} from '../types/aura.ts';
import type { InsightsBriefNarrative } from '../utils/insightsAnalytics.ts';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  let data: Record<string, unknown> = {};
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON response fallback
  }

  if (!response.ok) {
    const message =
      typeof data.error === 'string'
        ? data.error
        : 'Analysis unavailable. Check the input source and try again.';
    throw new Error(message);
  }

  return data as T;
}

export interface SystemHealthStatus {
  status: 'operational' | 'degraded';
  database: string;
  aiConfigured: boolean;
  timestamp: string;
}

export async function fetchHealth(): Promise<SystemHealthStatus> {
  return requestJson<SystemHealthStatus>('/api/health');
}

export async function fetchRiskEvents(params?: {
  level?: string;
  search?: string;
}): Promise<RiskEvent[]> {
  const query = new URLSearchParams();
  if (params?.level && params.level !== 'ALL') {
    query.set('level', params.level);
  }
  if (params?.search && params.search.trim().length > 0) {
    query.set('search', params.search.trim());
  }
  const suffix = query.toString() ? `?${query.toString()}` : '';
  const res = await requestJson<{ events: RiskEvent[] }>(`/api/events${suffix}`);
  return res.events;
}

export async function recordRiskEvent(
  payload: Omit<CreateRiskEventInput, never>
): Promise<RiskEvent> {
  const res = await requestJson<{ event: RiskEvent }>('/api/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.event;
}

export async function updateEventStatus(
  eventId: number,
  status: EventStatus
): Promise<RiskEvent> {
  const res = await requestJson<{ event: RiskEvent }>(`/api/events/${eventId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  return res.event;
}

export async function removeRiskEvent(eventId: number): Promise<void> {
  await requestJson<{ deleted: boolean }>(`/api/events/${eventId}`, {
    method: 'DELETE',
  });
}

export async function fetchSettings(): Promise<RiskEngineConfig> {
  const res = await requestJson<{ config: RiskEngineConfig }>('/api/settings');
  return res.config;
}

export async function saveSettings(config: RiskEngineConfig): Promise<RiskEngineConfig> {
  const res = await requestJson<{ config: RiskEngineConfig }>('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
  return res.config;
}

export async function requestEventExplanation(
  eventId: number
): Promise<{ explanation: string; event: RiskEvent }> {
  return requestJson<{ explanation: string; event: RiskEvent }>('/api/ai/explain-event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ eventId }),
  });
}

export async function askEventQuestion(
  eventId: number,
  question: string
): Promise<{ answer: string }> {
  return requestJson<{ answer: string }>('/api/ai/ask-event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ eventId, question }),
  });
}

export async function summarizeFilteredEvents(
  eventIds: number[],
  level?: string
): Promise<{ summary: string; analyzedCount: number }> {
  return requestJson<{ summary: string; analyzedCount: number }>(
    '/api/ai/summarize-events',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventIds, level }),
    }
  );
}

export async function analyzeVideoFrame(
  imageBase64: string,
  mimeType: 'image/jpeg' | 'image/png'
): Promise<VideoFrameAnalysisResponse> {
  return requestJson<VideoFrameAnalysisResponse>('/api/analyze/frame', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64, mimeType }),
  });
}

export async function requestInsightsBrief(): Promise<{ brief: InsightsBriefNarrative }> {
  return requestJson<{ brief: InsightsBriefNarrative }>('/api/ai/insights-brief', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
}
