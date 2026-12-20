import type { Availability } from '@cashctrl/types';

import { isAmountInput, isCountInput, isRecord } from '@/lib/amountInput';
import { isAvailability } from '@/lib/availability';
import { isRealDate } from '@/lib/dateUtils';
import { safeStorage } from '@/lib/safeStorage';

export const FAMILY_STATUSES = [
  'single',
  'cohabiting',
  'civil_union',
  'married',
  'divorced',
  'widowed',
] as const;
export type FamilyStatus = (typeof FAMILY_STATUSES)[number];

export const CONTRACTS = [
  'permanent',
  'probation',
  'fixed_term',
  'civil_servant',
  'self_employed',
  'other',
] as const;
export type Contract = (typeof CONTRACTS)[number];

export const PROJECT_TYPES = ['main_home', 'second_home', 'rental'] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export interface BrokerSettings {
  name: string;
  phone: string;
  email: string;
  /** aaaa-mm-jj ; seul l'âge figure dans le document. */
  birthDate: string;
  familyStatus: FamilyStatus | '';
  children: string;
  job: string;
  employer: string;
  contract: Contract | '';
  /** aaaa-mm-jj ; imprimé au mois près. */
  jobSince: string;
  /** Année d'entrée dans le métier. */
  careerSince: string;
  mainBank: string;
  firstTimeBuyer: boolean;
  projectType: ProjectType | '';
  projectLocation: string;
  /** Bas de la fourchette, facultatif. */
  projectSurfaceMin: string;
  projectSurface: string;
  /** Bas de la fourchette ; les calculs se font sur projectPrice. */
  projectPriceMin: string;
  projectPrice: string;
  projectWorks: string;
  projectNotaryFees: string;
  projectDownPayment: string;
  projectDownPaymentSource: string;
  projectYears: string;
  /** Taux annuels en %, hors assurance puis assurance sur le capital initial. */
  projectRate: string;
  projectInsuranceRate: string;
  projectTimeline: string;
  /** Comptes écartés : un nouveau compte est donc inclus par défaut. */
  excludedAccounts: number[];
  /** Disponibilités propres à la synthèse, par id de compte ; sinon celle du type de compte. */
  savingsKinds: Record<string, Availability>;
  /** Taux annuel en %, par id de compte : PEL et CEL seulement. */
  accountRates: Record<string, string>;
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
  /** Variable brut et épargne salariale versés, par année. */
  variableHistory: Record<string, string>;
  savingsPlanHistory: Record<string, string>;
  /** Années dont le variable couvre une période incomplète. */
  proratedYears: string[];
  taxYear: string;
  taxSalaries: string;
  taxRfr: string;
  /** Assurance emprunteur mensuelle par id de compte-prêt. */
  loanInsurance: Record<string, string>;
  showSavingsCapacity: boolean;
  notes: string;
}

export const DEFAULT_SETTINGS: BrokerSettings = {
  name: '',
  phone: '',
  email: '',
  birthDate: '',
  familyStatus: '',
  children: '',
  job: '',
  employer: '',
  contract: '',
  jobSince: '',
  careerSince: '',
  mainBank: '',
  firstTimeBuyer: false,
  projectType: '',
  projectLocation: '',
  projectSurfaceMin: '',
  projectSurface: '',
  projectPriceMin: '',
  projectPrice: '',
  projectWorks: '',
  projectNotaryFees: '',
  projectDownPayment: '',
  projectDownPaymentSource: '',
  projectYears: '',
  projectRate: '',
  projectInsuranceRate: '',
  projectTimeline: '',
  excludedAccounts: [],
  savingsKinds: {},
  accountRates: {},
  incomeLines: [],
  replacedLines: {},
  savingsPlanLines: {},
  expenseLines: [],
  expenseChosen: false,
  endingLines: [],
  payslipNet: '',
  payslipMonths: '12',
  payslipVariableGross: '',
  variableHistory: {},
  savingsPlanHistory: {},
  proratedYears: [],
  taxYear: '',
  taxSalaries: '',
  taxRfr: '',
  loanInsurance: {},
  showSavingsCapacity: false,
  notes: '',
};

export const storageKey = (userId: number) => `cashctrl.brokerSummary.${userId}`;

export const isYearInput = (v: string): boolean => /^\d{0,4}$/.test(v);

function str(v: unknown, fallback: string): string {
  return typeof v === 'string' ? v : fallback;
}

function amountStr(v: unknown, fallback: string): string {
  return isAmountInput(v) ? v : fallback;
}

function countStr(v: unknown): string {
  return isCountInput(v) ? v : '';
}

function yearStr(v: unknown): string {
  return typeof v === 'string' && isYearInput(v) ? v : '';
}

function dateStr(v: unknown): string {
  return typeof v === 'string' && isRealDate(v) ? v : '';
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[]): T | '' {
  return allowed.find((a) => a === v) ?? '';
}

