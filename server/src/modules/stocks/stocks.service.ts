import type { StockPrice } from '@cashctrl/types';
import type { Database } from 'better-sqlite3';

import { mapInBatches } from '../../lib/batch.js';
import { parseSqliteUtc } from '../../lib/dateUtils.js';
import { logger } from '../../logger.js';
import { createStocksRepo } from './stocks.repo.js';

const PRICE_TTL_MS = 15 * 60 * 1000;
const HALF_DAY_S = 12 * 3600;
/** Jours de janvier laissés à Yahoo pour publier la clôture du 31/12. */
const YEAR_END_GRACE_DAYS = 7;

export interface StockSearchResult {
  symbol: string;
  name: string;
  exchange: string;
  type: string;
}

export async function searchByQuery(query: string): Promise<StockSearchResult[]> {
  try {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=10&newsCount=0&enableFuzzyQuery=false`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'cashctrl/1.0' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      quotes?: Array<{
        symbol?: string;
        shortname?: string;
        longname?: string;
        exchange?: string;
        exchDisp?: string;
        quoteType?: string;
      }>;
    };
    const ALLOWED_TYPES = new Set(['EQUITY', 'ETF', 'FUND', 'MUTUALFUND']);
    return (data.quotes ?? [])
      .filter((q) => q.symbol && ALLOWED_TYPES.has(q.quoteType ?? ''))
      .map((q) => ({
        symbol: q.symbol!,
        name: q.longname ?? q.shortname ?? q.symbol!,
        exchange: q.exchDisp ?? q.exchange ?? '',
        type: q.quoteType ?? '',
      }));
  } catch {
    return [];
  }
}

export interface PriceRepository {
  getStockPrice(ticker: string): StockPrice | undefined;
  upsertPrice(ticker: string, price: number, currency: string, name: string | null): unknown;
}

export interface PriceHistoryRepository {
  insertPriceHistory(
    ticker: string,
    entries: Array<{ date: string; price: number; currency: string }>,
  ): void;
  hasPriceHistory(ticker: string): boolean;
  hasPriceAt(ticker: string, date: string): boolean;
}

interface CloseSeries {
  currency: string;
  gmtOffset: number;
  closes: Array<{ timestamp: number; close: number }>;
}

const NO_CLOSES: CloseSeries = { currency: 'EUR', gmtOffset: 0, closes: [] };

/** Clôtures Yahoo Finance, vides si le titre y est inconnu, ou null en cas d'échec passager. */
async function fetchCloses(ticker: string, params: string): Promise<CloseSeries | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?${params}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'cashctrl/1.0' },
      signal: AbortSignal.timeout(15_000),
    });
    // Titre radié ou inconnu : réponse définitive, à ne pas redemander
    if (res.status === 404) return NO_CLOSES;
    if (!res.ok) return null;

    const data = (await res.json()) as {
      chart?: {
        result?: Array<{
          meta?: { currency?: string; gmtoffset?: number };
          timestamp?: number[];
          indicators?: { quote?: Array<{ close?: (number | null)[] }> };
        }>;
      };
    };

    const result = data.chart?.result?.[0];
    const rawCloses = result?.indicators?.quote?.[0]?.close;
    if (!result?.timestamp || !rawCloses) return NO_CLOSES;

    const closes: CloseSeries['closes'] = [];
    for (const [i, timestamp] of result.timestamp.entries()) {
      const close = rawCloses[i];
      if (close != null && Number.isFinite(close)) closes.push({ timestamp, close });
    }
    return {
      currency: result.meta?.currency ?? 'EUR',
      gmtOffset: result.meta?.gmtoffset ?? 0,
      closes,
    };
  } catch {
    return null;
  }
}

/** Cours de fin d'année antérieurs à l'an dernier (voir saveYearEndPrice) ; false si Yahoo échoue. */
export async function fetchAndStorePriceHistory(
  repo: PriceHistoryRepository,
  ticker: string,
): Promise<boolean> {
  // Bornes explicites : avec range=max, Yahoo ignore interval=1mo (bougies trimestrielles)
  const to = Math.floor(Date.now() / 1000);
  const series = await fetchCloses(ticker, `interval=1mo&period1=0&period2=${to}`);
  if (!series) return false;
  const lastYear = new Date().getFullYear() - 1;

  const yearData = new Map<number, number>();
  for (const { timestamp, close } of series.closes) {
    // Bougie à minuit heure de bourse : offset + 12 h de marge (DST) pour rester dans le bon jour
    const year = new Date((timestamp + series.gmtOffset + HALF_DAY_S) * 1000).getUTCFullYear();
    if (year >= lastYear) continue;
    yearData.set(year, close); // later iterations overwrite → last close of the year
  }

  const entries = Array.from(yearData.entries()).map(([year, price]) => ({
    date: `${year}-12-31`,
    price,
    currency: series.currency,
  }));
  if (entries.length > 0) repo.insertPriceHistory(ticker, entries);
  return true;
}

/** Clôture du 31/12 dernier (ou de la dernière séance avant), figée une fois enregistrée. */
export async function saveYearEndPrice(
  repo: PriceHistoryRepository,
  ticker: string,
): Promise<void> {
  const now = new Date();
  const year = now.getFullYear() - 1;
  const yearEnd = `${year}-12-31`;
  if (repo.hasPriceAt(ticker, yearEnd)) return;

  const from = Date.UTC(year, 11, 15) / 1000;
  const to = Date.UTC(year + 1, 0, 2) / 1000;
  // Cours quotidiens : la bougie mensuelle de décembre peut encore porter la clôture du 30
  const series = await fetchCloses(ticker, `interval=1d&period1=${from}&period2=${to}`);
  if (!series) return;
  const exchangeDay = (timestamp: number) =>
    new Date((timestamp + series.gmtOffset) * 1000).toISOString().slice(0, 10);
  const last = series.closes.findLast(({ timestamp }) => exchangeDay(timestamp) <= yearEnd);
  if (!last) return;
  // Clôture du 31 absente : peut-être pas encore publiée, ne rien figer trop tôt
  const inGracePeriod = now < new Date(year + 1, 0, 1 + YEAR_END_GRACE_DAYS);
  if (inGracePeriod && exchangeDay(last.timestamp) !== yearEnd) return;
  repo.insertPriceHistory(ticker, [
    { date: yearEnd, price: last.close, currency: series.currency },
  ]);
}

/** Charge l'historique d'un titre qui n'en a pas, puis son dernier 31/12. */
export async function ensurePriceHistory(
  repo: PriceHistoryRepository,
  ticker: string,
): Promise<void> {
  if (!repo.hasPriceHistory(ticker)) await fetchAndStorePriceHistory(repo, ticker);
  await saveYearEndPrice(repo, ticker);
}

async function fetchYahooPrice(ticker: string): Promise<StockPrice | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=1d`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'cashctrl/1.0' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      chart?: {
        result?: Array<{
          meta?: {
            regularMarketPrice?: number;
            currency?: string;
            longName?: string;
            shortName?: string;
          };
        }>;
      };
    };
    const meta = data.chart?.result?.[0]?.meta;
    if (!meta?.regularMarketPrice) return null;
    return {
      ticker: ticker,
      price: meta.regularMarketPrice,
      currency: meta.currency ?? 'EUR',
      name: meta.longName ?? meta.shortName ?? null,
      fetched_at: '',
    };
  } catch {
    return null;
  }
}

