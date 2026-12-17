import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Search, Sparkles, Trash2, X } from 'lucide-react';
import { removeRiskEvent, summarizeFilteredEvents } from '../services/api.ts';
import type { EventStatus, RiskEvent } from '../types/aura.ts';
import {
  buildDeterministicEventsSummary,
  computeEventSummary,
  filterRiskEvents,
  type InteractionFilter,
  type SeverityFilter,
  type TimeFilter,
} from '../utils/eventInvestigation.ts';
import { EventInvestigationContent } from './EventInvestigationContent.tsx';
import { RiskIndicator } from './RiskIndicator.tsx';

interface RiskEventsPageProps {
  events: RiskEvent[];
  loading: boolean;
  storeOnline: boolean;
  aiConfigured: boolean;
  sessionEventIds: ReadonlySet<number>;
  onEventUpdated: (updated: RiskEvent) => void;
  onEventDeleted: (eventId: number) => void;
  onOpenLiveAnalysis: () => void;
  onLaunchScenario: (scenarioId: string) => void;
}

const SEVERITY_OPTIONS: Array<{ value: SeverityFilter; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'CRITICAL', label: 'Critical' },
  { value: 'HIGH', label: 'High' },
  { value: 'MODERATE', label: 'Moderate' },
  { value: 'LOW', label: 'Low' },
];

const INTERACTION_OPTIONS: Array<{ value: InteractionFilter; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'PED_2W', label: 'Pedestrian × Two-wheeler' },
  { value: '2W_VEHICLE', label: 'Two-wheeler × Vehicle' },
  { value: 'PED_VEHICLE', label: 'Pedestrian × Vehicle' },
  { value: 'OTHER', label: 'Other' },
];

const TIME_OPTIONS: Array<{ value: TimeFilter; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'RECENT', label: 'Recent' },
  { value: 'TODAY', label: 'Today' },
  { value: 'SESSION', label: 'Session' },
];

function formatTwoDigits(n: number): string {
  return String(n).padStart(2, '0');
}

function getStatusTextClass(status: EventStatus): string {
  if (status === 'Flagged') return 'text-red-600 dark:text-red-400';
  if (status === 'Reviewed') return 'text-emerald-600 dark:text-emerald-400';
  return 'text-[var(--aura-text-muted)]';
}

