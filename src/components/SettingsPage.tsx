import { useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2, Moon, RotateCcw, Sun } from 'lucide-react';
import { DEFAULT_RISK_ENGINE_CONFIG } from '../engine/riskEngine.ts';
import { saveSettings } from '../services/api.ts';
import type { RiskEngineConfig } from '../types/aura.ts';

interface SettingsPageProps {
  config: RiskEngineConfig;
  onConfigUpdated: (next: RiskEngineConfig) => void;
  theme: 'dark' | 'light';
  onToggleTheme: (next: 'dark' | 'light') => void;
}

export function SettingsPage({
  config,
  onConfigUpdated,
  theme,
  onToggleTheme,
}: SettingsPageProps) {
  const [draft, setDraft] = useState<RiskEngineConfig>(config);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(null);
    setError(null);

    try {
      const updated = await saveSettings(draft);
      onConfigUpdated(updated);
      setDraft(updated);
      setSavedNotice('Risk engine thresholds saved to SQLite.');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to update risk threshold settings.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setDraft(DEFAULT_RISK_ENGINE_CONFIG);
    setSaving(true);
    setSavedNotice(null);
    setError(null);
    try {
      const updated = await saveSettings(DEFAULT_RISK_ENGINE_CONFIG);
      onConfigUpdated(updated);
      setSavedNotice('Restored default AURA PoC thresholds.');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to reset risk threshold settings.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8 max-w-3xl">
      <div className="pb-5 border-b border-[var(--aura-border)]">
        <h1 className="font-display text-2xl font-semibold tracking-tight">
          System &amp; Risk Engine Settings
        </h1>
        <p className="text-sm text-[var(--aura-text-muted)] mt-1">
          Configure deterministic AURA PoC risk thresholds, TTC warning margins, and interface appearance.
        </p>
      </div>

      {/* Theme Appearance */}
      <section className="p-6 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold">Interface Theme</h2>
          <p className="text-xs text-[var(--aura-text-muted)] mt-1">
            Dark mode is recommended for command-center monitoring; light mode is available for daylight field review.
          </p>
        </div>

        <div
          className="inline-flex items-center p-1 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-bg)] self-start"
          role="group"
          aria-label="Interface theme"
        >
          <button
            type="button"
            aria-pressed={theme === 'dark'}
            onClick={() => onToggleTheme('dark')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500 ${
              theme === 'dark'
                ? 'bg-blue-600 text-white'
                : 'text-[var(--aura-text-muted)]'
            }`}
          >
            <Moon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Dark</span>
          </button>
          <button
            type="button"
            aria-pressed={theme === 'light'}
            onClick={() => onToggleTheme('light')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500 ${
              theme === 'light'
                ? 'bg-blue-600 text-white'
                : 'text-[var(--aura-text-muted)]'
            }`}
          >
            <Sun className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Light</span>
          </button>
        </div>
      </section>

      {/* Deterministic Thresholds Form */}
      <form
        onSubmit={handleSave}
        className="p-6 rounded-lg border border-[var(--aura-border)] bg-[var(--aura-surface)] space-y-6"
      >
        <div>
          <h2 className="font-display text-base font-semibold">
            AURA PoC Risk Classification Thresholds
          </h2>
          <p className="text-xs text-[var(--aura-text-muted)] mt-1">
            These thresholds govern Live Analysis scoring and classification boundaries (0–100 scale).
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="moderate-min"
              className="block text-xs font-medium text-[var(--aura-text-muted)] mb-1.5"
            >
              Moderate min score
            </label>
            <input
              id="moderate-min"
              type="number"
              min={10}
              max={45}
              value={draft.thresholds.moderateMin}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  thresholds: { ...draft.thresholds, moderateMin: Number(e.target.value) },
                })
              }
              className="w-full px-3 py-2 text-sm font-mono rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="high-min"
              className="block text-xs font-medium text-[var(--aura-text-muted)] mb-1.5"
            >
              High min score
            </label>
            <input
              id="high-min"
              type="number"
              min={30}
              max={70}
              value={draft.thresholds.highMin}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  thresholds: { ...draft.thresholds, highMin: Number(e.target.value) },
                })
              }
              className="w-full px-3 py-2 text-sm font-mono rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="critical-min"
              className="block text-xs font-medium text-[var(--aura-text-muted)] mb-1.5"
            >
              Critical min score
            </label>
            <input
              id="critical-min"
              type="number"
              min={55}
              max={95}
              value={draft.thresholds.criticalMin}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  thresholds: { ...draft.thresholds, criticalMin: Number(e.target.value) },
                })
              }
              className="w-full px-3 py-2 text-sm font-mono rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[var(--aura-border)]">
          <div>
            <label
              htmlFor="ttc-warning"
              className="block text-xs font-medium text-[var(--aura-text-muted)] mb-1.5"
            >
              TTC warning window (s)
            </label>
            <input
              id="ttc-warning"
              type="number"
              step={0.1}
              min={1.5}
              max={6.0}
              value={draft.ttcWarningSeconds}
              onChange={(e) =>
                setDraft({ ...draft, ttcWarningSeconds: Number(e.target.value) })
              }
              className="w-full px-3 py-2 text-sm font-mono rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="ttc-critical"
              className="block text-xs font-medium text-[var(--aura-text-muted)] mb-1.5"
            >
              TTC critical threshold (s)
            </label>
            <input
              id="ttc-critical"
              type="number"
              step={0.1}
              min={0.5}
              max={3.5}
              value={draft.ttcCriticalSeconds}
              onChange={(e) =>
                setDraft({ ...draft, ttcCriticalSeconds: Number(e.target.value) })
              }
              className="w-full px-3 py-2 text-sm font-mono rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="prox-alert"
              className="block text-xs font-medium text-[var(--aura-text-muted)] mb-1.5"
            >
              Proximity alert radius (m)
            </label>
            <input
              id="prox-alert"
              type="number"
              step={0.5}
              min={3.0}
              max={15.0}
              value={draft.proximityAlertMeters}
              onChange={(e) =>
                setDraft({ ...draft, proximityAlertMeters: Number(e.target.value) })
              }
              className="w-full px-3 py-2 text-sm font-mono rounded-md border border-[var(--aura-border)] bg-[var(--aura-bg)] tabular-nums"
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        {savedNotice && (
          <p className="text-xs text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{savedNotice}</span>
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--aura-border)]">
          <button
            type="button"
            onClick={handleReset}
            disabled={saving}
            className="px-3.5 py-2 text-xs font-medium rounded-md border border-[var(--aura-border)] hover:bg-[var(--aura-surface-elevated)] inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Defaults</span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md inline-flex items-center gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Save Configuration</span>
          </button>
        </div>
      </form>
    </div>
  );
}
