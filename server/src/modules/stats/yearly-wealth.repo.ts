import type { Database } from 'better-sqlite3';

import { toEuros } from '../../lib/money.js';
import { marketValueByAccount } from './investment-profitability.repo.js';
import { sumDeltasBefore } from './stats.calculations.js';
import { createYearEndStockValuation } from './stock-valuation.repo.js';

export interface WealthAccount {
  account_id: number;
  name: string;
  envelope_type: string | null;
  initial_balance: number;
}

/** Composantes de la valeur d'un compte, en euros. */
export interface AccountValue {
  cash: number;
  stocks: number;
  euroFunds: number;
  unitLinked: number;
  debt: number;
}

interface YearlyWealth {
  accounts: WealthAccount[];
  years: string[];
  /** Valeurs à la veille de la première année. */
  opening: Map<number, AccountValue>;
  byYear: Map<string, Map<number, AccountValue>>;
}

/** Contribution d'un compte au patrimoine net. */
export function netValue(account: WealthAccount, value: AccountValue): number {
  switch (account.envelope_type) {
    case 'loan':
      return -value.debt;
    case 'investment':
      return value.cash + value.stocks;
    case 'life_insurance':
    case 'per':
      return value.euroFunds + value.unitLinked;
    default:
      return value.cash;
  }
}

/** Delta cash signé (centimes) par compte et par année, validées uniquement. */
function buildYearlyDeltaByAccount(db: Database, userId: number): Map<number, Map<string, number>> {
  const map = new Map<number, Map<string, number>>();
  for (const r of db
    .prepare<[number], { account_id: number; year: string; delta: number }>(
      `SELECT account_id, strftime('%Y', date) AS year,
              SUM(CASE WHEN type = 'income' THEN amount ELSE -amount END) AS delta
       FROM transactions
       WHERE user_id = ? AND validated = 1
       GROUP BY account_id, year`,
    )
    .all(userId)) {
    let byYear = map.get(r.account_id);
    if (!byYear) {
      byYear = new Map();
      map.set(r.account_id, byYear);
    }
    byYear.set(r.year, r.delta);
  }
  return map;
}

