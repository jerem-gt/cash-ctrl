import type {
  BrokerSummary,
  BrokerSummaryLine,
  BrokerSummaryLoan,
  BrokerSummaryYear,
} from '@cashctrl/types';
import type { Database } from 'better-sqlite3';

import { dateStr } from '../../lib/dateUtils.js';
import { toEuros } from '../../lib/money.js';
import {
  EFFECTIVE_CATEGORY_JOIN,
  EXCLUDE_INSURANCE_TX,
  EXCLUDE_STOCK_TX,
  SUM_EFFECTIVE_AMOUNT,
} from './statsSql.js';

const MAX_MONTHS = 12;
// Une de plus que les trois imprimées : en janvier, l'année en cours est encore vide.
const HISTORY_YEARS = 4;

// Le compte-prêt porte les intérêts, déjà compris dans les mensualités : hors revenus/charges.
const EXCLUDE_LOAN_ACCOUNT_TX = 'AND t.account_id NOT IN (SELECT account_id FROM loans)';

const BASE_CONDITIONS = `t.user_id = ? AND t.validated = 1 AND t.transfer_peer_id IS NULL
  ${EXCLUDE_INSURANCE_TX} ${EXCLUDE_STOCK_TX} ${EXCLUDE_LOAN_ACCOUNT_TX}`;

interface LineRow {
  subcategory_id: number | null;
  subcategory: string;
  category_id: number | null;
  category: string;
  total: number;
}

interface LoanRow {
  id: number;
  account_id: number;
  name: string;
  bank: string;
  interest_rate: number;
  principal_after_prepayments: number;
}

interface InstallmentRow {
  due_date: string;
  total_amount: number;
  principal_amount: number;
  validated: number | null;
}

export interface BrokerWindow {
  from: string;
  to: string;
  months: number;
}

/** 12 derniers mois civils complets ; un premier mois d'historique entamé après le 1er ne compte pas. */
export function computeWindow(today: Date, firstTxDate: string | null): BrokerWindow {
  const currentMonthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const lastDay = new Date(today.getFullYear(), today.getMonth(), 0);
  const empty = { from: dateStr(currentMonthStart), to: dateStr(lastDay), months: 0 };
  if (firstTxDate === null) return empty;

  const [fy, fm, fd] = firstTxDate.split('-').map(Number);
  const firstIndex = fy * 12 + (fm - 1) + (fd > 1 ? 1 : 0);
  const currentIndex = today.getFullYear() * 12 + today.getMonth();
  const startIndex = Math.max(firstIndex, currentIndex - MAX_MONTHS);
  const months = currentIndex - startIndex;
  if (months <= 0) return empty;

  const start = new Date(Math.floor(startIndex / 12), startIndex % 12, 1);
  return { from: dateStr(start), to: dateStr(lastDay), months };
}

