import type { LoanPrepayment, LoanPrepaymentPreview, PrepaymentMode } from '@cashctrl/types';
import type { Database } from 'better-sqlite3';

import { dateStr } from '../../lib/dateUtils.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../lib/errors.js';
import { generateScheduledTransactions } from '../../lib/generateScheduled.js';
import { toCents, toEuros } from '../../lib/money.js';
import { createAccountsRepo } from '../accounts/accounts.repo.js';
import { createLoanPrepaymentsRepo } from './loanPrepayments.repo.js';
import { addMonths, applyPrepayment, type ScheduleRow } from './loanSchedule.js';

export interface PrepaymentInput {
  date: string;
  amount: number;
  mode: PrepaymentMode;
  fees: number;
  accrued_interest?: number;
}

export interface CreatePrepaymentInput extends PrepaymentInput {
  source_account_id: number;
}

const NO_PREPAYMENT_SOURCE = new Set(['life_insurance', 'per', 'loan']);

function compute(db: Database, userId: number, loanId: number, data: PrepaymentInput) {
  const repo = createLoanPrepaymentsRepo(db);
  const loan = repo.getState(loanId, userId);
  if (!loan) throw new NotFoundError('loan.not_found');
  if (loan.closed_at !== null) throw new ConflictError('loan.closed');

  const rows = repo.getSchedule(loanId);
  const paid = rows.filter((r) => r.validated === 1);
  const upcoming: ScheduleRow[] = rows
    .filter((r) => r.validated !== 1)
    .map((r) => ({
      installment_number: r.installment_number,
      due_date: r.due_date,
      total_amount: r.total_amount,
      principal_amount: r.principal_amount,
      interest_amount: r.interest_amount,
    }));
  const amount = toCents(data.amount);
  if (upcoming.length === 0 || amount > loan.remaining) {
    throw new BadRequestError('loan.prepayment_exceeds', { remaining: toEuros(loan.remaining) });
  }

  // Un virement manuel ou une échéance modifiée laisserait un compte clôturé non nul
  if (amount === loan.remaining && loan.balance !== -loan.remaining) {
    throw new ConflictError('loan.balance_mismatch');
  }

  const last = repo.getLast(loanId);
  const lastPaidDate = paid.at(-1)?.due_date;
  const earliest = [loan.opening_date, lastPaidDate, last?.date]
    .filter((d): d is string => d != null)
    .reduce((max, d) => (d > max ? d : max), '');
  if (data.date > dateStr(new Date()) || data.date < earliest) {
    throw new BadRequestError('loan.prepayment_date_invalid', { earliest });
  }
  if (upcoming[0].due_date <= data.date) throw new ConflictError('loan.installments_pending');

  const result = applyPrepayment({
    upcoming,
    remaining: loan.remaining,
    amount,
    date: data.date,
    previousDueDate: lastPaidDate ?? addMonths(upcoming[0].due_date, -1),
    previousPrepaymentDate: last?.date ?? null,
    annualRate: loan.interest_rate,
    monthlyPayment: loan.monthly_payment,
    mode: data.mode,
    accruedPaid: data.accrued_interest === undefined ? undefined : toCents(data.accrued_interest),
  });
  return { repo, loan, upcoming, amount, result };
}

const sumInterest = (rows: ScheduleRow[]) => rows.reduce((sum, r) => sum + r.interest_amount, 0);

export function prepaymentPreview(
  db: Database,
  userId: number,
  loanId: number,
  data: PrepaymentInput,
): LoanPrepaymentPreview {
  const { loan, upcoming, amount, result } = compute(db, userId, loanId, data);
  const { schedule, accruedDue, accruedPaid } = result;
  return {
    is_full: schedule.length === 0,
    remaining_before: toEuros(loan.remaining),
    remaining_after: toEuros(loan.remaining - amount),
    monthly_payment_before: toEuros(loan.monthly_payment),
    monthly_payment_after: schedule.length === 0 ? 0 : toEuros(result.monthlyPayment),
    end_date_before: upcoming[upcoming.length - 1].due_date,
    end_date_after: schedule.at(-1)?.due_date ?? data.date,
    installments_before: upcoming.length,
    installments_after: schedule.length,
    accrued_interest_due: toEuros(accruedDue),
    interest_saved: toEuros(sumInterest(upcoming) - sumInterest(schedule) - accruedPaid),
    total_debited: toEuros(amount + accruedPaid + toCents(data.fees)),
  };
}

export function prepaymentCreate(
  db: Database,
  userId: number,
  loanId: number,
  data: CreatePrepaymentInput,
): LoanPrepayment {
  const source = createAccountsRepo(db).getById(data.source_account_id, userId);
  if (!source) throw new NotFoundError('account.not_found');
  if (source.closed_at !== null || NO_PREPAYMENT_SOURCE.has(source.envelope_type ?? '')) {
    throw new BadRequestError('loan.prepayment_source_invalid');
  }
  const { repo, loan, upcoming, amount, result } = compute(db, userId, loanId, data);
  const id = repo.save(userId, loan, {
    date: data.date,
    amount,
    mode: data.mode,
    fees: toCents(data.fees),
    accruedInterest: result.accruedPaid,
    sourceAccountId: data.source_account_id,
    monthlyPayment: result.monthlyPayment,
    replaced: upcoming,
    schedule: result.schedule,
  });
  generateScheduledTransactions(userId, db);
  return repo.list(loanId).find((p) => p.id === id)!;
}

export function prepaymentList(db: Database, userId: number, loanId: number): LoanPrepayment[] {
  const repo = createLoanPrepaymentsRepo(db);
  if (!repo.getState(loanId, userId)) throw new NotFoundError('loan.not_found');
  return repo.list(loanId);
}

export function prepaymentCancel(
  db: Database,
  userId: number,
  loanId: number,
  prepaymentId: number,
): void {
  const repo = createLoanPrepaymentsRepo(db);
  const loan = repo.getState(loanId, userId);
  if (!loan) throw new NotFoundError('loan.not_found');
  if (!repo.list(loanId).some((p) => p.id === prepaymentId)) {
    throw new NotFoundError('loan.prepayment_not_found');
  }
  const last = repo.getLast(loanId)!;
  const firstReplaced = (JSON.parse(last.replaced_installments) as ScheduleRow[])[0];
  const schedule = repo.getSchedule(loanId);
  const first = firstReplaced.installment_number;
  const paidSince = schedule.some((r) => r.validated === 1 && r.installment_number >= first);
  if (last.id !== prepaymentId || paidSince) throw new ConflictError('loan.prepayment_locked');
  // Une échéance antérieure dévalidée serait perdue : elle n'est pas dans l'échéancier à rétablir
  if (schedule.some((r) => r.validated !== 1 && r.installment_number < first)) {
    throw new ConflictError('loan.installments_pending');
  }
  repo.cancel(userId, loan, last);
  generateScheduledTransactions(userId, db);
}
