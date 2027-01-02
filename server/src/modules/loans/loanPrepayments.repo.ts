import type { LoanPrepayment, PrepaymentMode } from '@cashctrl/types';
import type { Database } from 'better-sqlite3';

import { getSystemRefs } from '../../lib/administrationDataConstants.js';
import { toEuros } from '../../lib/money.js';
import { createTransfersRepo } from '../transfers/transfers.repo.js';
import type { ScheduleRow } from './loanSchedule.js';

export interface LoanState {
  id: number;
  account_id: number;
  account_name: string;
  opening_date: string | null;
  closed_at: string | null;
  start_date: string;
  interest_rate: number;
  monthly_payment: number;
  remaining: number;
  /** Solde validé, égal à -remaining sauf virement manuel ou échéance modifiée. */
  balance: number;
}

interface PaidRow extends ScheduleRow {
  validated: number | null;
}

interface PrepaymentRow extends LoanPrepayment {
  transaction_id: number | null;
  fees_transaction_id: number | null;
  interest_transaction_id: number | null;
  previous_monthly_payment: number;
  replaced_installments: string;
}

export interface SavePrepayment {
  date: string;
  amount: number;
  mode: PrepaymentMode;
  fees: number;
  accruedInterest: number;
  sourceAccountId: number;
  monthlyPayment: number;
  replaced: ScheduleRow[];
  schedule: ScheduleRow[];
}