export function RiskEventsPage({
  events,
  loading,
  storeOnline,
  aiConfigured,
  sessionEventIds,
  onEventUpdated,
  onEventDeleted,
  onOpenLiveAnalysis,
  onLaunchScenario,
}: RiskEventsPageProps) {
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('ALL');
  const [interactionFilter, setInteractionFilter] = useState<InteractionFilter>('ALL');
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('ALL');
  const [search, setSearch] = useState('');

  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [summaryText, setSummaryText] = useState<string | null>(null);
  const [summaryOrigin, setSummaryOrigin] = useState<'ai' | 'fallback' | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const detailPanelRef = useRef<HTMLElement | null>(null);

  const summaryCounts = useMemo(() => computeEventSummary(events), [events]);

  const filteredEvents = useMemo(
    () =>
      filterRiskEvents(events, {
        severity: severityFilter,
        interaction: interactionFilter,
        time: timeFilter,
        search,
        sessionEventIds,
      }),
    [events, severityFilter, interactionFilter, timeFilter, search, sessionEventIds]
  );

  // Resolve currently selected event from live store
  const selectedEvent = useMemo(() => {
    if (selectedEventId === null) return null;
    return events.find((e) => e.id === selectedEventId) ?? null;
  }, [events, selectedEventId]);

  // Clear selection if event was deleted
  useEffect(() => {
    if (selectedEventId !== null && !selectedEvent) {
      setSelectedEventId(null);
    }
  }, [selectedEventId, selectedEvent]);

  const handleSelectRow = (ev: RiskEvent) => {
    setSelectedEventId(ev.id);
    if (window.innerWidth < 1280) {
      requestAnimationFrame(() => {
        detailPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  const handleResetFilters = () => {
    setSeverityFilter('ALL');
    setInteractionFilter('ALL');
    setTimeFilter('ALL');
    setSearch('');
  };

  const handleSummarize = async () => {
    setSummarizing(true);
    try {
      const res = await summarizeFilteredEvents(
        filteredEvents.map((ev) => ev.id),
        severityFilter === 'ALL' ? undefined : severityFilter
      );
      setSummaryText(res.summary);
      setSummaryOrigin('ai');
    } catch {
      setSummaryText(buildDeterministicEventsSummary(filteredEvents));
      setSummaryOrigin('fallback');
    } finally {
      setSummarizing(false);
    }
  };

  const handleDelete = async (eventId: number) => {
    setDeletingId(eventId);
    setDeleteError(null);
    try {
      await removeRiskEvent(eventId);
      onEventDeleted(eventId);
      if (selectedEventId === eventId) {
        setSelectedEventId(null);
      }
    } catch (err: unknown) {
      setDeleteError(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to delete safety event. Please try again.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const hasActiveFilters =
    severityFilter !== 'ALL' ||
    interactionFilter !== 'ALL' ||
    timeFilter !== 'ALL' ||
    search.trim().length > 0;

  return (
    <div className="space-y-6 aura-enter">
      {/* 1. HEADER + EVENT STORE STATUS */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[var(--aura-border)]">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-semibold tracking-tight">
              Risk Events
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-wider ${
                storeOnline
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  storeOnline ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
                aria-hidden="true"
              />
              <span>
                {storeOnline ? 'EVENT STORE ONLINE' : 'EVENT STORE DEGRADED'}
              </span>
            </span>
          </div>
          <p className="text-sm text-[var(--aura-text-muted)]">
            Review detected road-user conflicts and understand why they were flagged.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSummarize}
          disabled={summarizing || filteredEvents.length === 0}
          className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md inline-flex items-center gap-2 self-start cursor-pointer whitespace-nowrap"
        >
          {summarizing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>Summarize Filtered Events</span>
        </button>
      </div>

      {/* 2. EVENT SUMMARY (Live SQLite counts) */}
      <section aria-label="Recorded safety event summary">
        <div className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 sm:gap-10 flex-1">
            <div className="flex items-baseline gap-3">
              <span className="w-2 h-2 rounded-full bg-red-500 shrink-0 self-center" aria-hidden="true" />
              <div>
                <div className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
                  CRITICAL
                </div>
                <div className="font-display text-2xl font-bold tabular-nums mt-0.5">
                  {loading ? '—' : formatTwoDigits(summaryCounts.critical)}
                </div>
              </div>
            </div>

            <div className="flex items-baseline gap-3">
              <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0 self-center" aria-hidden="true" />
              <div>
                <div className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
                  HIGH
                </div>
                <div className="font-display text-2xl font-bold tabular-nums mt-0.5">
                  {loading ? '—' : formatTwoDigits(summaryCounts.high)}
                </div>
              </div>
            </div>

            <div className="flex items-baseline gap-3">
              <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0 self-center" aria-hidden="true" />
              <div>
                <div className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
                  MODERATE
                </div>
                <div className="font-display text-2xl font-bold tabular-nums mt-0.5">
                  {loading ? '—' : formatTwoDigits(summaryCounts.moderate)}
                </div>
              </div>
            </div>

            <div className="flex items-baseline gap-3">
              <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0 self-center" aria-hidden="true" />
              <div>
                <div className="font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
                  TOTAL
                </div>
                <div className="font-display text-2xl font-bold tabular-nums mt-0.5">
                  {loading ? '—' : formatTwoDigits(summaryCounts.total)}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:text-right text-xs font-mono text-[var(--aura-text-muted)] border-t lg:border-t-0 lg:border-l border-[var(--aura-border)] pt-3 lg:pt-0 lg:pl-6 shrink-0">
            <div>Local SQLite Persistence</div>
            <div className="mt-0.5">Showing {filteredEvents.length} of {events.length}</div>
          </div>
        </div>
      </section>

      {summaryText && (
        <div className="p-5 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-sm font-semibold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-500" aria-hidden="true" />
              <span>
                {summaryOrigin === 'ai'
                  ? 'Pattern Summary (Gemini)'
                  : 'Pattern Summary (Deterministic Fallback)'}
              </span>
            </h2>
            <button
              type="button"
              onClick={() => setSummaryText(null)}
              className="text-xs text-[var(--aura-text-muted)] hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          <p className="text-sm text-[var(--aura-text)] leading-relaxed whitespace-pre-line">
            {summaryText}
          </p>
        </div>
      )}

      {/* 3. FUNCTIONAL FILTERING CONTROLS */}
      <section
        aria-label="Filter recorded safety events"
        className="rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] p-4 space-y-4"
      >
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          {/* Severity Segmented Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--aura-text-muted)] mr-1">
              Severity
            </span>
            <div
              className="inline-flex flex-wrap items-center gap-1 p-1 rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)]"
              role="group"
              aria-label="Filter by severity"
            >
              {SEVERITY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSeverityFilter(opt.value)}
                  aria-pressed={severityFilter === opt.value}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    severityFilter === opt.value
                      ? 'bg-blue-600 text-white'
                      : 'text-[var(--aura-text-muted)] hover:text-[var(--aura-text)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Interaction & Time Selectors + Search */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1 xl:max-w-2xl">
            <div>
              <label
                htmlFor="interaction-filter"
                className="block font-mono text-[10.5px] uppercase tracking-wider text-[var(--aura-text-muted)] mb-1"
              >
                Interaction
              </label>
              <select
                id="interaction-filter"
                value={interactionFilter}
                onChange={(e) => setInteractionFilter(e.target.value as InteractionFilter)}
                className="w-full px-2.5 py-1.5 text-xs rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] cursor-pointer focus:outline-2 focus:outline-blue-500"
              >
                {INTERACTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="time-filter"
                className="block font-mono text-[10.5px] uppercase tracking-wider text-[var(--aura-text-muted)] mb-1"
              >
                Time
              </label>
              <select
                id="time-filter"
                value={timeFilter}
                onChange={(e) => setTimeFilter(e.target.value as TimeFilter)}
                className="w-full px-2.5 py-1.5 text-xs rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] cursor-pointer focus:outline-2 focus:outline-blue-500"
              >
                {TIME_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="event-search-input"
                className="block font-mono text-[10.5px] uppercase tracking-wider text-[var(--aura-text-muted)] mb-1"
              >
                Search
              </label>
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-[var(--aura-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="event-search-input"
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ID, track, corridor..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] placeholder:text-[var(--aura-text-muted)] focus:outline-2 focus:outline-blue-500"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {deleteError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg border border-red-500/30 bg-red-500/10 flex items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300"
        >
          <span>{deleteError}</span>
          <button
            type="button"
            onClick={() => setDeleteError(null)}
            aria-label="Dismiss delete error"
            className="text-[11px] font-medium hover:underline shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500 rounded"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4. RESPONSIVE INVESTIGATION WORKSPACE: Desktop List + Drawer, Tablet List above Detail, Mobile Vertical Stack */}
      <div
        className={
          selectedEvent
            ? 'grid grid-cols-1 xl:grid-cols-12 gap-6 items-start'
            : 'block'
        }
      >
        {/* EVENT LIST / TABLE */}
        <section
          aria-label="Recorded risk events list"
          className={`${
            selectedEvent ? 'xl:col-span-7' : ''
          } rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel overflow-hidden`}
        >
          {loading ? (
            <div className="p-8 text-sm text-[var(--aura-text-muted)]">
              Loading safety events...
            </div>
          ) : events.length === 0 ? (
            /* Empty Store State (Section 12) */
            <div className="p-12 text-center space-y-3">
              <p className="font-display text-base font-semibold">
                No safety events recorded.
              </p>
              <p className="text-xs text-[var(--aura-text-muted)]">
                Run a Live Analysis scenario to generate an event.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onOpenLiveAnalysis}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md cursor-pointer"
                >
                  Open Live Analysis
                </button>
              </div>
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-[var(--aura-text-muted)]">
                No recorded events match the active filters.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-3.5 py-1.5 text-xs font-medium rounded-md border border-[var(--aura-border)] hover:bg-[var(--aura-surface-elevated)] cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--aura-border)] text-[11px] font-mono uppercase tracking-wider text-[var(--aura-text-muted)]">
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Event ID</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Time</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">
                      Road-user interaction
                    </th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Severity</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap text-right">
                      Score
                    </th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap text-right">
                      TTC
                    </th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap">Status</th>
                    <th className="py-3 px-4 font-medium whitespace-nowrap text-right">
                      <span className="sr-only">Delete</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--aura-border)] text-xs sm:text-sm">
                  {filteredEvents.map((ev) => {
                    const isSelected = selectedEvent?.id === ev.id;
                    const timeText = new Date(ev.timestampIso).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                      hour12: false,
                    });

                    return (
                      <tr
                        key={ev.id}
                        tabIndex={0}
                        role="button"
                        aria-selected={isSelected}
                        onClick={() => handleSelectRow(ev)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleSelectRow(ev);
                          }
                        }}
                        className={`transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500 focus-visible:outline-offset-[-2px] ${
                          isSelected
                            ? 'bg-blue-600/10'
                            : 'hover:bg-[var(--aura-surface-elevated)]'
                        }`}
                      >
                        <td className="py-3.5 px-4 font-mono text-xs font-semibold whitespace-nowrap">
                          {ev.eventCode}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-[var(--aura-text-muted)] tabular-nums whitespace-nowrap">
                          {timeText}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="font-medium text-xs sm:text-sm">
                            {ev.primaryUserType} × {ev.secondaryUserType}
                          </div>
                          <div className="font-mono text-[11px] text-[var(--aura-text-muted)] truncate max-w-[200px]">
                            {ev.locationLabel}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <RiskIndicator level={ev.riskLevel} compact />
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs font-semibold text-right tabular-nums whitespace-nowrap">
                          {ev.riskScore}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-right tabular-nums whitespace-nowrap">
                          {ev.ttcSeconds !== null ? `${ev.ttcSeconds.toFixed(1)}s` : '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs whitespace-nowrap">
                          <span className={getStatusTextClass(ev.status)}>{ev.status}</span>
                        </td>
                        <td
                          className="py-3.5 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => handleDelete(ev.id)}
                            disabled={deletingId === ev.id}
                            aria-label={`Delete event ${ev.eventCode}`}
                            className="p-1.5 rounded text-[var(--aura-text-muted)] hover:text-red-500 focus-visible:outline-2 focus-visible:outline-blue-500 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* INVESTIGATION DRAWER / PANEL (Side-by-side on Desktop xl:, Stacked Below on Tablet & Mobile) */}
        {selectedEvent && (
          <aside
            ref={detailPanelRef}
            aria-label={`Investigation details for ${selectedEvent.eventCode}`}
            className="xl:col-span-5 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] aura-panel overflow-hidden xl:sticky xl:top-6"
          >
            <div className="px-5 py-3.5 border-b border-[var(--aura-border)] flex items-center justify-between gap-3 bg-[var(--aura-surface-elevated)]/60">
              <div className="font-mono text-xs font-semibold tracking-wider uppercase text-[var(--aura-text-muted)]">
                Event Investigation
              </div>
              <button
                type="button"
                onClick={() => setSelectedEventId(null)}
                aria-label="Close investigation panel"
                className="p-1 rounded-md text-[var(--aura-text-muted)] hover:text-[var(--aura-text)] hover:bg-[var(--aura-surface-elevated)] focus-visible:outline-2 focus-visible:outline-blue-500 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 sm:p-6">
              <EventInvestigationContent
                event={selectedEvent}
                aiConfigured={aiConfigured}
                onEventUpdated={onEventUpdated}
                onLaunchScenario={onLaunchScenario}
              />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
