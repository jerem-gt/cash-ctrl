import type { Account, BrokerSummary } from '@cashctrl/types';

import { today } from '@/lib/dateUtils';

import { isSavingsPlanLine, lineKey, parseAmount } from './calc';
import type { BrokerSettings } from './settings';

const HISTORY_YEARS = 3;
const FIRST_CAREER_YEAR = 1940;

export interface HistoryRow {
  year: string;
  variable: number | null;
  savingsPlan: number | null;
}

/** Année en cours et les deux précédentes, de la plus ancienne à la plus récente. */
export function historyYears(now = today()): string[] {
  const current = Number(now.slice(0, 4));
  return Array.from({ length: HISTORY_YEARS }, (_, i) => String(current - HISTORY_YEARS + 1 + i));
}

/** Participation et intéressement retenus et encaissés dans l'année ; null sans transaction. */
export function recordedSavingsPlan(
  summary: BrokerSummary,
  s: BrokerSettings,
  year: string,
): number | null {
  const keys = new Set(
    summary.income
      .filter((l) => s.incomeLines.includes(lineKey(l)) && isSavingsPlanLine(l, s))
      .map(lineKey),
  );
  const total = summary.income_history
    .filter((h) => h.year === year && keys.has(h.subcategory_id ?? 0))
    .reduce((acc, h) => acc + h.total, 0);
  return total > 0 ? total : null;
}

/** Années où au moins un montant est connu ; une saisie prime sur les transactions. */
export function buildHistory(summary: BrokerSummary, s: BrokerSettings): HistoryRow[] {
  return historyYears()
    .map((year) => ({
      year,
      variable: parseAmount(s.variableHistory[year] ?? ''),
      savingsPlan:
        parseAmount(s.savingsPlanHistory[year] ?? '') ?? recordedSavingsPlan(summary, s, year),
    }))
    .filter((row) => row.variable !== null || row.savingsPlan !== null);
}

/** Revenus moins dépenses et mensualités de crédit, par mois ; null sans historique. */
export function savingsCapacity(summary: BrokerSummary): number | null {
  if (summary.months === 0) return null;
  const sum = (values: number[]) => values.reduce((acc, v) => acc + v, 0);
  const balance =
    sum(summary.income.map((l) => l.total)) - sum(summary.expense.map((l) => l.total));
  return balance / summary.months - sum(summary.loans.map((l) => l.monthly_payment));
}

/** Années d'expérience depuis l'année saisie ; null si elle est incomplète, future ou absurde. */
export function careerYears(since: string, now = today()): number | null {
  const start = Number(since);
  const years = Number(now.slice(0, 4)) - start;
  return start >= FIRST_CAREER_YEAR && years > 0 ? years : null;
}

/** PER individuel ou non, sans confondre avec PERCOL ni avec le mot « per ». */
export const isRetirementPlan = (a: Account): boolean =>
  [a.name, a.type].some((label) => /\bPER\b/.test(label));
