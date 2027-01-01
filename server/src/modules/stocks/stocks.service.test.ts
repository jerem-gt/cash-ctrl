import type { Database } from 'better-sqlite3';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestContext, type TestContext } from '../../tests/helpers/testApp.js';
import { SEED } from '../../tests/helpers/testDb.js';
import { createStocksRepo } from './stocks.repo.js';
import type { PriceRepository } from './stocks.service.js';
import {
  fetchAndStorePriceHistory,
  getOrRefreshPrice,
  refreshPrice,
  saveYearEndPrices,
  searchByQuery,
} from './stocks.service.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function makeRepo(cached?: {
  ticker: string;
  price: number;
  currency: string;
  fetched_at: string;
  name: string | null;
}): PriceRepository {
  return {
    getStockPrice: vi.fn().mockReturnValue(cached),
    upsertPrice: vi.fn(),
  };
}

function mockFetchJson(body: unknown, ok = true) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok, json: () => Promise.resolve(body) }));
}

// ─── searchByQuery ────────────────────────────────────────────────────────────

describe('searchByQuery', () => {
  it('retourne les résultats filtrés (EQUITY, ETF, FUND, MUTUALFUND)', async () => {
    mockFetchJson({
      quotes: [
        { symbol: 'DCAM.PA', longname: 'Décathlon SA', exchDisp: 'Paris', quoteType: 'EQUITY' },
        { symbol: 'WLDS.PA', shortname: 'MSCI World ETF', exchDisp: 'Paris', quoteType: 'ETF' },
        { symbol: 'DCAM.OPT', exchDisp: 'OTC', quoteType: 'OPTION' },
      ],
    });
    const results = await searchByQuery('FR0014000MR3');
    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      symbol: 'DCAM.PA',
      name: 'Décathlon SA',
      exchange: 'Paris',
      type: 'EQUITY',
    });
    expect(results[1].type).toBe('ETF');
  });

  it('utilise shortname quand longname est absent', async () => {
    mockFetchJson({
      quotes: [{ symbol: 'AAPL', shortname: 'Apple Inc', exchange: 'NMS', quoteType: 'EQUITY' }],
    });
    const results = await searchByQuery('US0378331005');
    expect(results[0].name).toBe('Apple Inc');
    expect(results[0].exchange).toBe('NMS');
  });

  it('utilise exchange quand exchDisp est absent', async () => {
    mockFetchJson({
      quotes: [{ symbol: 'X', longname: 'X Corp', exchange: 'NYSE', quoteType: 'EQUITY' }],
    });
    const [r] = await searchByQuery('US0000000001');
    expect(r.exchange).toBe('NYSE');
  });

  it('retourne [] quand la réponse HTTP est non-ok', async () => {
    mockFetchJson({}, false);
    expect(await searchByQuery('FR0014000MR3')).toEqual([]);
  });

  it('retourne [] quand fetch lance une exception', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')));
    expect(await searchByQuery('FR0014000MR3')).toEqual([]);
  });

  it('retourne [] quand quotes est absent de la réponse', async () => {
    mockFetchJson({});
    expect(await searchByQuery('query')).toEqual([]);
  });

  it('filtre les entrées sans symbole', async () => {
    mockFetchJson({
      quotes: [{ longname: 'Sans symbole', exchDisp: 'Paris', quoteType: 'EQUITY' }],
    });
    expect(await searchByQuery('FR0014000MR3')).toEqual([]);
  });
});

// ─── refreshPrice ─────────────────────────────────────────────────────────────

describe('refreshPrice', () => {
  it('récupère le prix et appelle upsertPrice', async () => {
    const repo = makeRepo();
    mockFetchJson({
      chart: {
        result: [{ meta: { regularMarketPrice: 15.5, currency: 'EUR', longName: 'Décathlon' } }],
      },
    });
    const result = await refreshPrice(repo, 'DCAM.PA');
    expect(result?.price).toBe(15.5);
    expect(result?.currency).toBe('EUR');
    expect(repo.upsertPrice).toHaveBeenCalledWith('DCAM.PA', 15.5, 'EUR', 'Décathlon');
  });

  it('retourne null quand regularMarketPrice est absent', async () => {
    const repo = makeRepo();
    mockFetchJson({ chart: { result: [{ meta: {} }] } });
    expect(await refreshPrice(repo, 'DCAM.PA')).toBeNull();
  });

  it('retourne null quand la réponse HTTP est non-ok', async () => {
    const repo = makeRepo();
    mockFetchJson({}, false);
    expect(await refreshPrice(repo, 'DCAM.PA')).toBeNull();
  });

  it('retourne null quand fetch lance une exception', async () => {
    const repo = makeRepo();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')));
    expect(await refreshPrice(repo, 'DCAM.PA')).toBeNull();
  });

  it('utilise shortName quand longName est absent', async () => {
    const repo = makeRepo();
    mockFetchJson({
      chart: {
        result: [{ meta: { regularMarketPrice: 10, currency: 'USD', shortName: 'Apple' } }],
      },
    });
    const result = await refreshPrice(repo, 'AAPL');
    expect(result?.name).toBe('Apple');
  });
});

