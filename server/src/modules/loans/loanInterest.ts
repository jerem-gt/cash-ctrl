import type { Database } from 'better-sqlite3';

/** Index et déclencheurs de la part d'intérêts ; hors de schema.ts car la colonne vient d'une migration. */
export function createLoanInterestTriggers(db: Database): void {
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_loan_installments_interest_txid
      ON loan_installments(interest_transaction_id);

    CREATE TRIGGER IF NOT EXISTS loan_interest_sync
    AFTER UPDATE OF date, validated ON transactions
    BEGIN
      UPDATE transactions
      SET date = NEW.date, validated = NEW.validated
      WHERE id = (SELECT interest_transaction_id FROM loan_installments WHERE transaction_id = NEW.id);
    END;

    CREATE TRIGGER IF NOT EXISTS loan_interest_cleanup
    AFTER UPDATE OF transaction_id ON loan_installments
    WHEN NEW.transaction_id IS NULL AND OLD.interest_transaction_id IS NOT NULL
    BEGIN
      DELETE FROM transactions WHERE id = OLD.interest_transaction_id;
    END;
  `);
}

interface PaidInstallment {
  user_id: number;
  installment_number: number;
  interest_transaction_id: number | null;
  cost: number;
  date: string;
  validated: number;
  account_id: number;
  account_name: string;
}

/** Utilisé par une migration : ne lire ici que des colonnes présentes en version 13. */
export function createLoanInterestRepo(db: Database) {
  const getPaidStmt = db.prepare<{ id: number }, PaidInstallment>(
    `SELECT li.user_id, li.installment_number, li.interest_transaction_id,
            t.amount - li.principal_amount AS cost, t.date, t.validated,
            a.id AS account_id, a.name AS account_name
     FROM loan_installments li
     JOIN transactions t ON t.id = li.transaction_id
     JOIN loans l ON l.id = li.loan_id
     JOIN accounts a ON a.id = l.account_id
     WHERE li.id = :id`,
  );
  const insertExpenseStmt = db.prepare(
    `INSERT INTO transactions
       (user_id, account_id, type, amount, description, subcategory_id, payment_method_id, date, validated)
     SELECT :userId, :accountId, 'expense', :amount, :description,
            (SELECT bank_fees_subcategory_id FROM user_settings WHERE user_id = :userId),
            (SELECT prelevement_payment_method_id FROM user_settings WHERE user_id = :userId),
            :date, :validated`,
  );
  const linkStmt = db.prepare(
    'UPDATE loan_installments SET interest_transaction_id = :txId WHERE id = :id',
  );
  const updateAmountStmt = db.prepare('UPDATE transactions SET amount = :amount WHERE id = :id');
  const deleteTxStmt = db.prepare('DELETE FROM transactions WHERE id = :id');
  // Explicites : une migration s'exécute sans cascade
  const deleteTxLinksStmts = [
    db.prepare('DELETE FROM transaction_splits WHERE transaction_id = :id'),
    db.prepare('DELETE FROM reimbursements WHERE :id IN (transaction_id, linked_transaction_id)'),
  ];
  const getLoanStmt = db.prepare<
    { loanId: number },
    { user_id: number; account_id: number; name: string; closed_at: string | null }
  >(
    `SELECT l.user_id, a.id AS account_id, a.name, a.closed_at
     FROM loans l JOIN accounts a ON a.id = l.account_id WHERE l.id = :loanId`,
  );
  // Reconnue d'abord à son montant (total des intérêts de l'échéancier), à défaut à son libellé
  const getLumpSumStmt = db.prepare<
    { accountId: number; loanId: number },
    { id: number; amount: number; validated: number }
  >(
    `WITH scheduled AS (
       SELECT SUM(interest_amount) AS total FROM loan_installments WHERE loan_id = :loanId
     )
     SELECT t.id, t.amount, t.validated
     FROM transactions t, scheduled
     WHERE t.account_id = :accountId AND t.type = 'expense' AND t.transfer_peer_id IS NULL
       AND (t.amount = scheduled.total OR t.description LIKE 'Intérêts — %')
     ORDER BY t.amount = scheduled.total DESC, t.id
     LIMIT 1`,
  );
  const findByPaymentStmt = db.prepare<
    { txId: number; peerId: number },
    { id: number; account_id: number }
  >(
    `SELECT li.id, l.account_id FROM loan_installments li JOIN loans l ON l.id = li.loan_id
     WHERE li.transaction_id IN (:txId, :peerId)`,
  );
  const syncInstallmentStmt = db.prepare(
    `UPDATE loan_installments
     SET total_amount = :amount, interest_amount = MAX(0, :amount - principal_amount)
     WHERE id = :id`,
  );
  const isInterestStmt = db
    .prepare<{ txId: number }, number>(
      'SELECT 1 FROM loan_installments WHERE interest_transaction_id = :txId',
    )
    .pluck();
  const getUnrecordedStmt = db.prepare<
    { loanId: number },
    { id: number; cost: number; validated: number }
  >(
    `SELECT li.id, MIN(li.interest_amount, MAX(0, t.amount - li.principal_amount)) AS cost, t.validated
     FROM loan_installments li JOIN transactions t ON t.id = li.transaction_id
     WHERE li.loan_id = :loanId AND li.interest_transaction_id IS NULL`,
  );

  /** Inscrit (ou ajuste) la part d'intérêts d'une mensualité liée, par défaut : montant versé − capital. */
  function record(installmentId: number, scheduledCost?: number): void {
    const inst = getPaidStmt.get({ id: installmentId });
    if (!inst) return;
    const cost = scheduledCost ?? inst.cost;
    if (cost <= 0) {
      if (inst.interest_transaction_id !== null)
        deleteTxStmt.run({ id: inst.interest_transaction_id });
      return;
    }
    if (inst.interest_transaction_id !== null) {
      updateAmountStmt.run({ id: inst.interest_transaction_id, amount: cost });
      return;
    }
    const { lastInsertRowid } = insertExpenseStmt.run({
      userId: inst.user_id,
      accountId: inst.account_id,
      amount: cost,
      description: `Intérêts n°${inst.installment_number} — ${inst.account_name}`,
      date: inst.date,
      validated: inst.validated,
    });
    linkStmt.run({ id: installmentId, txId: lastInsertRowid });
  }

  /** Répercute sur l'échéance et sa part d'intérêts un nouveau montant versé (en centimes). */
  function updatePaid(installmentId: number, amount: number): void {
    syncInstallmentStmt.run({ id: installmentId, amount });
    record(installmentId);
  }

  /** Remplace l'ancienne dépense globale d'intérêts par une part sur chaque mensualité ; un prêt clôturé garde son solde. */
  function spread(loanId: number): void {
    const loan = getLoanStmt.get({ loanId });
    if (!loan) return;
    const isClosed = loan.closed_at !== null;
    const lumpSum = getLumpSumStmt.get({ accountId: loan.account_id, loanId });
    const unrecorded = getUnrecordedStmt.all({ loanId });
    const recorded = unrecorded.reduce((sum, i) => sum + (i.validated === 1 ? i.cost : 0), 0);
    const rest = (lumpSum?.validated === 1 ? lumpSum.amount : 0) - recorded;
    if (isClosed && rest < 0) return;

    if (lumpSum) {
      for (const stmt of deleteTxLinksStmts) stmt.run({ id: lumpSum.id });
      deleteTxStmt.run({ id: lumpSum.id });
    }
    // Clôturé : au plus les intérêts prévus, pour ne pas dépasser la dépense remplacée
    for (const { id, cost } of unrecorded) record(id, isClosed ? cost : undefined);
    if (isClosed && rest > 0) {
      insertExpenseStmt.run({
        userId: loan.user_id,
        accountId: loan.account_id,
        amount: rest,
        description: `Intérêts — ${loan.name}`,
        date: loan.closed_at,
        validated: 1,
      });
    }
  }

  return {
    record,
    spread,
    updatePaid,
    /** Échéance réglée par ce virement, quel que soit le côté donné. */
    findByPayment: (txId: number, peerId: number) => findByPaymentStmt.get({ txId, peerId }),
    isInterestTransaction: (txId: number): boolean => isInterestStmt.get({ txId }) !== undefined,
  };
}

/** Migration : colonne, déclencheurs, puis répartition des intérêts des prêts existants. */
export function migrateLoanInterest(db: Database): void {
  const columns = db.pragma('table_info(loan_installments)') as Array<{ name: string }>;
  if (!columns.some((c) => c.name === 'interest_transaction_id')) {
    db.exec(
      'ALTER TABLE loan_installments ADD COLUMN interest_transaction_id INTEGER REFERENCES transactions (id) ON DELETE SET NULL;',
    );
  }
  createLoanInterestTriggers(db);
  const interest = createLoanInterestRepo(db);
  const loanIds = db.prepare<[], number>('SELECT id FROM loans').pluck().all();
  for (const id of loanIds) interest.spread(id);
}
