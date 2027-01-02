import type { Database } from 'better-sqlite3';

import { BadRequestError, ConflictError } from '../../lib/errors.js';
import { createLoanPrepaymentsRepo } from './loanPrepayments.repo.js';

/** Un remboursement anticipé s'annule ; une échéance qui le précède reste payée, capital compris. */
export function assertLoanPaymentEditable(
  db: Database,
  transactionId: number,
  next?: { validated: boolean; amountCents?: number },
): void {
  const repo = createLoanPrepaymentsRepo(db);
  if (repo.isPrepaymentTransaction(transactionId)) {
    throw new BadRequestError('transfer.is_loan_prepayment');
  }
  const principal = repo.getLockedPrincipal(transactionId);
  if (principal === undefined) return;
  if (!next?.validated || (next.amountCents ?? principal) < principal) {
    throw new ConflictError('loan.installment_locked');
  }
}
