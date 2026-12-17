import { useEffect } from 'react';
import { X } from 'lucide-react';
import type { RiskEvent } from '../types/aura.ts';
import { EventInvestigationContent } from './EventInvestigationContent.tsx';

interface EventDetailDrawerProps {
  event: RiskEvent | null;
  aiConfigured: boolean;
  onClose: () => void;
  onEventUpdated: (updated: RiskEvent) => void;
  onLaunchScenario?: (scenarioId: string) => void;
}

export function EventDetailDrawer({
  event,
  aiConfigured,
  onClose,
  onEventUpdated,
  onLaunchScenario,
}: EventDetailDrawerProps) {
  useEffect(() => {
    if (!event) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [event, onClose]);

  if (!event) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-event-title"
    >
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-2xl bg-[var(--aura-surface)] border-l border-[var(--aura-border)] h-full overflow-y-auto flex flex-col">
        <div className="sticky top-0 z-10 bg-[var(--aura-surface)]/95 backdrop-blur-sm px-6 py-4 border-b border-[var(--aura-border)] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="font-mono text-xs text-[var(--aura-text-muted)] flex items-center gap-2">
              <span>EVENT {event.eventCode}</span>
              <span aria-hidden="true">·</span>
              <span>
                {event.dataOrigin === 'DEMO_SCENARIO'
                  ? 'DEMO SCENARIO'
                  : 'UPLOADED VIDEO'}
              </span>
            </div>
            <h2
              id="drawer-event-title"
              className="font-display text-lg font-semibold truncate mt-0.5"
            >
              {event.scenarioName}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close event investigation drawer"
            className="p-2 rounded-md text-[var(--aura-text-muted)] hover:text-[var(--aura-text)] hover:bg-[var(--aura-surface-elevated)] focus-visible:outline-2 focus-visible:outline-blue-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 flex-1">
          <EventInvestigationContent
            event={event}
            aiConfigured={aiConfigured}
            onEventUpdated={onEventUpdated}
            onLaunchScenario={(scenarioId) => {
              onClose();
              onLaunchScenario?.(scenarioId);
            }}
          />
        </div>
      </div>
    </div>
  );
}
