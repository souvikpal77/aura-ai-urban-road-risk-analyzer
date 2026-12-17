import { useCallback, useEffect, useState } from 'react';
import { ConsoleShell, type NavSection } from './components/ConsoleShell.tsx';
import { EventDetailDrawer } from './components/EventDetailDrawer.tsx';
import { HotspotsPage } from './components/HotspotsPage.tsx';
import { InsightsPage } from './components/InsightsPage.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { LiveAnalysisPage } from './components/LiveAnalysisPage.tsx';
import { MethodologyPage } from './components/MethodologyPage.tsx';
import { OverviewPage } from './components/OverviewPage.tsx';
import { RiskEventsPage } from './components/RiskEventsPage.tsx';
import { SettingsPage } from './components/SettingsPage.tsx';
import { DEFAULT_RISK_ENGINE_CONFIG } from './engine/riskEngine.ts';
import {
  fetchHealth,
  fetchRiskEvents,
  fetchSettings,
  type SystemHealthStatus,
} from './services/api.ts';
import type { RiskEngineConfig, RiskEvent } from './types/aura.ts';

export default function App() {
  const [inConsole, setInConsole] = useState(false);
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>('scenario_critical');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [health, setHealth] = useState<SystemHealthStatus | null>(null);
  const [events, setEvents] = useState<RiskEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [riskConfig, setRiskConfig] = useState<RiskEngineConfig>(DEFAULT_RISK_ENGINE_CONFIG);
  const [activeDrawerEvent, setActiveDrawerEvent] = useState<RiskEvent | null>(null);
  const [sessionEventIds, setSessionEventIds] = useState<Set<number>>(() => new Set());

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const loadConsoleData = useCallback(async () => {
    setEventsLoading(true);
    setEventsError(null);
    try {
      const [healthRes, eventsRes, settingsRes] = await Promise.all([
        fetchHealth(),
        fetchRiskEvents(),
        fetchSettings(),
      ]);
      setHealth(healthRes);
      setEvents(eventsRes);
      setRiskConfig(settingsRes);
    } catch (err: unknown) {
      setEventsError(
        err instanceof Error
          ? err.message
          : 'Unable to connect to AURA backend services.'
      );
    } finally {
      setEventsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConsoleData();
  }, [loadConsoleData]);

  const handleLaunchConsole = (section: NavSection = 'overview') => {
    setActiveSection(section);
    setInConsole(true);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleLaunchScenario = (scenarioId: string) => {
    setSelectedScenarioId(scenarioId);
    setActiveSection('live-analysis');
    setInConsole(true);
  };

  const handleEventRecorded = (created: RiskEvent) => {
    setEvents((prev) => (prev.some((e) => e.id === created.id) ? prev : [created, ...prev]));
    setSessionEventIds((prev) => {
      const next = new Set(prev);
      next.add(created.id);
      return next;
    });
  };

  const handleEventUpdated = (updated: RiskEvent) => {
    setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    setActiveDrawerEvent((prev) => (prev && prev.id === updated.id ? updated : prev));
  };

  const handleEventDeleted = (eventId: number) => {
    setEvents((prev) => prev.filter((e) => e.id !== eventId));
    setActiveDrawerEvent((prev) => (prev && prev.id === eventId ? null : prev));
  };

  if (!inConsole) {
    return <LandingPage onLaunchConsole={handleLaunchConsole} />;
  }

  return (
    <>
      <ConsoleShell
        activeSection={activeSection}
        onNavigate={setActiveSection}
        onReturnLanding={() => setInConsole(false)}
        health={health}
      >
        {activeSection === 'overview' && (
          <OverviewPage
            events={events}
            loading={eventsLoading}
            error={eventsError}
            riskConfig={riskConfig}
            onNavigate={setActiveSection}
            onSelectEvent={setActiveDrawerEvent}
            onLaunchScenario={handleLaunchScenario}
          />
        )}

        {activeSection === 'live-analysis' && (
          <LiveAnalysisPage
            selectedScenarioId={selectedScenarioId}
            onSelectScenario={setSelectedScenarioId}
            riskConfig={riskConfig}
            aiConfigured={health?.aiConfigured ?? false}
            onEventRecorded={handleEventRecorded}
            onInspectEvent={setActiveDrawerEvent}
            onNavigateInsights={() => setActiveSection('insights')}
          />
        )}

        {activeSection === 'risk-events' && (
          <RiskEventsPage
            events={events}
            loading={eventsLoading}
            storeOnline={health?.database === 'sqlite' && !eventsError}
            aiConfigured={health?.aiConfigured ?? false}
            sessionEventIds={sessionEventIds}
            onEventUpdated={handleEventUpdated}
            onEventDeleted={handleEventDeleted}
            onOpenLiveAnalysis={() => setActiveSection('live-analysis')}
            onLaunchScenario={handleLaunchScenario}
          />
        )}

        {activeSection === 'hotspots' && (
          <HotspotsPage
            events={events}
            onLaunchScenario={handleLaunchScenario}
            onOpenLiveAnalysis={() => setActiveSection('live-analysis')}
            onOpenInsights={() => setActiveSection('insights')}
          />
        )}

        {activeSection === 'insights' && (
          <InsightsPage
            events={events}
            aiConfigured={health?.aiConfigured ?? false}
            riskConfig={riskConfig}
            onOpenLiveAnalysis={() => setActiveSection('live-analysis')}
            onLaunchScenario={handleLaunchScenario}
          />
        )}

        {activeSection === 'methodology' && (
          <MethodologyPage riskConfig={riskConfig} onNavigate={setActiveSection} />
        )}

        {activeSection === 'settings' && (
          <SettingsPage
            config={riskConfig}
            onConfigUpdated={setRiskConfig}
            theme={theme}
            onToggleTheme={setTheme}
          />
        )}
      </ConsoleShell>

      <EventDetailDrawer
        event={activeDrawerEvent}
        aiConfigured={health?.aiConfigured ?? false}
        onClose={() => setActiveDrawerEvent(null)}
        onEventUpdated={handleEventUpdated}
        onLaunchScenario={handleLaunchScenario}
      />
    </>
  );
}
