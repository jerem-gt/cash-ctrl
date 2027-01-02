import type { PrepaymentMode } from '@cashctrl/types';

import { dateStr, parseDate } from '../../lib/dateUtils.js';
import { toCents, toEuros } from '../../lib/money.js';

export function addMonths(s: string, n: number): string {
  const [y, m, d] = s.split('-').map(Number);
  const target = new Date(y, m - 1 + n, 1);
  const maxDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  const day = Math.min(d, maxDay);
  return dateStr(new Date(target.getFullYear(), target.getMonth(), day));
}

export function calcMonthlyPayment(principal: number, annualRate: number, months: number): number {
  if (annualRate === 0) return toEuros(toCents(principal / months));
  const r = annualRate / 12;
  const payment = (principal * r * (1 + r) ** months) / ((1 + r) ** months - 1);
  return toEuros(toCents(payment));
}

export function buildSchedule(
  principal: number,
  annualRate: number,
  months: number,
  startDate: string,
  monthlyPayment: number,
) {
  const r = annualRate / 12;
  let remaining = principal;
  return Array.from({ length: months }, (_, i) => {
    const n = i + 1;
    const interestAmt = toEuros(toCents(remaining * r));
    const isLast = n === months;
    const principalAmt = isLast ? remaining : toEuros(toCents(monthlyPayment - interestAmt));
    const totalAmt = isLast ? toEuros(toCents(remaining + interestAmt)) : monthlyPayment;
    remaining = toEuros(toCents(remaining - principalAmt));
    return {
      installment_number: n,
      due_date: addMonths(startDate, i),
      total_amount: totalAmt,
      principal_amount: principalAmt,
      interest_amount: interestAmt,
    };
  });
}

/** Échéance à venir, montants en centimes. */
export interface ScheduleRow {
  installment_number: number;
  due_date: string;
  total_amount: number;
  principal_amount: number;
  interest_amount: number;
}

interface PrepaymentTerms {
  /** Échéances non payées, dans l'ordre ; au moins une. */
  upcoming: ScheduleRow[];
  /** Capital restant dû avant remboursement. */
  remaining: number;
  amount: number;
  date: string;
  /** Dernière échéance payée, ou un mois avant la première. */
  previousDueDate: string;
  /** Remboursement précédent, s'il y en a un. */
  previousPrepaymentDate: string | null;
  annualRate: number;
  monthlyPayment: number;
  mode: PrepaymentMode;
  /** Intérêts courus réglés le jour même ; absent : le prorata calculé. */
  accruedPaid?: number;
}

interface PrepaymentResult {
  schedule: ScheduleRow[];
  monthlyPayment: number;
  accruedDue: number;
  accruedPaid: number;
}

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) =>
  Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / DAY_MS);

// Dernière échéance majorée jusqu'à 1 € plutôt qu'une échéance de plus pour quelques centimes d'arrondi
const LAST_PAYMENT_TOLERANCE = 100;

/** Recalcule les échéances à venir après un remboursement anticipé ; tous les montants en centimes. */
export function applyPrepayment(input: PrepaymentTerms): PrepaymentResult {
  const { upcoming, remaining, amount, previousDueDate, previousPrepaymentDate } = input;
  // Première échéance différée : l'échéancier ne compte qu'un mois d'intérêts avant elle
  const date = input.date > previousDueDate ? input.date : previousDueDate;
  const rate = input.annualRate / 12;
  const nextDue = upcoming[0].due_date;
  const periodDays = Math.max(1, daysBetween(previousDueDate, nextDue));
  const interestOver = (capital: number, from: string, to: string) =>
    (capital * rate * Math.max(0, daysBetween(from, to))) / periodDays;

  // Second remboursement sur la même période : intérêts déjà reportés sur l'échéance suivante
  const samePeriod = previousPrepaymentDate !== null && previousPrepaymentDate > previousDueDate;
  const accrualStart = samePeriod ? previousPrepaymentDate : previousDueDate;
  const carried = samePeriod
    ? Math.max(0, upcoming[0].interest_amount - interestOver(remaining, accrualStart, nextDue))
    : 0;

  const accruedDue = Math.round(carried + interestOver(remaining, accrualStart, date));
  const accruedPaid = input.accruedPaid ?? accruedDue;
  const capital = remaining - amount;
  const firstInterest = Math.max(
    0,
    Math.round(accruedDue - accruedPaid + interestOver(capital, date, nextDue)),
  );

  if (capital === 0) {
    return { schedule: [], monthlyPayment: input.monthlyPayment, accruedDue, accruedPaid };
  }

  const monthlyPayment =
    input.mode === 'payment'
      ? toCents(calcMonthlyPayment(toEuros(capital), input.annualRate, upcoming.length))
      : input.monthlyPayment;

  const schedule: ScheduleRow[] = [];
  let left = capital;
  for (const [i, row] of upcoming.entries()) {
    const interest = i === 0 ? firstInterest : Math.round(left * rate);
    const isLast =
      i === upcoming.length - 1 || left + interest <= monthlyPayment + LAST_PAYMENT_TOLERANCE;
    const principal = isLast ? left : Math.max(1, monthlyPayment - interest);
    schedule.push({
      installment_number: row.installment_number,
      due_date: row.due_date,
      total_amount: principal + interest,
      principal_amount: principal,
      interest_amount: interest,
    });
    left -= principal;
    if (isLast) break;
  }
  return { schedule, monthlyPayment, accruedDue, accruedPaid };
}