/** Valeur de chaque compte à chaque fin d'année : base commune du graphe et de son explication. */
export function computeYearlyWealth(db: Database, userId: number): YearlyWealth {
  const accounts = db
    .prepare<[number], WealthAccount>(
      `SELECT a.id AS account_id, a.name, at.envelope_type, a.initial_balance
       FROM accounts a
       LEFT JOIN account_types at ON a.account_type_id = at.id
       WHERE a.user_id = ?
       ORDER BY a.id`,
    )
    .all(userId);

  const firstYearRow = db
    .prepare<[number], { year: string | null }>(
      `SELECT MIN(strftime('%Y', date)) AS year
       FROM transactions WHERE user_id = ? AND validated = 1`,
    )
    .get(userId);
  const currentYear = new Date().getFullYear();
  const startYear = firstYearRow?.year ? Number.parseInt(firstYearRow.year, 10) : currentYear;
  const years: string[] = [];
  for (let y = startYear; y <= currentYear; y++) years.push(y.toString());

  const deltaByAccount = buildYearlyDeltaByAccount(db, userId);
  const currentMarketValues = marketValueByAccount(db, userId);
  const stockValuesAt = createYearEndStockValuation(db, userId);

  // All insurance operations sorted chronologically — amounts stored in cents
  const insuranceOps = db
    .prepare<
      [number],
      {
        account_id: number;
        support_type: string;
        op_type: string;
        amount: number;
        fees: number;
        social_fees: number;
        date: string;
      }
    >(
      `SELECT io.account_id, ins.type AS support_type, io.type AS op_type, io.amount, io.fees, io.social_fees, io.date
       FROM insurance_operations io
       JOIN insurance_supports ins ON io.support_id = ins.id
       WHERE io.user_id = ?
       ORDER BY io.date, io.id`,
    )
    .all(userId);

  const INSURANCE_POSITIVE_OPS = new Set([
    'versement',
    'arbitrage_in',
    'interets',
    'revalorisation',
  ]);

  // Cumulative euro/UC insurance values per account up to a given year-end (in cents).
  const insuranceValuesAt = (
    yearEnd: string,
  ): { euro: Map<number, number>; uc: Map<number, number> } => {
    const euro = new Map<number, number>();
    const uc = new Map<number, number>();
    for (const op of insuranceOps) {
      if (op.date > yearEnd) break;
      const gross = INSURANCE_POSITIVE_OPS.has(op.op_type) ? op.amount : -op.amount;
      const delta = gross - op.fees - op.social_fees;
      const map = op.support_type === 'euro' ? euro : uc;
      map.set(op.account_id, (map.get(op.account_id) ?? 0) + delta);
    }
    return { euro, uc };
  };

  // Dette comptée dès le versement des fonds, à défaut dès la première échéance
  const loanData = db
    .prepare<
      [number],
      { account_id: number; principal_cents: number; loan_id: number; debt_from: string }
    >(
      `SELECT l.account_id, l.principal_amount AS principal_cents, l.id AS loan_id,
              COALESCE(t.date, l.start_date) AS debt_from
       FROM loans l
       LEFT JOIN transactions t ON t.id = l.deposit_transaction_id AND t.validated = 1
       WHERE l.user_id = ?`,
    )
    .all(userId);

  // Échéances payées, remboursements anticipés, et solde de tout compte d'un prêt clôturé
  type RepaidRow = { loan_id: number; principal_cents: number; date: string };
  const repaidRows: RepaidRow[] =
    loanData.length === 0
      ? []
      : db
          .prepare<[number, number, number], RepaidRow>(
            `SELECT li.loan_id, li.principal_amount AS principal_cents, t.date
             FROM loan_installments li
             INNER JOIN transactions t ON t.id = li.transaction_id AND t.validated = 1
             WHERE li.user_id = ?
             UNION ALL
             SELECT loan_id, amount, date FROM loan_prepayments WHERE user_id = ?
             UNION ALL
             SELECT l.id, l.principal_amount, a.closed_at
             FROM loans l JOIN accounts a ON a.id = l.account_id
             WHERE l.user_id = ? AND a.closed_at IS NOT NULL
             ORDER BY 3`,
          )
          .all(userId, userId, userId);

  // Capital restant dû per loan account at year-end (in euros, positive = remaining debt)
  const capitalRestantAt = (yearEnd: string): Map<number, number> => {
    const repaidMap = new Map<number, number>();
    for (const row of repaidRows) {
      if (row.date > yearEnd) break;
      repaidMap.set(row.loan_id, (repaidMap.get(row.loan_id) ?? 0) + row.principal_cents);
    }
    const result = new Map<number, number>();
    for (const loan of loanData) {
      if (loan.debt_from > yearEnd) continue;
      const repaid = repaidMap.get(loan.loan_id) ?? 0;
      result.set(loan.account_id, toEuros(Math.max(0, loan.principal_cents - repaid)));
    }
    return result;
  };

  const runningCash = new Map(
    accounts.map((acc) => [
      acc.account_id,
      acc.initial_balance + sumDeltasBefore(deltaByAccount.get(acc.account_id), startYear),
    ]),
  );

  const valuesAt = (yearEnd: string, stocks: Map<number, number>): Map<number, AccountValue> => {
    const { euro, uc } = insuranceValuesAt(yearEnd);
    const debts = capitalRestantAt(yearEnd);
    return new Map(
      accounts.map(({ account_id: id }) => [
        id,
        {
          cash: toEuros(runningCash.get(id) ?? 0),
          stocks: stocks.get(id) ?? 0,
          euroFunds: toEuros(euro.get(id) ?? 0),
          unitLinked: toEuros(uc.get(id) ?? 0),
          debt: debts.get(id) ?? 0,
        },
      ]),
    );
  };

  const openingDate = `${startYear - 1}-12-31`;
  const opening = valuesAt(openingDate, stockValuesAt(openingDate));

  const byYear = new Map<string, Map<number, AccountValue>>();
  for (const year of years) {
    for (const { account_id: id } of accounts) {
      runningCash.set(id, runningCash.get(id)! + (deltaByAccount.get(id)?.get(year) ?? 0));
    }
    const yearEnd = `${year}-12-31`;
    // Année en cours au cours du marché, années passées au cours du 31/12 enregistré
    const stocks = year === String(currentYear) ? currentMarketValues : stockValuesAt(yearEnd);
    byYear.set(year, valuesAt(yearEnd, stocks));
  }

  return { accounts, years, opening, byYear };
}
