import type { Database } from 'better-sqlite3';

import { buildPositionsAt, type StockOp } from './stats.calculations.js';

/** Valeur des titres par compte (en euros) à une fin d'année, aux cours du 31/12 enregistrés. */
export function createYearEndStockValuation(
  db: Database,
  userId: number,
): (yearEnd: string) => Map<number, number> {
  const stockOps = db
    .prepare<[number], StockOp>(
      `SELECT so.account_id, so.ticker, so.type, so.quantity, so.price_per_share, so.date
       FROM stock_operations so
       JOIN accounts a ON a.id = so.account_id
       WHERE a.user_id = ?
       ORDER BY so.date, so.id`,
    )
    .all(userId);

  const historyByTicker = new Map<string, Array<{ date: string; price: number }>>();
  for (const { ticker, date, price } of db
    .prepare<[number], { ticker: string; date: string; price: number }>(
      `SELECT ticker, date, price FROM stock_price_history
       WHERE ticker IN (
         SELECT DISTINCT so.ticker FROM stock_operations so
         JOIN accounts a ON a.id = so.account_id
         WHERE a.user_id = ?
       )
       ORDER BY ticker, date`,
    )
    .all(userId)) {
    const history = historyByTicker.get(ticker);
    if (history) history.push({ date, price });
    else historyByTicker.set(ticker, [{ date, price }]);
  }

  const savedPriceAt = (ticker: string, yearEnd: string): number | undefined =>
    historyByTicker.get(ticker)?.findLast((entry) => entry.date <= yearEnd)?.price;

  const cache = new Map<string, Map<number, number>>();
  return (yearEnd) => {
    const cached = cache.get(yearEnd);
    if (cached) return cached;
    const values = new Map<number, number>();
    for (const [key, { qty, avgPrice }] of buildPositionsAt(stockOps, yearEnd)) {
      if (qty <= 0) continue;
      const [account, ticker] = key.split(':');
      const accountId = Number.parseInt(account, 10);
      // Dernier cours enregistré à cette date, sinon prix d'achat moyen
      const price = savedPriceAt(ticker, yearEnd) ?? avgPrice;
      values.set(accountId, (values.get(accountId) ?? 0) + qty * price);
    }
    cache.set(yearEnd, values);
    return values;
  };
}