export async function refreshPrice(
  stocksRepo: PriceRepository,
  ticker: string,
): Promise<StockPrice | null> {
  const fetched = await fetchYahooPrice(ticker);
  if (!fetched) return null;

  stocksRepo.upsertPrice(ticker, fetched.price, fetched.currency, fetched.name);
  return fetched;
}

export async function getOrRefreshPrice(
  stocksRepo: PriceRepository,
  ticker: string,
): Promise<StockPrice | null> {
  const cached = stocksRepo.getStockPrice(ticker);

  if (cached) {
    const age = Date.now() - parseSqliteUtc(cached.fetched_at).getTime();
    if (age < PRICE_TTL_MS) return cached;
  }

  const fetched = await refreshPrice(stocksRepo, ticker);
  return fetched ?? cached ?? null;
}

const REFRESH_BATCH_SIZE = 5;

async function refreshTickers(
  stocksRepo: ReturnType<typeof createStocksRepo>,
  tickers: string[],
): Promise<void> {
  await mapInBatches(tickers, REFRESH_BATCH_SIZE, async (ticker) => {
    const result = await refreshPrice(stocksRepo, ticker);
    if (!result) {
      logger.warn(`Failed to fetch price for ${ticker}`);
    }
  });
}

/** Rafraîchit toutes les cotes détenues, tous utilisateurs confondus (job de fond). */
export async function refreshAllPrices(db: Database): Promise<void> {
  const stocksRepo = createStocksRepo(db);
  await refreshTickers(stocksRepo, stocksRepo.getAllTickers());
}

