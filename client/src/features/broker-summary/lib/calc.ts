import type {
  Account,
  Availability,
  BrokerSummary,
  BrokerSummaryLine,
  BrokerSummaryLoan,
} from '@cashctrl/types';

import { accountDisplayBalance } from '@/lib/account';

import type { BrokerSettings } from './settings';

/** Ce qui identifie une ligne, sur la période comme dans l'historique par année. */
type LineId = Pick<BrokerSummaryLine, 'subcategory_id' | 'subcategory'>;

/** Clé stable d'une ligne : id de sous-catégorie, 0 pour « non catégorisé ». */
export const lineKey = (line: Pick<LineId, 'subcategory_id'>): number => line.subcategory_id ?? 0;

export const lineName = (line: BrokerSummaryLine, fallback: string): string =>
  line.subcategory === '' ? fallback : line.subcategory;

const RENT_RE = /^(?:loyers?|rent)$/i;
const SALARY_RE = /^(?:salaires?|r[ée]mun[ée]rations?|salary|wages?|paies?|traitements?)\b/i;
// « Prime d'activité » est une aide sociale, pas une part du salaire.
const BONUS_RE = /^(?:primes?(?!\s+d['’ ]?activit)|bonus|variables?|part variable)\b/i;
const SAVINGS_PLAN_RE = /^(?:participation|int[ée]ressement|profit sharing)\b/i;

export const isRentLine = (line: BrokerSummaryLine): boolean =>
  RENT_RE.test(line.subcategory.trim());

export const isSalaryLine = (line: BrokerSummaryLine): boolean =>
  SALARY_RE.test(line.subcategory.trim());

const isBonusLine = (line: BrokerSummaryLine): boolean => BONUS_RE.test(line.subcategory.trim());

/** Résidence principale ou type non précisé : met fin au loyer et débloque l'épargne salariale. */
export const isMainHomePurchase = (s: BrokerSettings): boolean =>
  s.projectType === '' || s.projectType === 'main_home';

/** Charges jamais choisies : retient le loyer, marqué « S'arrête » si l'achat y met fin. */
export function withDefaultExpenses(s: BrokerSettings, summary: BrokerSummary): BrokerSettings {
  if (s.expenseChosen) return s;
  const rent = summary.expense.filter(isRentLine).map(lineKey);
  return { ...s, expenseLines: rent, endingLines: isMainHomePurchase(s) ? rent : [] };
}

/** Montant saisi → nombre strictement positif, sinon null. */
export function parseAmount(raw: string): number | null {
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function monthlyAverage(total: number, months: number): number {
  return months > 0 ? total / months : 0;
}

export type IncomeSource =
  | { type: 'payslip' }
  | { type: 'variable'; annualGross: number }
  | { type: 'tax'; year: string }
  | { type: 'cashed'; months: number };

export interface IncomeRow {
  id: string;
  /** null pour le salaire issu du bulletin ou de l'avis d'imposition. */
  line: BrokerSummaryLine | null;
  isSalary: boolean;
  monthly: number;
  source: IncomeSource;
}

export interface SavingsPlanRow {
  line: BrokerSummaryLine;
  /** Versement annuel unique : total de la période, sans moyenne. */
  annual: number;
}

export interface ExpenseRow {
  line: BrokerSummaryLine;
  monthly: number;
  /** Nombre de mois de la moyenne. */
  months: number;
  endsWithProject: boolean;
}

export interface LoanRow {
  loan: BrokerSummaryLoan;
  insurance: number;
}

export interface SavingsRow {
  account: Account;
  amount: number;
  kind: Availability;
}

export interface BrokerComputation {
  incomeRows: IncomeRow[];
  incomeTotal: number;
  /** Revenus versés sur l'épargne salariale, hors de incomeTotal. */
  savingsPlanRows: SavingsPlanRow[];
  expenseRows: ExpenseRow[];
  loanRows: LoanRow[];
  /** Mensualités + assurances + charges qui ne s'arrêtent pas avec le projet. */
  monthlyCommitments: number;
  /** null quand les revenus sont nuls. */
  debtRatio: number | null;
  /** Charges retenues qui prennent fin avec l'achat, loyer compris. */
  endingTotal: number;
  /** Loyer retenu, qu'il prenne fin ou non. */
  rentTotal: number;
  /** Charges qui prennent fin avec l'achat, hors loyer. */
  otherEndingTotal: number;
  /** Revenus moins toutes les charges actuelles, loyer compris ; null sans revenus. */
  remainingIncome: number | null;
  /** Mensualité, assurance comprise, qui porte l'endettement à MAX_DEBT_RATIO ; null sans revenus. */
  affordablePayment: number | null;
  /** Même mensualité sans primes ni part variable ; null si aucun revenu variable n'est retenu. */
  affordableWithoutVariable: number | null;
  savings: SavingsRow[];
  /** Comptes inclus sans disponibilité : le document reste incomplet tant qu'il y en a. */
  withoutAvailability: Account[];
  available: SavingsRow[];
  homePurchase: SavingsRow[];
  locked: SavingsRow[];
  availableTotal: number;
  homePurchaseTotal: number;
  lockedTotal: number;
  savingsTotal: number;
  remainingPrincipalTotal: number;
  netWorth: number;
  doubleCountRisk: boolean;
  /** Comptes-prêt encore dus mais sans échéancier exploitable : absents du document. */
  loansWithoutSchedule: Account[];
}

function payslipMonthly(s: BrokerSettings): number | null {
  const net = parseAmount(s.payslipNet);
  if (net === null) return null;
  const months = parseAmount(s.payslipMonths) ?? 12;
  return (net * months) / 12;
}

function taxMonthly(s: BrokerSettings): number | null {
  const salaries = parseAmount(s.taxSalaries);
  return salaries === null ? null : salaries / 12;
}

/** Part nette avant impôt estimée d'une prime brute, après cotisations salariales. */
export const VARIABLE_NET_RATE = 0.8;

/** Plafond d'endettement usuel des banques, assurance comprise. */
export const MAX_DEBT_RATIO = 0.35;

/** Saisie qui remplace le salaire encaissé : le bulletin prime sur l'avis d'imposition. */
export function enteredSalarySource(s: BrokerSettings): 'payslip' | 'tax' | null {
  if (payslipMonthly(s) !== null) return 'payslip';
  return taxMonthly(s) === null ? null : 'tax';
}

/** Versé sur l'épargne salariale : montré à part, hors du total des revenus. */
export function isSavingsPlanLine(line: LineId, s: BrokerSettings): boolean {
  return s.savingsPlanLines[String(lineKey(line))] ?? SAVINGS_PLAN_RE.test(line.subcategory.trim());
}

/** Le salaire est toujours compris dans la saisie ; une prime, si le variable ou l'avis la couvre. */
function isCoveredByEntry(line: BrokerSummaryLine, s: BrokerSettings): boolean {
  const source = enteredSalarySource(s);
  if (source === null) return false;
  if (isSalaryLine(line)) return true;
  return isBonusLine(line) && (source === 'tax' || parseAmount(s.payslipVariableGross) !== null);
}

/** Revenu encaissé écarté au profit du bulletin ou de l'avis ; sans saisie, aucun ne l'est. */
export function isReplacedLine(line: BrokerSummaryLine, s: BrokerSettings): boolean {
  if (enteredSalarySource(s) === null || isSavingsPlanLine(line, s)) return false;
  return s.replacedLines[String(lineKey(line))] ?? isCoveredByEntry(line, s);
}

/** Variable saisi ou ligne encaissée reconnue comme prime. */
export const isVariableRow = (row: IncomeRow): boolean =>
  row.source.type === 'variable' || (row.line !== null && isBonusLine(row.line));

function selectedLines(lines: BrokerSummaryLine[], keys: number[]): BrokerSummaryLine[] {
  const set = new Set(keys);
  return lines.filter((l) => set.has(lineKey(l)));
}

/** Bulletin, sinon avis d'imposition, sinon encaissé : le premier remplace les suivants. */
function buildIncomeRows(summary: BrokerSummary, s: BrokerSettings): IncomeRow[] {
  const rows: IncomeRow[] = [];

  const payslip = payslipMonthly(s);
  const tax = taxMonthly(s);
  if (payslip !== null) {
    rows.push({
      id: 'salary-payslip',
      line: null,
      isSalary: true,
      monthly: payslip,
      source: { type: 'payslip' },
    });
    // L'avis d'imposition comprend déjà le variable : il ne s'ajoute qu'au bulletin.
    const variable = parseAmount(s.payslipVariableGross);
    if (variable !== null) {
      rows.push({
        id: 'salary-variable',
        line: null,
        isSalary: true,
        monthly: (variable * VARIABLE_NET_RATE) / 12,
        source: { type: 'variable', annualGross: variable },
      });
    }
  } else if (tax !== null) {
    rows.push({
      id: 'salary-tax',
      line: null,
      isSalary: true,
      monthly: tax,
      source: { type: 'tax', year: s.taxYear },
    });
  }

  for (const line of selectedLines(summary.income, s.incomeLines)) {
    if (isSavingsPlanLine(line, s) || isReplacedLine(line, s)) continue;
    rows.push({
      id: `line-${lineKey(line)}`,
      line,
      isSalary: isSalaryLine(line) || isBonusLine(line),
      monthly: monthlyAverage(line.total, summary.months),
      source: { type: 'cashed', months: summary.months },
    });
  }
  return rows;
}

function isDoubleCountRisk(summary: BrokerSummary, s: BrokerSettings): boolean {
  if (enteredSalarySource(s) === null) return false;
  const retained = selectedLines(summary.income, s.incomeLines).filter(
    (l) => !isSavingsPlanLine(l, s),
  );
  if (retained.length === 0) return false;
  const counted = retained.filter((l) => !isReplacedLine(l, s));
  return counted.length === retained.length || counted.some((l) => isCoveredByEntry(l, s));
}

/** Comptes proposés dans les réglages : ouverts et hors comptes-prêt. */
export function selectableAccounts(accounts: Account[]): Account[] {
  return accounts.filter((a) => !a.closed_at && a.envelope_type !== 'loan');
}

/** null : disponibilité à renseigner, aucune valeur n'est supposée. */
export function savingsKindOf(account: Account, s: BrokerSettings): Availability | null {
  return s.savingsKinds[String(account.id)] ?? account.availability;
}

function buildSavings(
  accounts: Account[],
  s: BrokerSettings,
): { savings: SavingsRow[]; withoutAvailability: Account[] } {
  const excluded = new Set(s.excludedAccounts);
  const savings: SavingsRow[] = [];
  const withoutAvailability: Account[] = [];
  for (const account of selectableAccounts(accounts)) {
    if (excluded.has(account.id)) continue;
    const kind = savingsKindOf(account, s);
    if (kind === null) withoutAvailability.push(account);
    else savings.push({ account, amount: accountDisplayBalance(account), kind });
  }
  return { savings, withoutAvailability };
}

// Capital restant dû null : aucun prêt rattaché au compte ; zéro : prêt remboursé.
function findLoansWithoutSchedule(summary: BrokerSummary, accounts: Account[]): Account[] {
  const known = new Set(summary.loans.map((l) => l.account_id));
  return accounts.filter(
    (a) =>
      a.envelope_type === 'loan' &&
      !a.closed_at &&
      !known.has(a.id) &&
      (a.capital_restant_du === null || a.capital_restant_du > 0),
  );
}

/** PEL et CEL : leur date d'ouverture et leur taux comptent pour le courtier. */
export const isHomeSavingsPlan = (a: Account): boolean =>
  [a.name, a.type].some((label) => /\b[CP]EL\b|[ée]pargne[ -]logement/i.test(label));

export interface AccountGroup {
  type: string;
  count: number;
  amount: number;
}

/** Regroupe par type les comptes sans enveloppe (courants…) ; un PEL ou un compte seul de son type reste détaillé. */
export function groupPlainAccounts(rows: SavingsRow[]): {
  groups: AccountGroup[];
  detailed: SavingsRow[];
} {
  const byType = new Map<string, SavingsRow[]>();
  for (const row of rows) {
    if (row.account.envelope_type !== null || isHomeSavingsPlan(row.account)) continue;
    byType.set(row.account.type, [...(byType.get(row.account.type) ?? []), row]);
  }
  const grouped = [...byType].filter(([, list]) => list.length > 1);
  const groupedRows = new Set(grouped.flatMap(([, list]) => list));
  return {
    groups: grouped.map(([type, list]) => ({
      type,
      count: list.length,
      amount: sum(list.map((r) => r.amount)),
    })),
    detailed: rows.filter((r) => !groupedRows.has(r)),
  };
}

export const sum = (values: number[]) => values.reduce((acc, v) => acc + v, 0);

export function computeBrokerSummary(
  summary: BrokerSummary,
  settings: BrokerSettings,
  accounts: Account[],
): BrokerComputation {
  const incomeRows = buildIncomeRows(summary, settings);
  const incomeTotal = sum(incomeRows.map((r) => r.monthly));

  const savingsPlanRows = selectedLines(summary.income, settings.incomeLines)
    .filter((line) => isSavingsPlanLine(line, settings))
    .map((line) => ({ line, annual: line.total }));

  const endingKeys = new Set(settings.endingLines);
  const expenseRows: ExpenseRow[] = selectedLines(summary.expense, settings.expenseLines).map(
    (line) => ({
      line,
      monthly: monthlyAverage(line.total, summary.months),
      months: summary.months,
      endsWithProject: endingKeys.has(lineKey(line)),
    }),
  );

  const loanRows: LoanRow[] = summary.loans.map((loan) => ({
    loan,
    insurance: parseAmount(settings.loanInsurance[String(loan.account_id)] ?? '') ?? 0,
  }));

  const monthlyCommitments =
    sum(loanRows.map((r) => r.loan.monthly_payment + r.insurance)) +
    sum(expenseRows.filter((r) => !r.endsWithProject).map((r) => r.monthly));
  const endingTotal = sum(expenseRows.filter((r) => r.endsWithProject).map((r) => r.monthly));
  const rentTotal = sum(expenseRows.filter((r) => isRentLine(r.line)).map((r) => r.monthly));
  const otherEndingTotal = sum(
    expenseRows.filter((r) => r.endsWithProject && !isRentLine(r.line)).map((r) => r.monthly),
  );
  const hasIncome = incomeTotal > 0;
  const debtRatio = hasIncome ? monthlyCommitments / incomeTotal : null;
  const remainingIncome = hasIncome ? incomeTotal - monthlyCommitments - endingTotal : null;
  const affordableWith = (income: number) =>
    Math.max(0, income * MAX_DEBT_RATIO - monthlyCommitments);
  const variableTotal = sum(incomeRows.filter(isVariableRow).map((r) => r.monthly));

  const { savings, withoutAvailability } = buildSavings(accounts, settings);
  const available = savings.filter((r) => r.kind === 'available');
  const homePurchase = savings.filter((r) => r.kind === 'home_purchase');
  const locked = savings.filter((r) => r.kind === 'locked');
  const availableTotal = sum(available.map((r) => r.amount));
  const homePurchaseTotal = sum(homePurchase.map((r) => r.amount));
  const lockedTotal = sum(locked.map((r) => r.amount));
  const savingsTotal = availableTotal + homePurchaseTotal + lockedTotal;
  const remainingPrincipalTotal = sum(summary.loans.map((l) => l.remaining_principal));

  return {
    incomeRows,
    incomeTotal,
    savingsPlanRows,
    expenseRows,
    loanRows,
    monthlyCommitments,
    debtRatio,
    endingTotal,
    rentTotal,
    otherEndingTotal,
    remainingIncome,
    affordablePayment: hasIncome ? affordableWith(incomeTotal) : null,
    affordableWithoutVariable:
      variableTotal > 0 ? affordableWith(incomeTotal - variableTotal) : null,
    savings,
    withoutAvailability,
    available,
    homePurchase,
    locked,
    availableTotal,
    homePurchaseTotal,
    lockedTotal,
    savingsTotal,
    remainingPrincipalTotal,
    netWorth: savingsTotal - remainingPrincipalTotal,
    doubleCountRisk: isDoubleCountRisk(summary, settings),
    loansWithoutSchedule: findLoansWithoutSchedule(summary, accounts),
  };
}
