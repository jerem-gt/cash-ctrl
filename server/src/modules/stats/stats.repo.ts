import type { Database } from 'better-sqlite3';

import { toEuros } from '../../lib/money.js';
import { parseSplits, TransactionRow, TX_WITH_DETAILS } from '../transactions/transactions.repo.js';
import type { Transaction } from '../transactions/transactions.types.js';
import { createProfitabilityRepo } from './profitability.repo.js';
import { type CategoryAmount, createReportRepo } from './report.repo.js';
import { firstDayOfMonth } from './stats.calculations.js';
import { EFFECTIVE_CATEGORY_JOIN, EXCLUDE_INSURANCE_TX, SUM_EFFECTIVE_AMOUNT } from './statsSql.js';
import { getWealthEvolution } from './wealth-evolution.repo.js';
import { computeYearlyWealth } from './yearly-wealth.repo.js';

export type { MonthlyStat, ReportData } from './report.repo.js';

export interface BalanceHistoryData {
  account_types: string[];
  data: Array<Record<string, string | number>>; // { year, [type]: balance }
}

export interface DashboardStats {
  month_income: number;
  month_expense: number;
  monthly: import('./report.repo.js').MonthlyStat[];
  expenses_by_category: CategoryAmount[];
  recent: Transaction[];
  to_validate: Transaction[];
  upcoming: Transaction[];
}

export function createStatsRepo(db: Database) {
  const profitabilityRepo = createProfitabilityRepo(db);
  const reportRepo = createReportRepo(db);

  return {
    getDashboardStats(userId: number, today: string): DashboardStats {
      const thisMonthStart = firstDayOfMonth(0);
      const nextMonthStart = firstDayOfMonth(-1);
      const sixMonthsStart = firstDayOfMonth(5);

      const metricsRow = db
        .prepare<[number, string, string], { income: number; expense: number }>(
          `SELECT
            SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END) AS income,
            SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END) AS expense
          FROM transactions t
          WHERE t.user_id = ? AND t.validated = 1 AND t.transfer_peer_id IS NULL
            ${EXCLUDE_INSURANCE_TX}
            AND t.date >= ? AND t.date < ?`,
        )
        .get(userId, thisMonthStart, nextMonthStart) ?? { income: 0, expense: 0 };

      const monthlyRows = db
        .prepare<[number, string, string], { month: string; income: number; expense: number }>(
          `SELECT
            strftime('%Y-%m', t.date) AS month,
            SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END) AS income,
            SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END) AS expense
          FROM transactions t
          WHERE t.user_id = ? AND t.validated = 1 AND t.transfer_peer_id IS NULL
            ${EXCLUDE_INSURANCE_TX}
            AND t.date >= ? AND t.date < ?
          GROUP BY month
          ORDER BY month`,
        )
        .all(userId, sixMonthsStart, nextMonthStart);

      const monthMap = new Map(monthlyRows.map((r) => [r.month, r]));
      const monthly = Array.from({ length: 6 }, (_, i) => {
        const key = firstDayOfMonth(5 - i).slice(0, 7);
        const row = monthMap.get(key);
        return {
          month: key,
          income: toEuros(row?.income ?? 0),
          expense: toEuros(row?.expense ?? 0),
        };
      });

      const catRows = db
        .prepare<[number, string, string], CategoryAmount>(
          `SELECT c.id AS category_id, COALESCE(c.name, '') AS category, ${SUM_EFFECTIVE_AMOUNT} AS amount
          FROM transactions t
          ${EFFECTIVE_CATEGORY_JOIN}
          WHERE t.user_id = ? AND t.validated = 1 AND t.transfer_peer_id IS NULL
            ${EXCLUDE_INSURANCE_TX}
            AND t.type = 'expense' AND t.date >= ? AND t.date < ?
          GROUP BY c.id
          ORDER BY amount DESC`,
        )
        .all(userId, thisMonthStart, nextMonthStart);

      const recent = db
        .prepare<[number], TransactionRow>(
          `${TX_WITH_DETAILS} WHERE t.user_id = ? AND t.validated = 1
          GROUP BY t.id ORDER BY t.date DESC, t.id DESC LIMIT 6`,
        )
        .all(userId)
        .map(parseSplits);

      const to_validate = db
        .prepare<[number, string], TransactionRow>(
          `${TX_WITH_DETAILS} WHERE t.user_id = ? AND t.validated = 0 AND t.date <= ?
            AND t.id NOT IN (
              SELECT interest_transaction_id FROM loan_installments WHERE interest_transaction_id IS NOT NULL
            )
          GROUP BY t.id ORDER BY t.date DESC, t.id DESC LIMIT 5`,
        )
        .all(userId, today)
        .map(parseSplits);

      const upcoming = db
        .prepare<[number, string], TransactionRow>(
          `${TX_WITH_DETAILS} WHERE t.user_id = ? AND t.scheduled_id IS NOT NULL AND t.date > ?
          GROUP BY t.id ORDER BY t.date ASC, t.id ASC LIMIT 5`,
        )
        .all(userId, today)
        .map(parseSplits);

      return {
        month_income: toEuros(metricsRow.income),
        month_expense: toEuros(metricsRow.expense),
        monthly,
        expenses_by_category: catRows.map((r) => ({ ...r, amount: toEuros(r.amount) })),
        recent,
        to_validate,
        upcoming,
      };
    },

    getBalanceHistory(userId: number): BalanceHistoryData {
      const { accounts, years, byYear } = computeYearlyWealth(db, userId);
      if (accounts.length === 0) return { account_types: [], data: [] };

      const data = years.map((year) => {
        const values = byYear.get(year)!;
        const point = { prets: 0, liquidites: 0, epargne: 0, fonds_euros: 0, actions_uc: 0 };
        for (const acc of accounts) {
          const value = values.get(acc.account_id)!;
          switch (acc.envelope_type) {
            case 'loan':
              point.prets -= value.debt;
              break;
            case 'investment':
              point.liquidites += value.cash;
              point.actions_uc += value.stocks;
              break;
            case 'life_insurance':
            case 'per':
              point.fonds_euros += value.euroFunds;
              point.actions_uc += value.unitLinked;
              break;
            case 'savings':
              point.epargne += value.cash;
              break;
            default:
              point.liquidites += value.cash;
          }
        }
        return { year, ...point };
      });
      return {
        account_types: ['prets', 'liquidites', 'epargne', 'fonds_euros', 'actions_uc'],
        data,
      };
    },

    getWealthEvolution: (userId: number) => getWealthEvolution(db, userId),
    getProfitability: profitabilityRepo.getProfitability.bind(profitabilityRepo),
    getReportYears: reportRepo.getReportYears.bind(reportRepo),
    getReport: reportRepo.getReport.bind(reportRepo),
  };
}
