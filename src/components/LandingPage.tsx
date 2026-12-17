import { ArrowRight, Compass, Eye, ShieldCheck, Sliders } from 'lucide-react';
import { AuraLogo } from './AuraLogo.tsx';
import { AuraVisionHeroPanel } from './AuraVisionHeroPanel.tsx';
import type { NavSection } from './ConsoleShell.tsx';

interface LandingPageProps {
  onLaunchConsole: (initialSection?: NavSection) => void;
}

const TECH_STRIP_ITEMS = [
  'COMPUTER VISION',
  'TRACKING',
  'TRAJECTORY ANALYSIS',
  'RISK ENGINE',
  'SAFETY INTELLIGENCE',
];

export function LandingPage({ onLaunchConsole }: LandingPageProps) {
  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#F4F6FA] flex flex-col">
      {/* Top Bar Contract: Zone 1 (Wordmark) — Zone 2 (4 nav links) — Zone 3 (1 primary CTA) */}
      <header className="border-b border-white/[0.08] bg-[#0B0E14]/95 sticky top-0 z-30 backdrop-blur-sm">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-500"
          >
            <AuraLogo className="w-5 h-5 text-white" />
            <span>AURA</span>
          </a>

          <nav
            aria-label="Primary landing navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300"
          >
            <a
              href="#capabilities"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-400 rounded"
            >
              Capabilities
            </a>
            <a
              href="#how-it-works"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-400 rounded"
            >
              How It Works
            </a>
            <button
              type="button"
              onClick={() => onLaunchConsole('methodology')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-400 rounded"
            >
              Methodology
            </button>
            <a
              href="#limitations"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-400 rounded"
            >
              Limitations
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onLaunchConsole('overview')}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
            >
              Launch Safety Console
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="max-w-[1280px] mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-xs font-mono tracking-wider text-blue-400 mb-4">
                AI Urban Road-risk Analyzer · PoC 2027
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white leading-[1.08] text-balance max-w-xl">
                Don't wait for the crash. Detect the danger.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                AI-powered road-risk intelligence for two-wheelers, pedestrians and the roads they share.
              </p>
              <p className="mt-3 text-sm text-slate-400 leading-relaxed max-w-xl">
                Traditional systems react after collisions. AURA identifies converging trajectories, shrinking time-to-collision margins, and recurring conflict hotspots before crashes happen.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onLaunchConsole('overview')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
                >
                  <span>Launch Safety Console</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <a
                  href="#how-it-works"
                  className="inline-flex items-center px-5 py-3 text-sm font-medium text-slate-200 border border-white/15 hover:border-white/30 hover:bg-white/[0.04] rounded-md transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
                >
                  Explore How It Works
                </a>
              </div>

              <div className="mt-10 pt-6 border-t border-white/[0.08] grid grid-cols-3 gap-6 max-w-xl">
                <div>
                  <div className="text-xs text-slate-400">Protected Focus</div>
                  <div className="mt-1 text-sm font-semibold text-white">Two-Wheelers &amp; Pedestrians</div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Risk Scoring</div>
                  <div className="mt-1 text-sm font-semibold text-white tabular-nums">0–100 Deterministic</div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Field Benchmarks</div>
                  <div className="mt-1 text-sm font-semibold text-slate-200">Awaiting evaluation</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              <AuraVisionHeroPanel />
            </div>
          </div>
        </section>

        {/* Subtle Technology Architecture Strip */}
        <div className="border-t border-white/[0.07] bg-[#090C11]">
          <div className="max-w-[1280px] mx-auto px-6 py-4 flex flex-wrap items-center justify-center sm:justify-between gap-x-6 gap-y-2 text-[11px] font-mono tracking-[0.14em] text-slate-400">
            {TECH_STRIP_ITEMS.map((item, idx) => (
              <div key={item} className="flex items-center gap-6">
                <span>{item}</span>
                {idx < TECH_STRIP_ITEMS.length - 1 && (
                  <span className="hidden md:inline text-slate-700" aria-hidden="true">
                    ·
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Mechanism / Capabilities */}
        <section
          id="capabilities"
          className="border-t border-white/[0.08] bg-[#0E131B] py-20"
        >
          <div className="max-w-[1280px] mx-auto px-6">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                Turn road video into actionable safety intelligence.
              </h2>
              <p className="mt-3 text-slate-400 text-base leading-relaxed">
                Designed as a decision-support tool for municipal road-safety teams, traffic engineers, and smart-city operators—never automated enforcement.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="md:col-span-2 p-7 rounded-lg border border-white/[0.08] bg-[#111620]">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-blue-400">01. Multi-User Tracking &amp; Trajectory</span>
                  <Eye className="w-4 h-4 text-slate-400" aria-hidden="true" />
                </div>
                <h3 className="mt-3 font-display text-xl font-semibold text-white">
                  Detect vulnerable road-user interactions early
                </h3>
                <p className="mt-2 text-sm text-slate-300 leading-relaxed max-w-2xl">
                  Identifies pedestrians, two-wheelers, auto-rickshaws, bicycles, cars, and buses across frames, maintaining persistent object IDs and projecting short-horizon movement paths to flag converging trajectories before impact occurs.
                </p>
              </div>

              <div className="p-7 rounded-lg border border-white/[0.08] bg-[#111620]">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-blue-400">02. Explainable Scoring</span>
                  <Sliders className="w-4 h-4 text-slate-400" aria-hidden="true" />
                </div>
                <h3 className="mt-3 font-display text-xl font-semibold text-white">
                  Transparent 0–100 risk breakdown
                </h3>
                <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                  Every score decomposes cleanly into trajectory conflict, closing speed, spatial proximity, and Time-to-Collision margin—never a black-box alert.
                </p>
              </div>

              <div className="p-7 rounded-lg border border-white/[0.08] bg-[#111620]">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-blue-400">03. Hotspot Intelligence</span>
                  <Compass className="w-4 h-4 text-slate-400" aria-hidden="true" />
                </div>
                <h3 className="mt-3 font-display text-xl font-semibold text-white">
                  Prioritize high-risk corridors
                </h3>
                <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                  Aggregates near-miss clusters by junction, peak-hour window, and dominant road-user pair so teams know where field inspections matter most.
                </p>
              </div>

              <div className="md:col-span-2 p-7 rounded-lg border border-white/[0.08] bg-[#111620]">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-blue-400">04. Engineering Interventions</span>
                  <ShieldCheck className="w-4 h-4 text-slate-400" aria-hidden="true" />
                </div>
                <h3 className="mt-3 font-display text-xl font-semibold text-white">
                  See what happened, why it was risky, and where intervention may help
                </h3>
                <p className="mt-2 text-sm text-slate-300 leading-relaxed max-w-2xl">
                  Pairs deterministic risk telemetry with AI-generated human briefings to recommend concrete infrastructure improvements such as raised crosswalks, curb sightline clearing, and signal timing adjustments.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works Pipeline */}
        <section id="how-it-works" className="border-t border-white/[0.08] py-20">
          <div className="max-w-[1280px] mx-auto px-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                  From raw road footage to proactive intervention
                </h2>
                <p className="mt-2 text-sm text-slate-400 max-w-2xl">
                  A structured seven-stage pipeline separating deterministic spatial risk math from natural-language safety briefings.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onLaunchConsole('live-analysis')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 rounded-md transition-colors whitespace-nowrap self-start cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
              >
                <span>Try Live Analysis Demo</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  step: '01',
                  title: 'Detection & Tracking',
                  body: 'Identifies road users and maintains persistent IDs (PED-17, 2W-24) across consecutive video frames.',
                },
                {
                  step: '02',
                  title: 'Trajectory Projection',
                  body: 'Estimates instantaneous velocity vectors and projects short-horizon paths onto a calibrated road plane.',
                },
                {
                  step: '03',
                  title: 'Deterministic Risk Engine',
                  body: 'Computes closest-point-of-approach separation, closing speed, and TTC-style buffer using configurable thresholds.',
                },
                {
                  step: '04',
                  title: 'Safety Event & Insight',
                  body: 'Logs structured events with timelines, factor breakdowns, and civil-engineering intervention briefs.',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="p-6 rounded-lg border border-white/[0.08] bg-[#111620]"
                >
                  <div className="font-mono text-xs text-slate-400">{item.step}</div>
                  <h3 className="mt-2 font-display text-base font-semibold text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-400 leading-relaxed">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Honest Limitations */}
        <section id="limitations" className="border-t border-white/[0.08] bg-[#0E131B] py-16">
          <div className="max-w-[1280px] mx-auto px-6 grid grid-cols-1 lg:grid-cols-2 gap-10">
            <div>
              <h2 className="font-display text-xl font-semibold text-white">
                Built with responsible boundaries
              </h2>
              <p className="mt-2 text-sm text-slate-400 leading-relaxed">
                AURA is a safety intelligence proof of concept built for the Road Safety Innovation Challenge and Hackathon 2027. Demo scenarios use deterministic PoC telemetry and are explicitly separated from real municipal camera datasets.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
              <div>
                <div className="font-semibold text-white mb-2">What AURA supports</div>
                <ul className="space-y-1.5 text-slate-400">
                  <li>Road-user classification &amp; ID tracking</li>
                  <li>Trajectory conflict &amp; TTC risk signals</li>
                  <li>Explainable 0–100 PoC scoring</li>
                  <li>Event logging &amp; corridor prioritization</li>
                </ul>
              </div>
              <div>
                <div className="font-semibold text-white mb-2">What AURA never claims</div>
                <ul className="space-y-1.5 text-slate-400">
                  <li>Perfect collision prediction</li>
                  <li>Exact physical speed without calibration</li>
                  <li>Automated traffic enforcement</li>
                  <li>Replacement of human safety engineers</li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.08] py-6">
        <div className="max-w-[1280px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>AURA · AI Urban Road-risk Analyzer</span>
          <span>Road Safety Innovation Challenge &amp; Hackathon 2027</span>
        </div>
      </footer>
    </div>
  );
}