export function createBrokerSummaryRepo(db: Database) {
  const firstTxStmt = db.prepare<[number], { first: string | null }>(
    `SELECT MIN(t.date) AS first FROM transactions t WHERE ${BASE_CONDITIONS}`,
  );

  function lines(userId: number, type: 'income' | 'expense', w: BrokerWindow): BrokerSummaryLine[] {
    if (w.months === 0) return [];
    return db
      .prepare<unknown[], LineRow>(
        `SELECT sc.id AS subcategory_id, COALESCE(sc.name, '') AS subcategory,
                c.id AS category_id, COALESCE(c.name, '') AS category,
                ${SUM_EFFECTIVE_AMOUNT} AS total
         FROM transactions t
         ${EFFECTIVE_CATEGORY_JOIN}
         WHERE ${BASE_CONDITIONS}
           AND t.type = ? AND t.date >= ? AND t.date <= ?
         GROUP BY sc.id
         ORDER BY total DESC`,
      )
      .all(userId, type, w.from, w.to)
      .map((r) => ({ ...r, total: toEuros(r.total) }));
  }

  function incomeHistory(userId: number, today: Date): BrokerSummaryYear[] {
    return db
      .prepare<unknown[], BrokerSummaryYear>(
        `SELECT sc.id AS subcategory_id, COALESCE(sc.name, '') AS subcategory,
                substr(t.date, 1, 4) AS year,
                ${SUM_EFFECTIVE_AMOUNT} AS total
         FROM transactions t
         ${EFFECTIVE_CATEGORY_JOIN}
         WHERE ${BASE_CONDITIONS}
           AND t.type = 'income' AND t.date >= ? AND t.date <= ?
         GROUP BY sc.id, year
         ORDER BY year, sc.id`,
      )
      .all(userId, `${today.getFullYear() - HISTORY_YEARS + 1}-01-01`, dateStr(today))
      .map((r) => ({ ...r, total: toEuros(r.total) }));
  }

  function loanPayments(userId: number, w: BrokerWindow): number {
    const row = db
      .prepare<[number, string, string], { total: number }>(
        `SELECT COALESCE(SUM(li.total_amount), 0) AS total
         FROM loan_installments li
         JOIN loans l ON l.id = li.loan_id
         JOIN transactions t ON t.id = li.transaction_id
         WHERE l.user_id = ? AND t.validated = 1 AND t.date >= ? AND t.date <= ?`,
      )
      .get(userId, w.from, w.to);
    return toEuros(row?.total ?? 0);
  }

  function loans(userId: number): BrokerSummaryLoan[] {
    const rows = db
      .prepare<[number], LoanRow>(
        `SELECT l.id, l.account_id, a.name, COALESCE(b.name, '') AS bank,
                l.interest_rate,
                l.principal_amount - COALESCE(
                  (SELECT SUM(amount) FROM loan_prepayments WHERE loan_id = l.id), 0
                ) AS principal_after_prepayments
         FROM loans l
         JOIN accounts a ON a.id = l.account_id
         LEFT JOIN banks b ON b.id = a.bank_id
         WHERE l.user_id = ? AND a.closed_at IS NULL
         ORDER BY l.id`,
      )
      .all(userId);
    const installmentsStmt = db.prepare<[number], InstallmentRow>(
      `SELECT li.due_date, li.total_amount, li.principal_amount,
              CASE WHEN li.transaction_id IS NOT NULL THEN t.validated END AS validated
       FROM loan_installments li
       LEFT JOIN transactions t ON li.transaction_id = t.id
       WHERE li.loan_id = ?
       ORDER BY li.installment_number`,
    );

    const result: BrokerSummaryLoan[] = [];
    for (const loan of rows) {
      const installments = installmentsStmt.all(loan.id);
      // Même règle que LoanSection : payée = transaction validée.
      const unpaid = installments.filter((i) => i.validated !== 1);
      const paidPrincipal = installments
        .filter((i) => i.validated === 1)
        .reduce((sum, i) => sum + i.principal_amount, 0);
      const remaining = Math.max(0, loan.principal_after_prepayments - paidPrincipal);
      if (remaining <= 0 || unpaid.length === 0) continue;
      result.push({
        account_id: loan.account_id,
        name: loan.name,
        bank: loan.bank,
        interest_rate: loan.interest_rate,
        monthly_payment: toEuros(unpaid[0].total_amount),
        remaining_principal: toEuros(remaining),
        end_date: installments[installments.length - 1].due_date,
      });
    }
    return result;
  }

  return {
    getBrokerSummary(userId: number, today: Date): BrokerSummary {
      const first = firstTxStmt.get(userId)?.first ?? null;
      const w = computeWindow(today, first);
      return {
        ...w,
        income: lines(userId, 'income', w),
        expense: lines(userId, 'expense', w),
        income_history: incomeHistory(userId, today),
        loan_payments: loanPayments(userId, w),
        loans: loans(userId),
      };
    },
  };
}