/** Montants en centimes, sauf `list` (réponse d'API, en euros). */
export function createLoanPrepaymentsRepo(db: Database) {
  const transfersRepo = createTransfersRepo(db);

  const STATE_SELECT = `SELECT l.id, l.account_id, a.name AS account_name, a.opening_date, a.closed_at, l.start_date,
            l.interest_rate, l.monthly_payment,
            l.principal_amount
              - COALESCE((SELECT SUM(li.principal_amount) FROM loan_installments li
                          JOIN transactions t ON t.id = li.transaction_id AND t.validated = 1
                          WHERE li.loan_id = l.id), 0)
              - COALESCE((SELECT SUM(amount) FROM loan_prepayments WHERE loan_id = l.id), 0)
              AS remaining,
            a.initial_balance
              + COALESCE((SELECT SUM(CASE WHEN type = 'income' THEN amount ELSE -amount END)
                          FROM transactions WHERE account_id = a.id AND validated = 1), 0) AS balance
     FROM loans l JOIN accounts a ON a.id = l.account_id`;
  const getStateStmt = db.prepare<{ loanId: number; userId: number }, LoanState>(
    `${STATE_SELECT} WHERE l.id = :loanId AND l.user_id = :userId`,
  );
  const getStateByAccountStmt = db.prepare<{ accountId: number }, LoanState>(
    `${STATE_SELECT} WHERE l.account_id = :accountId`,
  );
  // Échéance payée (virement ou part d'intérêts) suivie d'un remboursement anticipé
  const getLockedPrincipalStmt = db
    .prepare<{ id: number }, number>(
      `SELECT li.principal_amount
       FROM loan_installments li JOIN transactions t ON t.id = li.transaction_id AND t.validated = 1
       WHERE :id IN (t.id, t.transfer_peer_id, li.interest_transaction_id)
         AND EXISTS (SELECT 1 FROM loan_prepayments p
                     WHERE p.loan_id = li.loan_id
                       AND json_extract(p.replaced_installments, '$[0].installment_number')
                           > li.installment_number)`,
    )
    .pluck();
  const getScheduleStmt = db.prepare<{ loanId: number }, PaidRow>(
    `SELECT li.installment_number, li.due_date, li.total_amount, li.principal_amount,
            li.interest_amount, t.validated
     FROM loan_installments li LEFT JOIN transactions t ON t.id = li.transaction_id
     WHERE li.loan_id = :loanId
     ORDER BY li.installment_number`,
  );
  const listStmt = db.prepare<{ loanId: number }, PrepaymentRow>(
    `SELECT p.*, COALESCE(f.amount, 0) AS fees, COALESCE(i.amount, 0) AS accrued_interest
     FROM loan_prepayments p
     LEFT JOIN transactions f ON f.id = p.fees_transaction_id
     LEFT JOIN transactions i ON i.id = p.interest_transaction_id
     WHERE p.loan_id = :loanId ORDER BY p.id`,
  );
  const findByTransactionStmt = db
    .prepare<{ id: number }, number>(
      `SELECT 1 FROM loan_prepayments p JOIN transactions t ON t.id = p.transaction_id
       WHERE :id IN (t.id, t.transfer_peer_id)`,
    )
    .pluck();
  const isFullyPrepaidStmt = db
    .prepare<{ accountId: number }, number>(
      `SELECT 1 FROM loan_prepayments p JOIN loans l ON l.id = p.loan_id
       WHERE l.account_id = :accountId AND p.is_full = 1`,
    )
    .pluck();
  // Le virement d'une échéance générée part avec ses deux côtés ; sa part d'intérêts suit par déclencheur
  const deletePendingTxStmt = db.prepare(
    `DELETE FROM transactions WHERE id IN (
       SELECT t.id FROM loan_installments li JOIN transactions t ON t.id = li.transaction_id
       WHERE li.loan_id = :loanId AND t.validated = 0
       UNION
       SELECT t.transfer_peer_id FROM loan_installments li JOIN transactions t ON t.id = li.transaction_id
       WHERE li.loan_id = :loanId AND t.validated = 0 AND t.transfer_peer_id IS NOT NULL
     )`,
  );
  const deleteUnpaidStmt = db.prepare(
    `DELETE FROM loan_installments WHERE loan_id = :loanId AND transaction_id IS NULL`,
  );
  const insertInstallmentStmt = db.prepare(
    `INSERT INTO loan_installments
       (user_id, loan_id, installment_number, due_date, total_amount, principal_amount, interest_amount)
     VALUES (:user_id, :loan_id, :installment_number, :due_date, :total_amount, :principal_amount, :interest_amount)`,
  );
  const setMonthlyPaymentStmt = db.prepare(
    'UPDATE loans SET monthly_payment = :monthlyPayment WHERE id = :loanId',
  );
  const setClosedAtStmt = db.prepare('UPDATE accounts SET closed_at = :closedAt WHERE id = :id');
  const closeStmt = db.prepare(
    'UPDATE accounts SET closed_at = :closedAt, favorite_order = NULL WHERE id = :id',
  );
  const insertExpenseStmt = db.prepare(
    `INSERT INTO transactions
       (user_id, account_id, type, amount, description, subcategory_id, payment_method_id, date, validated)
     VALUES (:userId, :accountId, 'expense', :amount, :description, :subcategoryId, :paymentMethodId, :date, 1)`,
  );
  const insertStmt = db.prepare(
    `INSERT INTO loan_prepayments
       (user_id, loan_id, date, amount, mode, is_full, transaction_id,
        fees_transaction_id, interest_transaction_id, previous_monthly_payment, replaced_installments)
     VALUES
       (:userId, :loanId, :date, :amount, :mode, :isFull, :transactionId,
        :feesTransactionId, :interestTransactionId, :previousMonthlyPayment, :replaced)`,
  );
  const deletePrepaymentTxStmt = db.prepare(
    `DELETE FROM transactions WHERE id IN (
       :feesTxId, :interestTxId, :txId, (SELECT transfer_peer_id FROM transactions WHERE id = :txId)
     )`,
  );
  const deleteStmt = db.prepare('DELETE FROM loan_prepayments WHERE id = :id');

  function replaceSchedule(
    userId: number,
    loanId: number,
    schedule: ScheduleRow[],
    monthlyPayment: number,
  ): void {
    deletePendingTxStmt.run({ loanId });
    deleteUnpaidStmt.run({ loanId });
    for (const row of schedule) {
      insertInstallmentStmt.run({ ...row, user_id: userId, loan_id: loanId });
    }
    setMonthlyPaymentStmt.run({ loanId, monthlyPayment });
  }

  function deleteTransactions(row: PrepaymentRow): void {
    deletePrepaymentTxStmt.run({
      txId: row.transaction_id,
      feesTxId: row.fees_transaction_id,
      interestTxId: row.interest_transaction_id,
    });
  }

  return {
    getState: (loanId: number, userId: number) => getStateStmt.get({ loanId, userId }),
    getStateByAccount: (accountId: number) => getStateByAccountStmt.get({ accountId }),
    getLockedPrincipal: (id: number) => getLockedPrincipalStmt.get({ id }),
    getSchedule: (loanId: number) => getScheduleStmt.all({ loanId }),
    getLast: (loanId: number) => listStmt.all({ loanId }).at(-1),
    isPrepaymentTransaction: (id: number): boolean =>
      findByTransactionStmt.get({ id }) !== undefined,
    isFullyPrepaid: (accountId: number): boolean =>
      isFullyPrepaidStmt.get({ accountId }) !== undefined,

    list: (loanId: number): LoanPrepayment[] =>
      listStmt.all({ loanId }).map((row) => ({
        id: row.id,
        loan_id: row.loan_id,
        date: row.date,
        amount: toEuros(row.amount),
        mode: row.mode,
        is_full: row.is_full,
        fees: toEuros(row.fees),
        accrued_interest: toEuros(row.accrued_interest),
      })),

    save(userId: number, loan: LoanState, data: SavePrepayment): number {
      return db.transaction(() => {
        const refs = getSystemRefs(db, userId);
        const expense = (amount: number, label: string): number | null => {
          if (amount === 0) return null;
          const { lastInsertRowid } = insertExpenseStmt.run({
            userId,
            accountId: data.sourceAccountId,
            amount,
            description: `${label} — ${loan.account_name}`,
            subcategoryId: refs.bankFeesSubcategoryId,
            paymentMethodId: refs.prelevementPaymentMethodId,
            date: data.date,
          });
          return Number(lastInsertRowid);
        };
        const { income } = transfersRepo.create(userId, {
          from_account_id: data.sourceAccountId,
          to_account_id: loan.account_id,
          amount: toEuros(data.amount),
          description: `Remboursement anticipé — ${loan.account_name}`,
          date: data.date,
          validated: true,
        });
        const isFull = data.schedule.length === 0;
        const { lastInsertRowid } = insertStmt.run({
          userId,
          loanId: loan.id,
          date: data.date,
          amount: data.amount,
          mode: data.mode,
          isFull: isFull ? 1 : 0,
          transactionId: income.id,
          feesTransactionId: expense(data.fees, 'Indemnités de remboursement anticipé'),
          interestTransactionId: expense(data.accruedInterest, 'Intérêts courus'),
          previousMonthlyPayment: loan.monthly_payment,
          replaced: JSON.stringify(data.replaced),
        });
        replaceSchedule(userId, loan.id, data.schedule, data.monthlyPayment);
        if (isFull) closeStmt.run({ id: loan.account_id, closedAt: data.date });
        return Number(lastInsertRowid);
      })();
    },

    /** Rétablit l'échéancier, la mensualité et l'ouverture du compte d'avant ce remboursement. */
    cancel(userId: number, loan: LoanState, row: PrepaymentRow): void {
      db.transaction(() => {
        replaceSchedule(
          userId,
          loan.id,
          JSON.parse(row.replaced_installments) as ScheduleRow[],
          row.previous_monthly_payment,
        );
        deleteTransactions(row);
        deleteStmt.run({ id: row.id });
        if (row.is_full === 1) setClosedAtStmt.run({ id: loan.account_id, closedAt: null });
      })();
    },

    /** Avant suppression du prêt : retire aussi les dépenses du compte débité. */
    deleteAllTransactions(loanId: number): void {
      for (const row of listStmt.all({ loanId })) deleteTransactions(row);
    },
  };
}
