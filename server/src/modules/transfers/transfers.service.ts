import type { Database } from 'better-sqlite3';

import { assertNotLoanAccount, assertOwnedAccount } from '../../lib/accountHelpers.js';
import { BadRequestError, NotFoundError } from '../../lib/errors.js';
import { toCents } from '../../lib/money.js';
import { assertLoanPaymentEditable } from '../loans/loanGuards.js';
import { createLoanInterestRepo } from '../loans/loanInterest.js';
import { createStocksRepo } from '../stocks/stocks.repo.js';
import { createTransactionsRepo } from '../transactions/transactions.repo.js';
import { createTransfersRepo } from './transfers.repo.js';
import type { TransferInput, UpdateTransferInput } from './transfers.types.js';

function resolveTransferAccountIds(
  isExpense: boolean,
  from_account_id: number | undefined,
  to_account_id: number | undefined,
): { thisAccountId: number | undefined; peerAccountId: number | undefined } {
  const [thisAccountId, peerAccountId] = isExpense
    ? [from_account_id, to_account_id]
    : [to_account_id, from_account_id];
  return { thisAccountId, peerAccountId };
}

export function transferCreate(db: Database, userId: number, data: TransferInput) {
  const transfersRepo = createTransfersRepo(db);

  if (data.from_account_id === data.to_account_id) {
    throw new BadRequestError('transfer.same_account');
  }
  assertOwnedAccount(db, data.from_account_id, userId);
  assertOwnedAccount(db, data.to_account_id, userId);
  assertNotLoanAccount(db, data.from_account_id);
  assertNotLoanAccount(db, data.to_account_id);

  return transfersRepo.create(userId, data);
}

export function transferUpdate(
  db: Database,
  userId: number,
  id: number,
  data: UpdateTransferInput,
) {
  const transactionsRepo = createTransactionsRepo(db);
  const transfersRepo = createTransfersRepo(db);

  const tx = transactionsRepo.getById(id, userId);
  if (!tx) throw new NotFoundError('transaction.not_found');
  if (!tx.transfer_peer_id) throw new BadRequestError('transfer.not_a_transfer_update');
  assertLoanPaymentEditable(db, id, {
    validated: data.validated,
    amountCents: toCents(data.amount),
  });

  if (data.from_account_id) assertOwnedAccount(db, data.from_account_id, userId);
  if (data.to_account_id) assertOwnedAccount(db, data.to_account_id, userId);

  const interestRepo = createLoanInterestRepo(db);
  const installment = interestRepo.findByPayment(id, tx.transfer_peer_id);
  if (installment && data.to_account_id && data.to_account_id !== installment.account_id) {
    throw new BadRequestError('transfer.loan_account_locked');
  }

  const { thisAccountId, peerAccountId } = resolveTransferAccountIds(
    tx.type === 'expense',
    data.from_account_id,
    data.to_account_id,
  );

  const peerId = tx.transfer_peer_id;
  const peer = transactionsRepo.getById(peerId, userId);
  if (thisAccountId !== tx.account_id) assertNotLoanAccount(db, thisAccountId);
  if (peerAccountId !== peer?.account_id) assertNotLoanAccount(db, peerAccountId);
  db.transaction(() => {
    transfersRepo.updateBothShared(userId, id, peerId, {
      amount: data.amount,
      description: data.description.trim(),
      date: data.date,
      validated: data.validated,
      this_account_id: thisAccountId,
      peer_account_id: peerAccountId,
    });
    if (installment) interestRepo.updatePaid(installment.id, toCents(data.amount));
  })();

  return transactionsRepo.getWithDetails(id);
}

export function transferDelete(db: Database, userId: number, id: number) {
  const transactionsRepo = createTransactionsRepo(db);
  const transfersRepo = createTransfersRepo(db);
  const stocksRepo = createStocksRepo(db);

  const tx = transactionsRepo.getById(id, userId);
  if (!tx) throw new NotFoundError('transaction.not_found');
  if (!tx.transfer_peer_id) throw new BadRequestError('transfer.not_a_transfer_delete');
  assertLoanPaymentEditable(db, id);

  const opThis = stocksRepo.getOperationByTransactionId(id);
  const opPeer = stocksRepo.getOperationByTransactionId(tx.transfer_peer_id);

  transfersRepo.deleteWithPeer(userId, id, tx.transfer_peer_id);

  for (const op of [opThis, opPeer]) {
    if (op) stocksRepo.recalcPosition(op.account_id, op.ticker, userId);
  }
}
