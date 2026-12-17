import { AlertOctagon, AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import type { RiskLevel } from '../types/aura.ts';

interface RiskIndicatorProps {
  level: RiskLevel;
  score?: number;
  compact?: boolean;
}

const RISK_META: Record<
  RiskLevel,
  {
    label: string;
    textClass: string;
    iconClass: string;
    barClass: string;
  }
> = {
  LOW: {
    label: 'LOW',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    iconClass: 'text-emerald-600 dark:text-emerald-400',
    barClass: 'bg-emerald-500',
  },
  MODERATE: {
    label: 'MODERATE',
    textClass: 'text-amber-700 dark:text-amber-400',
    iconClass: 'text-amber-600 dark:text-amber-400',
    barClass: 'bg-amber-500',
  },
  HIGH: {
    label: 'HIGH',
    textClass: 'text-orange-700 dark:text-orange-400',
    iconClass: 'text-orange-600 dark:text-orange-400',
    barClass: 'bg-orange-500',
  },
  CRITICAL: {
    label: 'CRITICAL',
    textClass: 'text-red-700 dark:text-red-400',
    iconClass: 'text-red-600 dark:text-red-400',
    barClass: 'bg-red-500',
  },
};

export function getRiskTextColor(level: RiskLevel): string {
  return RISK_META[level].textClass;
}

export function getRiskBarColor(level: RiskLevel): string {
  return RISK_META[level].barClass;
}

export function RiskIndicator({ level, score, compact = false }: RiskIndicatorProps) {
  const meta = RISK_META[level];
  const Icon =
    level === 'CRITICAL'
      ? AlertOctagon
      : level === 'HIGH'
        ? ShieldAlert
        : level === 'MODERATE'
          ? AlertTriangle
          : CheckCircle2;

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-xs font-semibold tracking-wide whitespace-nowrap ${meta.textClass}`}
      aria-label={`Risk classification: ${meta.label}${score !== undefined ? `, score ${score} of 100` : ''}`}
    >
      <Icon className={`w-3.5 h-3.5 shrink-0 ${meta.iconClass}`} aria-hidden="true" />
      <span>{meta.label}</span>
      {!compact && score !== undefined && (
        <>
          <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="tabular-nums">{score}/100</span>
        </>
      )}
    </span>
  );
}
