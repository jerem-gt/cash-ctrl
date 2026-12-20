import type { Account, BrokerSummary } from '@cashctrl/types';

import { parseOptionalAmount } from '@/lib/amountInput';
import { isRealDate, today } from '@/lib/dateUtils';

import { isSavingsPlanLine, lineKey, sum } from './calc';
import type { BrokerSettings } from './settings';

// Une année proposée de plus : en janvier, l'année en cours est encore vide.
const HISTORY_YEARS = 4;
const PRINTED_YEARS = 3;
const FIRST_CAREER_YEAR = 1940;

export interface HistoryRow {
  year: string;
  variable: number | null;
  /** Montants versés pour une période travaillée incomplète. */
  isProrated: boolean;
  savingsPlan: number | null;
}

/** Année en cours et les trois précédentes, de la plus ancienne à la plus récente. */
export function historyYears(now = today()): string[] {
  const current = Number(now.slice(0, 4));
  return Array.from({ length: HISTORY_YEARS }, (_, i) => String(current - HISTORY_YEARS + 1 + i));
}

/** Épargne salariale encaissée dans l'année, sauf ligne proposée mais décochée ; null sans transaction. */
export function recordedSavingsPlan(
  summary: BrokerSummary,
  s: BrokerSettings,
  year: string,
): number | null {
  const unchecked = new Set(
    summary.income.map(lineKey).filter((key) => !s.incomeLines.includes(key)),
  );
  const total = sum(
    summary.income_history
      .filter((h) => h.year === year && isSavingsPlanLine(h, s) && !unchecked.has(lineKey(h)))
      .map((h) => h.total),
  );
  return total > 0 ? total : null;
}

/** Date d'arrivée, si elle explique chaque prorata : l'année même ou la précédente, le variable étant versé après coup ; sinon vide. */
export function prorataStart(rows: HistoryRow[], jobSince: string): string {
  if (!isRealDate(jobSince) || jobSince > today()) return '';
  const arrival = Number(jobSince.slice(0, 4));
  const prorated = rows.filter((row) => row.isProrated);
  const isExplained = prorated.every((row) => [arrival, arrival + 1].includes(Number(row.year)));
  return prorated.length > 0 && isExplained ? jobSince : '';
}

export function historyRow(summary: BrokerSummary, s: BrokerSettings, year: string): HistoryRow {
  return {
    year,
    variable: parseOptionalAmount(s.variableHistory[year] ?? ''),
    isProrated: s.proratedYears.includes(year),
    savingsPlan:
      parseOptionalAmount(s.savingsPlanHistory[year] ?? '') ??
      recordedSavingsPlan(summary, s, year),
  };
}

export const hasAmount = (row: HistoryRow): boolean =>
  row.variable !== null || row.savingsPlan !== null;

/** Trois dernières années où un montant est connu ; une saisie, même nulle, prime sur les transactions. */
export function buildHistory(summary: BrokerSummary, s: BrokerSettings): HistoryRow[] {
  return historyYears()
    .map((year) => historyRow(summary, s, year))
    .filter(hasAmount)
    .slice(-PRINTED_YEARS);
}

/** Par mois : revenus hors épargne salariale, moins dépenses et échéances payées ; null sans historique. */
export function savingsCapacity(summary: BrokerSummary, s: BrokerSettings): number | null {
  if (summary.months === 0) return null;
  const income = summary.income.filter((l) => !isSavingsPlanLine(l, s));
  const spent = sum(summary.expense.map((l) => l.total)) + summary.loan_payments;
  return (sum(income.map((l) => l.total)) - spent) / summary.months;
}

/** Années d'expérience depuis l'année saisie ; null si elle est incomplète, future ou absurde. */
export function careerYears(since: string, now = today()): number | null {
  const start = Number(since);
  const years = Number(now.slice(0, 4)) - start;
  return start >= FIRST_CAREER_YEAR && years > 0 ? years : null;
}

/** PER individuel, par son enveloppe ou son nom ; les plans d'entreprise (PERCOL, PERECO) sont écartés. */
export function isRetirementPlan(a: Account): boolean {
  const labels = [a.name, a.type];
  if (labels.some((label) => /\bPERE?CO/i.test(label))) return false;
  return a.envelope_type === 'per' || labels.some((label) => /\bPER\b/.test(label));
}