function intList(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((n): n is number => Number.isInteger(n) && n >= 0))];
}

function yearList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.map(yearStr).filter((y) => y.length === 4))];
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
    if (isAmountInput(amount)) out[id] = amount;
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
    phone: str(raw.phone, d.phone),
    email: str(raw.email, d.email),
    birthDate: dateStr(raw.birthDate),
    familyStatus: oneOf(raw.familyStatus, FAMILY_STATUSES),
    children: countStr(raw.children),
    job: str(raw.job, d.job),
    employer: str(raw.employer, d.employer),
    contract: oneOf(raw.contract, CONTRACTS),
    jobSince: dateStr(raw.jobSince),
    careerSince: yearStr(raw.careerSince),
    mainBank: str(raw.mainBank, d.mainBank),
    firstTimeBuyer: raw.firstTimeBuyer === true,
    projectType: oneOf(raw.projectType, PROJECT_TYPES),
    projectLocation: str(raw.projectLocation, d.projectLocation),
    projectSurfaceMin: amountStr(raw.projectSurfaceMin, d.projectSurfaceMin),
    projectSurface: amountStr(raw.projectSurface, d.projectSurface),
    projectPriceMin: amountStr(raw.projectPriceMin, d.projectPriceMin),
    projectPrice: amountStr(raw.projectPrice, d.projectPrice),
    projectWorks: amountStr(raw.projectWorks, d.projectWorks),
    projectNotaryFees: amountStr(raw.projectNotaryFees, d.projectNotaryFees),
    projectDownPayment: amountStr(raw.projectDownPayment, d.projectDownPayment),
    projectDownPaymentSource: str(raw.projectDownPaymentSource, d.projectDownPaymentSource),
    projectYears: countStr(raw.projectYears),
    projectRate: amountStr(raw.projectRate, d.projectRate),
    projectInsuranceRate: amountStr(raw.projectInsuranceRate, d.projectInsuranceRate),
    projectTimeline: str(raw.projectTimeline, d.projectTimeline),
    excludedAccounts: intList(raw.excludedAccounts),
    savingsKinds: kinds(raw.savingsKinds),
    accountRates: amountMap(raw.accountRates),
    incomeLines: intList(raw.incomeLines),
    replacedLines: { ...legacyReplaced, ...flagMap(raw.replacedLines) },
    savingsPlanLines: flagMap(raw.savingsPlanLines),
    expenseLines,
    expenseChosen: raw.expenseChosen === true || expenseLines.length > 0,
    endingLines: intList(raw.endingLines),
    payslipNet: amountStr(raw.payslipNet, d.payslipNet),
    payslipMonths: amountStr(raw.payslipMonths, d.payslipMonths),
    payslipVariableGross: amountStr(raw.payslipVariableGross, d.payslipVariableGross),
    variableHistory: amountMap(raw.variableHistory),
    savingsPlanHistory: amountMap(raw.savingsPlanHistory),
    proratedYears: yearList(raw.proratedYears).filter(
      (year) => (amountMap(raw.variableHistory)[year] ?? '') !== '',
    ),
    taxYear: yearStr(raw.taxYear),
    taxSalaries: amountStr(raw.taxSalaries, d.taxSalaries),
    taxRfr: amountStr(raw.taxRfr, d.taxRfr),
    loanInsurance: amountMap(raw.loanInsurance),
    showSavingsCapacity: raw.showSavingsCapacity === true,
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

const withoutBlanks = (map: Record<string, string>) =>
  Object.entries(map)
    .filter(([, value]) => value !== '')
    .toSorted(([a], [b]) => a.localeCompare(b));

/** Égalité des choix : ni l'ordre des lignes cochées ni un montant vidé ne comptent. */
export function isSameSettings(a: BrokerSettings, b: BrokerSettings): boolean {
  const canonical = (s: BrokerSettings) =>
    JSON.stringify({
      ...s,
      excludedAccounts: s.excludedAccounts.toSorted((x, y) => x - y),
      incomeLines: s.incomeLines.toSorted((x, y) => x - y),
      expenseLines: s.expenseLines.toSorted((x, y) => x - y),
      endingLines: s.endingLines.toSorted((x, y) => x - y),
      proratedYears: s.proratedYears.toSorted((x, y) => x.localeCompare(y)),
      loanInsurance: withoutBlanks(s.loanInsurance),
      accountRates: withoutBlanks(s.accountRates),
      variableHistory: withoutBlanks(s.variableHistory),
      savingsPlanHistory: withoutBlanks(s.savingsPlanHistory),
    });
  return canonical(a) === canonical(b);
}

/** Faux si le navigateur a refusé l'écriture. */
export function saveSettings(userId: number, settings: BrokerSettings): boolean {
  return safeStorage.setItem(storageKey(userId), JSON.stringify(settings));
}

export function clearSettings(userId: number): void {
  safeStorage.removeItem(storageKey(userId));
}
