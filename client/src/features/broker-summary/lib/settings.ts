import type { Availability } from '@cashctrl/types';

import { isAvailability } from '@/lib/availability';
import { safeStorage } from '@/lib/safeStorage';

export interface BrokerSettings {
  name: string;
  /** Comptes écartés : un nouveau compte est donc inclus par défaut. */
  excludedAccounts: number[];
  /** Disponibilités propres à la synthèse, par id de compte ; sinon celle du type de compte. */
  savingsKinds: Record<string, Availability>;
  /** Clés de ligne (id de sous-catégorie, 0 = non catégorisé). */
  incomeLines: number[];
  /** Choix explicites par clé de ligne ; sinon la règle par défaut selon le nom (voir calc.ts). */
  replacedLines: Record<string, boolean>;
  savingsPlanLines: Record<string, boolean>;
  expenseLines: number[];
  /** Faux tant que les charges n'ont pas été choisies : le loyer est alors retenu d'office. */
  expenseChosen: boolean;
  endingLines: number[];
  /** Montants conservés en texte, tels que saisis. */
  payslipNet: string;
  payslipMonths: string;
  /** Primes et part variable brutes sur un an, en plus du net mensuel. */
  payslipVariableGross: string;
  taxYear: string;
  taxSalaries: string;
  taxRfr: string;
  /** Assurance emprunteur mensuelle par id de compte-prêt. */
  loanInsurance: Record<string, string>;
  notes: string;
}

export const DEFAULT_SETTINGS: BrokerSettings = {
  name: '',
  excludedAccounts: [],
  savingsKinds: {},
  incomeLines: [],
  replacedLines: {},
  savingsPlanLines: {},
  expenseLines: [],
  expenseChosen: false,
  endingLines: [],
  payslipNet: '',
  payslipMonths: '12',
  payslipVariableGross: '',
  taxYear: '',
  taxSalaries: '',
  taxRfr: '',
  loanInsurance: {},
  notes: '',
};

export const storageKey = (userId: number) => `cashctrl.brokerSummary.${userId}`;

const AMOUNT_RE = /^\d*(?:\.\d*)?$/;

export const isYearInput = (v: string): boolean => /^\d{0,4}$/.test(v);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown, fallback: string): string {
  return typeof v === 'string' ? v : fallback;
}

function amountStr(v: unknown, fallback: string): string {
  return typeof v === 'string' && AMOUNT_RE.test(v) ? v : fallback;
}

function intList(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((n): n is number => Number.isInteger(n) && n >= 0))];
}

function kinds(v: unknown): Record<string, Availability> {
  const out: Record<string, Availability> = {};
  if (!isRecord(v)) return out;
  for (const [id, kind] of Object.entries(v)) {
    if (isAvailability(kind)) out[id] = kind;
  }
  return out;
}

function flagMap(v: unknown): Record<string, boolean> {
  if (!isRecord(v)) return {};
  return Object.fromEntries(
    Object.entries(v).filter((e): e is [string, boolean] => typeof e[1] === 'boolean'),
  );
}

function amountMap(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!isRecord(v)) return out;
  for (const [id, amount] of Object.entries(v)) {
    if (typeof amount === 'string' && AMOUNT_RE.test(amount)) out[id] = amount;
  }
  return out;
}

/** Valide champ par champ une valeur inconnue : tout champ invalide retombe sur son défaut. */
export function sanitizeSettings(raw: unknown): BrokerSettings {
  if (!isRecord(raw)) return { ...DEFAULT_SETTINGS };
  const d = DEFAULT_SETTINGS;
  const expenseLines = intList(raw.expenseLines);
  // Anciens réglages : liste des lignes marquées « Salaire ».
  const legacyReplaced = Object.fromEntries(intList(raw.salaryLines).map((id) => [id, true]));
  return {
    name: str(raw.name, d.name),
    excludedAccounts: intList(raw.excludedAccounts),
    savingsKinds: kinds(raw.savingsKinds),
    incomeLines: intList(raw.incomeLines),
    replacedLines: { ...legacyReplaced, ...flagMap(raw.replacedLines) },
    savingsPlanLines: flagMap(raw.savingsPlanLines),
    expenseLines,
    expenseChosen: raw.expenseChosen === true || expenseLines.length > 0,
    endingLines: intList(raw.endingLines),
    payslipNet: amountStr(raw.payslipNet, d.payslipNet),
    payslipMonths: amountStr(raw.payslipMonths, d.payslipMonths),
    payslipVariableGross: amountStr(raw.payslipVariableGross, d.payslipVariableGross),
    taxYear: typeof raw.taxYear === 'string' && isYearInput(raw.taxYear) ? raw.taxYear : d.taxYear,
    taxSalaries: amountStr(raw.taxSalaries, d.taxSalaries),
    taxRfr: amountStr(raw.taxRfr, d.taxRfr),
    loanInsurance: amountMap(raw.loanInsurance),
    notes: str(raw.notes, d.notes),
  };
}

export function loadSettings(userId: number): BrokerSettings {
  const raw = safeStorage.getItem(storageKey(userId));
  if (raw === null) return { ...DEFAULT_SETTINGS };
  try {
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(userId: number, settings: BrokerSettings): void {
  safeStorage.setItem(storageKey(userId), JSON.stringify(settings));
}

export function clearSettings(userId: number): void {
  safeStorage.removeItem(storageKey(userId));
}