// ─── fetchAndStorePriceHistory ────────────────────────────────────────────────

describe('fetchAndStorePriceHistory', () => {
  it('range la bougie de décembre dans son année (horodatée la veille en UTC)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));
    mockFetchJson({
      chart: {
        result: [
          {
            meta: { currency: 'EUR', gmtoffset: 3600 },
            timestamp: [1698793200, 1701385200, 1704063600, 1706742000, 1735686000],
            indicators: { quote: [{ close: [10, 20, 30, 31, 40] }] },
          },
        ],
      },
    });
    const repo = { insertPriceHistory: vi.fn(), hasPriceHistory: vi.fn(), hasPriceAt: vi.fn() };

    await fetchAndStorePriceHistory(repo, 'CW8.PA');

    expect(repo.insertPriceHistory).toHaveBeenCalledWith('CW8.PA', [
      { date: '2023-12-31', price: 20, currency: 'EUR' },
      { date: '2024-12-31', price: 31, currency: 'EUR' },
    ]);
  });
});

// ─── saveYearEndPrices ────────────────────────────────────────────────────────

describe('saveYearEndPrices', () => {
  const utc = (iso: string) => Date.parse(iso) / 1000;
  const DAILY = {
    chart: {
      result: [
        {
          meta: { currency: 'EUR', gmtoffset: 3600 },
          timestamp: [
            utc('2026-12-30T08:00:00Z'),
            utc('2026-12-31T08:00:00Z'),
            utc('2027-01-01T08:00:00Z'),
          ],
          indicators: { quote: [{ close: [6.43, 6.394, 7] }] },
        },
      ],
    },
  };
  /** Réponse quotidienne sans clôture publiée pour le 31/12. */
  const DAILY_WITHOUT_31 = {
    chart: {
      result: [
        {
          meta: { currency: 'EUR', gmtoffset: 3600 },
          timestamp: [utc('2026-12-30T08:00:00Z'), utc('2026-12-31T08:00:00Z')],
          indicators: { quote: [{ close: [6.43, null] }] },
        },
      ],
    },
  };
  let db: Database;
  let agent: TestContext['agent'];
  let accountId: number;

  const priceAt = (date: string) =>
    createStocksRepo(db)
      .getPriceHistory('DCAM.PA')
      .find((entry) => entry.date === date)?.price;

  beforeEach(async () => {
    const ctx = await createTestContext();
    db = ctx.db;
    agent = ctx.agent;
    const account = await ctx.agent.post('/api/accounts').send({
      name: 'PEA',
      bank_id: SEED.BANK_ID,
      account_type_id: SEED.AT_BOURSE,
      opening_date: '2025-01-01',
      initial_balance: 1000,
    });
    accountId = account.body.id;
    const buy = await ctx.agent.post(`/api/stocks/${account.body.id}/buy`).send({
      ticker: 'DCAM.PA',
      quantity: 10,
      price_per_share: 5,
      fees: 0,
      date: '2025-01-02',
    });
    expect(buy.status).toBe(201);
    createStocksRepo(db).insertPriceHistory('DCAM.PA', [
      { date: '2025-12-31', price: 5.421, currency: 'EUR' },
    ]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-04T12:00:00Z'));
  });

  it("enregistre la clôture du 31/12 d'un titre qui a déjà un historique", async () => {
    mockFetchJson(DAILY);
    await saveYearEndPrices(db);
    expect(priceAt('2026-12-31')).toBeCloseTo(6.394, 6);
    expect(priceAt('2025-12-31')).toBeCloseTo(5.421, 6);
  });

  it('ne redemande ni ne modifie un cours déjà enregistré', async () => {
    createStocksRepo(db).insertPriceHistory('DCAM.PA', [
      { date: '2026-12-31', price: 6, currency: 'EUR' },
    ]);
    mockFetchJson(DAILY);
    await saveYearEndPrices(db);
    expect(fetch).not.toHaveBeenCalled();

    createStocksRepo(db).insertPriceHistory('DCAM.PA', [
      { date: '2026-12-31', price: 9, currency: 'EUR' },
    ]);
    expect(priceAt('2026-12-31')).toBeCloseTo(6, 6);
  });

  it('attend la clôture du 31/12 avant de se rabattre sur la dernière séance', async () => {
    mockFetchJson(DAILY_WITHOUT_31);
    await saveYearEndPrices(db);
    expect(priceAt('2026-12-31')).toBeUndefined();

    vi.setSystemTime(new Date('2027-01-08T12:00:00Z'));
    await saveYearEndPrices(db);
    expect(priceAt('2026-12-31')).toBeCloseTo(6.43, 6);
  });

  it("enregistre aussi le cours d'un titre vendu depuis le 31/12", async () => {
    const sell = await agent.post(`/api/stocks/${accountId}/sell`).send({
      ticker: 'DCAM.PA',
      quantity: 10,
      price_per_share: 6,
      fees: 0,
      date: '2027-01-02',
    });
    expect(sell.status).toBe(201);
    mockFetchJson(DAILY);
    await saveYearEndPrices(db);
    expect(priceAt('2026-12-31')).toBeCloseTo(6.394, 6);
  });

  it("n'enregistre rien si les années passées n'ont pas pu être chargées", async () => {
    db.prepare('DELETE FROM stock_price_history').run();
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve({ ok: url.includes('interval=1d'), json: () => Promise.resolve(DAILY) }),
    );
    vi.stubGlobal('fetch', fetchMock);
    await saveYearEndPrices(db);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(createStocksRepo(db).getPriceHistory('DCAM.PA')).toEqual([]);
  });

  it('réessaie au passage suivant quand Yahoo est indisponible', async () => {
    mockFetchJson({}, false);
    await saveYearEndPrices(db);
    expect(priceAt('2026-12-31')).toBeUndefined();

    mockFetchJson(DAILY);
    await saveYearEndPrices(db);
    expect(priceAt('2026-12-31')).toBeCloseTo(6.394, 6);
  });
});

