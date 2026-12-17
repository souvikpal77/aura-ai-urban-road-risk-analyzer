import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  LayoutDashboard,
  ListChecks,
  MapPin,
  Menu,
  Settings,
  X,
} from 'lucide-react';
import type { SystemHealthStatus } from '../services/api.ts';
import { AuraLogo } from './AuraLogo.tsx';

export type NavSection =
  | 'overview'
  | 'live-analysis'
  | 'risk-events'
  | 'hotspots'
  | 'insights'
  | 'methodology'
  | 'settings';

interface ConsoleShellProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  onReturnLanding: () => void;
  health: SystemHealthStatus | null;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'live-analysis', label: 'Live Analysis', icon: Activity },
  { id: 'risk-events', label: 'Risk Events', icon: ListChecks },
  { id: 'hotspots', label: 'Hotspots', icon: MapPin },
  { id: 'insights', label: 'Insights', icon: BarChart3 },
  { id: 'methodology', label: 'Methodology', icon: BookOpen },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function ConsoleShell({
  activeSection,
  onNavigate,
  onReturnLanding,
  health,
  children,
}: ConsoleShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const mobileDrawerRef = useRef<HTMLElement | null>(null);
  const mobileCloseButtonRef = useRef<HTMLButtonElement | null>(null);

  const currentLabel =
    NAV_ITEMS.find((item) => item.id === activeSection)?.label ?? 'Overview';

  const closeMobileMenu = useCallback(() => {
    setMobileMenuOpen(false);
    requestAnimationFrame(() => {
      mobileMenuButtonRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    mobileCloseButtonRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMobileMenu();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen, closeMobileMenu]);

  const handleMobileDrawerKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab' || !mobileDrawerRef.current) return;
    const focusables = mobileDrawerRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const handleSelect = (section: NavSection) => {
    onNavigate(section);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[var(--aura-bg)] text-[var(--aura-text)] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[var(--aura-border)] bg-[var(--aura-surface)]">
        <div className="h-16 px-6 flex items-center justify-between border-b border-[var(--aura-border)]">
          <button
            type="button"
            onClick={onReturnLanding}
            className="inline-flex items-center gap-2.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500 rounded"
          >
            <AuraLogo className="w-5 h-5 text-[var(--aura-text)]" />
            <span className="font-display text-lg font-bold tracking-tight">AURA</span>
          </button>
          <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-[var(--aura-text-muted)]">
            PoC
          </span>
        </div>

        <nav aria-label="Safety Console navigation" className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => handleSelect(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-500 ${
                  active
                    ? 'bg-blue-600/12 text-blue-600 dark:text-blue-400'
                    : 'text-[var(--aura-text-muted)] hover:text-[var(--aura-text)] hover:bg-[var(--aura-surface-elevated)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-5 border-t border-[var(--aura-border)] space-y-3">
          <div className="flex items-center gap-2">
            <AuraLogo className="w-4 h-4 text-[var(--aura-text-muted)] shrink-0" />
            <div>
              <div className="font-display text-sm font-semibold leading-tight">AURA</div>
              <div className="text-[11px] text-[var(--aura-text-muted)]">
                AI Urban Road-risk Analyzer
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-mono tracking-[0.08em]">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                health?.status === 'operational' ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
              aria-hidden="true"
            />
            <span className="text-[var(--aura-text-muted)]">
              {health?.status === 'operational' ? 'SYSTEM OPERATIONAL' : 'CONNECTING'}
            </span>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          id="mobile-console-nav"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-console-nav-title"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div
            className="fixed inset-0 bg-black/60"
            onClick={closeMobileMenu}
            aria-hidden="true"
          />
          <aside
            ref={mobileDrawerRef}
            onKeyDown={handleMobileDrawerKeyDown}
            className="relative w-64 max-w-full bg-[var(--aura-surface)] border-r border-[var(--aura-border)] flex flex-col z-10"
          >
            <div className="h-16 px-5 flex items-center justify-between border-b border-[var(--aura-border)]">
              <div className="inline-flex items-center gap-2">
                <AuraLogo className="w-5 h-5" />
                <span id="mobile-console-nav-title" className="font-display text-lg font-bold">
                  AURA
                </span>
              </div>
              <button
                ref={mobileCloseButtonRef}
                type="button"
                onClick={closeMobileMenu}
                aria-label="Close navigation menu"
                className="p-2 rounded-md text-[var(--aura-text-muted)] hover:text-[var(--aura-text)] focus-visible:outline-2 focus-visible:outline-blue-500 cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="Mobile Safety Console navigation" className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => handleSelect(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-500 cursor-pointer ${
                      active
                        ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
                        : 'text-[var(--aura-text-muted)]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[var(--aura-border)] text-xs text-[var(--aura-text-muted)]">
              <button
                type="button"
                onClick={onReturnLanding}
                className="text-blue-500 hover:underline font-medium focus-visible:outline-2 focus-visible:outline-blue-500 rounded cursor-pointer"
              >
                Return to Overview Landing
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Wrapper */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-16 border-b border-[var(--aura-border)] bg-[var(--aura-surface)]/95 backdrop-blur-sm sticky top-0 z-20 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              ref={mobileMenuButtonRef}
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-console-nav"
              className="lg:hidden p-2 -ml-2 rounded-md text-[var(--aura-text-muted)] hover:text-[var(--aura-text)] focus-visible:outline-2 focus-visible:outline-blue-500 cursor-pointer"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onReturnLanding}
              className="lg:hidden inline-flex items-center gap-2 shrink-0 focus-visible:outline-2 focus-visible:outline-blue-500 rounded"
              aria-label="AURA Home"
            >
              <AuraLogo className="w-4 h-4" />
              <span className="font-display text-sm font-bold">AURA</span>
            </button>

            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-[var(--aura-text-muted)] hidden sm:inline">Console</span>
              <span className="text-[var(--aura-text-muted)] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold truncate">{currentLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-5 shrink-0">
            <div className="hidden md:flex items-center gap-3 font-mono text-[11px] tracking-[0.12em] uppercase text-[var(--aura-text-muted)]">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" aria-hidden="true" />
                <span>DEMO · PoC</span>
              </span>
              <span className="opacity-40" aria-hidden="true">
                /
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-emerald-600 dark:text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                <span>
                  {activeSection === 'overview' || activeSection === 'live-analysis'
                    ? 'ANALYSIS READY'
                    : 'MONITORING'}
                </span>
              </span>
            </div>

            {activeSection !== 'live-analysis' && (
              <button
                type="button"
                onClick={() => handleSelect('live-analysis')}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
              >
                Open Live Analysis
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 sm:py-7 max-w-[1380px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