/** Rafraîchit uniquement les cotes des comptes d'un utilisateur (déclenché à la demande). */
export async function refreshUserPrices(db: Database, userId: number): Promise<void> {
  const stocksRepo = createStocksRepo(db);
  await refreshTickers(stocksRepo, stocksRepo.getTickersForUser(userId));
}

/** Titres détenus à un 31/12 antérieur à `lastYear` dont le cours n'est pas enregistré. */
function tickersMissingPastPrice(
  stocksRepo: ReturnType<typeof createStocksRepo>,
  lastYear: number,
): Set<string> {
  const missing = new Set<string>();
  const firstYear = stocksRepo.getFirstOperationYear() ?? lastYear;
  for (let year = firstYear; year < lastYear; year++) {
    const yearEnd = `${year}-12-31`;
    for (const ticker of stocksRepo.getTickersHeldAt(yearEnd)) {
      if (!stocksRepo.hasPriceAt(ticker, yearEnd)) missing.add(ticker);
    }
  }
  return missing;
}

/** Enregistre le cours de chaque 31/12 où un titre était détenu, tous utilisateurs confondus. */
export async function saveYearEndPrices(
  db: Database,
  loadedHistories: Set<string> = new Set(),
): Promise<void> {
  const stocksRepo = createStocksRepo(db);
  const lastYear = new Date().getFullYear() - 1;

  // Un historique déjà obtenu n'est pas redemandé : Yahoo n'a pas le cours manquant
  const toLoad = [...tickersMissingPastPrice(stocksRepo, lastYear)].filter(
    (t) => !loadedHistories.has(t),
  );
  await mapInBatches(toLoad, REFRESH_BATCH_SIZE, async (ticker) => {
    if (await fetchAndStorePriceHistory(stocksRepo, ticker)) loadedHistories.add(ticker);
  });

  const held = stocksRepo.getTickersHeldAt(`${lastYear}-12-31`);
  await mapInBatches(held, REFRESH_BATCH_SIZE, (ticker) => saveYearEndPrice(stocksRepo, ticker));
}

export function startPriceRefreshInterval(
  db: Database,
  intervalMs = 30 * 60 * 1000,
): NodeJS.Timeout {
  const loadedHistories = new Set<string>();
  const saveYearEnd = () => {
    saveYearEndPrices(db, loadedHistories).catch((err: unknown) => {
      logger.error(`Year-end price error: ${String(err)}`);
    });
  };
  // Dès le démarrage : rattrape les 31/12 manquants
  saveYearEnd();
  return setInterval(() => {
    saveYearEnd();
    refreshAllPrices(db).catch((err: unknown) => {
      logger.error(`Price refresh error: ${String(err)}`);
    });
  }, intervalMs);
}