// ─── getOrRefreshPrice ────────────────────────────────────────────────────────

describe('getOrRefreshPrice', () => {
  const freshCached = {
    ticker: 'DCAM.PA',
    price: 15,
    currency: 'EUR',
    fetched_at: new Date().toISOString(),
    name: 'Décathlon',
  };
  const staleCached = {
    ...freshCached,
    price: 14,
    fetched_at: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
  };

  it('retourne le cache frais sans appeler fetch', async () => {
    const repo = makeRepo(freshCached);
    vi.stubGlobal('fetch', vi.fn());
    const result = await getOrRefreshPrice(repo, 'DCAM.PA');
    expect(result?.price).toBe(15);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rafraîchit quand le cache est périmé', async () => {
    const repo = makeRepo(staleCached);
    mockFetchJson({
      chart: { result: [{ meta: { regularMarketPrice: 16, currency: 'EUR' } }] },
    });
    const result = await getOrRefreshPrice(repo, 'DCAM.PA');
    expect(result?.price).toBe(16);
    expect(fetch).toHaveBeenCalled();
  });

  describe('fetched_at au format SQLite (UTC sans fuseau)', () => {
    const originalTz = process.env.TZ;
    const sqliteUtc = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

    beforeAll(() => {
      process.env.TZ = 'Europe/Paris';
    });
    afterAll(() => {
      if (originalTz === undefined) delete process.env.TZ;
      else process.env.TZ = originalTz;
    });

    it('sert depuis le cache un cours récent', async () => {
      const repo = makeRepo({ ...freshCached, fetched_at: sqliteUtc(Date.now() - 60 * 1000) });
      vi.stubGlobal('fetch', vi.fn());
      const result = await getOrRefreshPrice(repo, 'DCAM.PA');
      expect(result?.price).toBe(15);
      expect(fetch).not.toHaveBeenCalled();
    });

    it('rafraîchit un cours de plus de 15 minutes', async () => {
      const repo = makeRepo({ ...freshCached, fetched_at: sqliteUtc(Date.now() - 20 * 60 * 1000) });
      mockFetchJson({
        chart: { result: [{ meta: { regularMarketPrice: 16, currency: 'EUR' } }] },
      });
      const result = await getOrRefreshPrice(repo, 'DCAM.PA');
      expect(result?.price).toBe(16);
      expect(fetch).toHaveBeenCalled();
    });
  });

  it('retourne le cache périmé en fallback si le fetch échoue', async () => {
    const repo = makeRepo(staleCached);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')));
    const result = await getOrRefreshPrice(repo, 'DCAM.PA');
    expect(result?.price).toBe(14);
  });

  it('retourne null quand pas de cache et fetch échoue', async () => {
    const repo = makeRepo();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')));
    expect(await getOrRefreshPrice(repo, 'DCAM.PA')).toBeNull();
  });
});
