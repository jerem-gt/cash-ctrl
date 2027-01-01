import type { AccountGain, WealthEvolutionYear } from '@cashctrl/types';
import type { Database } from 'better-sqlite3';

import { toCents, toEuros } from '../../lib/money.js';
import { createSettingsRepo } from '../settings/settings.repo.js';
import {
  EFFECTIVE_AMOUNT,
  EFFECTIVE_CATEGORY_JOIN,
  EXCLUDE_INSURANCE_TX,
  EXCLUDE_STOCK_TX,
} from './statsSql.js';
import {
  type AccountValue,
  computeYearlyWealth,
  netValue,
  type WealthAccount,
} from './yearly-wealth.repo.js';

interface YearAmountRow {
  account_id: number;
  year: string;
  cents: number;
}

type AmountLookup = (accountId: number, year: string) => number;

/** Indexe des montants annuels par compte et les restitue en euros (0 si absents). */
function indexByAccountYear(rows: YearAmountRow[]): AmountLookup {
  const map = new Map(rows.map((r) => [`${r.account_id}:${r.year}`, r.cents]));
  return (accountId, year) => toEuros(map.get(`${accountId}:${year}`) ?? 0);
}

/** Mouvements annuels par compte, répartis selon leur rôle dans la variation du patrimoine. */
function loadMovements(db: Database, userId: number) {
  const financialCategoryId = createSettingsRepo(db).get(userId).financial_income_category_id ?? -1;
  const query = (sql: string, ...params: unknown[]) =>
    indexByAccountYear(db.prepare<unknown[], YearAmountRow>(sql).all(...params));

  const ownMovements = (type: 'income' | 'expense') =>
    query(
      `SELECT t.account_id, strftime('%Y', t.date) AS year, SUM(t.amount) AS cents
       FROM transactions t
       WHERE t.user_id = ? AND t.validated = 1 AND t.transfer_peer_id IS NULL AND t.type = ?
         ${EXCLUDE_INSURANCE_TX} ${EXCLUDE_STOCK_TX}
       GROUP BY t.account_id, year`,
      userId,
      type,
    );

  return {
    income: ownMovements('income'),
    expense: ownMovements('expense'),
    interest: query(
      `SELECT t.account_id, strftime('%Y', t.date) AS year, SUM(${EFFECTIVE_AMOUNT}) AS cents
       FROM transactions t
       ${EFFECTIVE_CATEGORY_JOIN}
       WHERE t.user_id = ? AND t.validated = 1 AND t.transfer_peer_id IS NULL
         AND t.type = 'income' AND c.id = ?
         ${EXCLUDE_INSURANCE_TX} ${EXCLUDE_STOCK_TX}
       GROUP BY t.account_id, year`,
      userId,
      financialCategoryId,
    ),
    // Transferts (titres compris) et versements/rachats d'assurance : déplacent l'argent sans en créer
    internal: query(
      `SELECT t.account_id, strftime('%Y', t.date) AS year,
              SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE -t.amount END) AS cents
       FROM transactions t
       WHERE t.user_id = ? AND t.validated = 1
         AND (t.transfer_peer_id IS NOT NULL OR t.id IN (
           SELECT transaction_id FROM insurance_operations WHERE transaction_id IS NOT NULL
         ))
       GROUP BY t.account_id, year`,
      userId,
    ),
    stockTransfers: query(
      `SELECT account_id, strftime('%Y', date) AS year,
              SUM(CASE WHEN type = 'transfer_in' THEN 1 ELSE -1 END
                  * quantity * price_per_share * 100) AS cents
       FROM stock_operations
       WHERE user_id = ? AND type IN ('transfer_in', 'transfer_out')
       GROUP BY account_id, year`,
      userId,
    ),
    insurancePayments: query(
      `SELECT account_id, strftime('%Y', date) AS year,
              SUM(CASE WHEN type = 'versement' THEN amount ELSE -amount END) AS cents
       FROM insurance_operations
       WHERE user_id = ? AND type IN ('versement', 'rachat')
       GROUP BY account_id, year`,
      userId,
    ),
  };
}

// + 0 : évite de renvoyer -0
const roundToCents = (euros: number) => toEuros(toCents(euros)) + 0;

/** Explique, année par année, la variation du patrimoine ; `other` porte le reste inexpliqué. */
export function getWealthEvolution(db: Database, userId: number): WealthEvolutionYear[] {
  const { accounts, years, opening, byYear } = computeYearlyWealth(db, userId);
  if (accounts.length === 0) return [];

  const movements = loadMovements(db, userId);
  const currentYear = String(new Date().getFullYear());

  let previous = opening;
  return years.map((year) => {
    const before = previous;
    const after = byYear.get(year)!;
    previous = after;

    const total = (values: Map<number, AccountValue>) =>
      accounts.reduce((sum, acc) => sum + netValue(acc, values.get(acc.account_id)!), 0);

    let income = 0;
    let expense = 0;
    let interest = 0;
    let loans = 0;
    const investment: AccountGain[] = [];
    const insurance: AccountGain[] = [];

    const addGain = (list: AccountGain[], acc: WealthAccount, gain: number) => {
      const rounded = roundToCents(gain);
      if (rounded === 0) return;
      list.push({ account_id: acc.account_id, account_name: acc.name, gain: rounded });
    };

    for (const acc of accounts) {
      const id = acc.account_id;
      const change = netValue(acc, after.get(id)!) - netValue(acc, before.get(id)!);
      const accountInterest = movements.interest(id, year);
      const accountIncome = movements.income(id, year) - accountInterest;

      switch (acc.envelope_type) {
        case 'investment': {
          // Dividendes et frais font partie du gain, les autres revenus sont des apports
          income += accountIncome;
          const contributions =
            accountIncome + movements.internal(id, year) + movements.stockTransfers(id, year);
          addGain(investment, acc, change - contributions);
          break;
        }
        case 'life_insurance':
        case 'per':
          addGain(insurance, acc, change - movements.insurancePayments(id, year));
          break;
        case 'loan':
          loans += change - movements.internal(id, year);
          break;
        default:
          income += accountIncome;
          interest += accountInterest;
          expense += movements.expense(id, year);
      }
    }

    const start = total(before);
    const end = total(after);
    const sumGains = (list: AccountGain[]) => list.reduce((sum, g) => sum + g.gain, 0);
    const explained =
      income + interest - expense + sumGains(investment) + sumGains(insurance) + loans;

    return {
      year: Number.parseInt(year, 10),
      is_ytd: year === currentYear,
      start: roundToCents(start),
      end: roundToCents(end),
      income: roundToCents(income),
      expense: roundToCents(expense),
      interest: roundToCents(interest),
      investment,
      insurance,
      loans: roundToCents(loans),
      other: roundToCents(end - start - explained),
    };
  });
}
