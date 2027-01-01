import type { WealthEvolutionYear } from '@cashctrl/types';
import supertest from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';

import { createTestContext, type TestContext } from '../../tests/helpers/testApp.js';
import { SEED } from '../../tests/helpers/testDb.js';

const LAST_YEAR = new Date().getFullYear() - 1;
const day = (monthDay: string) => `${LAST_YEAR}-${monthDay}`;

describe('GET /api/stats/wealth-evolution', () => {
  let ctx: TestContext;
  let courantId: number;

  const post = async (url: string, body: object): Promise<{ id: number }> => {
    const res = await ctx.agent.post(url).send(body);
    expect(res.status, `${url} ${JSON.stringify(res.body)}`).toBe(201);
    return res.body as { id: number };
  };
  const createAccount = async (name: string, account_type_id: number, initial_balance = 0) =>
    (
      await post('/api/accounts', {
        name,
        bank_id: SEED.BANK_ID,
        account_type_id,
        opening_date: '2020-01-01',
        initial_balance,
      })
    ).id;
  const addTx = (
    account_id: number,
    type: 'income' | 'expense',
    amount: number,
    subcategory_id: number = SEED.SUBCAT_AUTRE,
    validated = true,
  ) =>
    post('/api/transactions', {
      account_id,
      type,
      amount,
      description: 'Test',
      subcategory_id,
      date: day('03-01'),
      payment_method_id: SEED.PM_VIREMENT,
      validated,
    });
  const transfer = (from_account_id: number, to_account_id: number, amount: number) =>
    post('/api/transfers', {
      from_account_id,
      to_account_id,
      amount,
      date: day('03-02'),
      description: 'Virement',
      validated: true,
    });
  const lastYear = async (): Promise<WealthEvolutionYear> => {
    const res = await ctx.agent.get('/api/stats/wealth-evolution');
    expect(res.status).toBe(200);
    const years = res.body as WealthEvolutionYear[];
    return years.find((y) => y.year === LAST_YEAR)!;
  };

  beforeEach(async () => {
    ctx = await createTestContext();
    courantId = await createAccount('Courant', SEED.AT_COURANT, 1000);
  });

  it('exige une session', async () => {
    const res = await supertest(ctx.app).get('/api/stats/wealth-evolution');
    expect(res.status).toBe(401);
  });

  it("sépare revenus, intérêts et dépenses, et part du solde d'ouverture", async () => {
    const livretId = await createAccount('Livret', SEED.AT_EPARGNE);
    await addTx(courantId, 'income', 2000, SEED.SUBCAT_SALAIRE);
    await addTx(courantId, 'expense', 500);
    await addTx(courantId, 'expense', 999, SEED.SUBCAT_AUTRE, false);
    await addTx(livretId, 'income', 30, SEED.SUBCAT_INTERETS);
    await transfer(courantId, livretId, 400);

    expect(await lastYear()).toMatchObject({
      is_ytd: false,
      start: 1000,
      end: 2530,
      income: 2000,
      expense: 500,
      interest: 30,
      investment: [],
      insurance: [],
      loans: 0,
      other: 0,
    });
  });

  it('isole le gain boursier des virements, frais compris, même sur un compte clôturé', async () => {
    const peaId = await createAccount('PEA', SEED.AT_BOURSE);
    await addTx(courantId, 'income', 100);
    await transfer(courantId, peaId, 600);
    await post(`/api/stocks/${peaId}/buy`, {
      ticker: 'AAPL',
      quantity: 10,
      price_per_share: 50,
      fees: 0,
      date: day('03-03'),
    });
    await addTx(peaId, 'expense', 5);
    ctx.db
      .prepare(
        "INSERT INTO stock_price_history (ticker, date, price, currency) VALUES ('AAPL', ?, 58, 'EUR')",
      )
      .run(day('12-31'));
    ctx.db.prepare('UPDATE accounts SET closed_at = ? WHERE id = ?').run(day('12-31'), peaId);

    expect(await lastYear()).toMatchObject({
      start: 1000,
      end: 1175,
      income: 100,
      expense: 0,
      investment: [{ account_id: peaId, account_name: 'PEA', gain: 75 }],
      other: 0,
    });
  });

  it('isole le gain du PER ; un versement sans compte source va dans « Autres »', async () => {
    const perId = await createAccount('PER', SEED.AT_PER);
    await addTx(courantId, 'income', 100);
    const support = await post(`/api/insurance/${perId}/supports`, {
      account_id: perId,
      name: 'Fonds euros',
      type: 'euro',
    });
    const versement = (amount: number, source_account_id: number | null) =>
      post(`/api/insurance/${perId}/versement`, {
        account_id: perId,
        support_id: support.id,
        amount,
        fees: 0,
        date: day('04-01'),
        source_account_id,
      });
    await versement(300, courantId);
    await versement(50, null);
    await post(`/api/insurance/${perId}/interets`, {
      account_id: perId,
      support_id: support.id,
      amount: 12,
      date: day('12-31'),
    });

    expect(await lastYear()).toMatchObject({
      start: 1000,
      end: 1162,
      income: 100,
      expense: 0,
      insurance: [{ account_id: perId, account_name: 'PER', gain: 12 }],
      other: 50,
    });
  });

  it('ne compte pas un transfert de titres entre comptes comme un gain ou une perte', async () => {
    const oldId = await createAccount('Ancien PEA', SEED.AT_BOURSE);
    const newId = await createAccount('Nouveau PEA', SEED.AT_BOURSE);
    await addTx(courantId, 'income', 100);
    await post(`/api/stocks/${oldId}/buy`, {
      ticker: 'AAPL',
      quantity: 10,
      price_per_share: 50,
      fees: 0,
      date: day('03-03'),
    });
    await post(`/api/stocks/${oldId}/transfer`, {
      to_account_id: newId,
      ticker: 'AAPL',
      quantity: 10,
      date: day('06-01'),
    });
    ctx.db
      .prepare(
        "INSERT INTO stock_price_history (ticker, date, price, currency) VALUES ('AAPL', ?, 80, 'EUR')",
      )
      .run(day('12-31'));

    // Transfert au prix d'achat : la hausse revient au compte qui détient les titres
    expect(await lastYear()).toMatchObject({
      investment: [{ account_id: newId, account_name: 'Nouveau PEA', gain: 300 }],
      other: 0,
    });
  });

  describe('prêts', () => {
    const createLoan = (opening_date: string, start_date: string) => {
      ctx.db
        .prepare(
          "INSERT INTO account_types (user_id, name, envelope_type) VALUES (?, 'Prêt', 'loan')",
        )
        .run(ctx.userId);
      return post('/api/loans', {
        name: 'Prêt',
        bank_id: SEED.BANK_ID,
        opening_date,
        principal_amount: 12000,
        interest_rate: 0,
        duration_months: 12,
        start_date,
        source_account_id: courantId,
        deposit_account_id: courantId,
      });
    };
    const lastYearDebt = async () => {
      const history = (await ctx.agent.get('/api/stats/balance-history')).body as {
        data: Array<{ year: string; prets: number }>;
      };
      return history.data.find((d) => d.year === String(LAST_YEAR))?.prets;
    };

    beforeEach(() => addTx(courantId, 'income', 100));

    it.each([
      ['dans la même année', day('06-01'), day('06-01')],
      ["avec une première échéance l'année suivante", day('12-15'), `${LAST_YEAR + 1}-01-15`],
    ])('un prêt débloqué ne change pas le patrimoine, %s', async (_cas, opening, start) => {
      await createLoan(opening, start);
      const year = await lastYear();
      expect(year.end - year.start).toBe(100);
      expect(year).toMatchObject({ income: 100, loans: 0, other: 0 });
      expect(await lastYearDebt()).toBe(-12000);
    });

    it('sans versement validé, la dette compte dès la première échéance', async () => {
      await createLoan(day('12-15'), `${LAST_YEAR + 1}-01-15`);
      ctx.db
        .prepare(
          'UPDATE transactions SET validated = 0 WHERE id IN (SELECT deposit_transaction_id FROM loans)',
        )
        .run();
      expect(Math.abs((await lastYearDebt()) ?? Number.NaN)).toBe(0);
    });
  });

  it('enchaîne les années et suit le graphe patrimoine', async () => {
    await addTx(courantId, 'income', 2000);
    const evolution = (await ctx.agent.get('/api/stats/wealth-evolution'))
      .body as WealthEvolutionYear[];
    const history = (await ctx.agent.get('/api/stats/balance-history')).body as {
      account_types: string[];
      data: Array<Record<string, number>>;
    };
    expect(evolution.map((y) => y.year)).toEqual([LAST_YEAR, LAST_YEAR + 1]);
    expect(evolution[1]).toMatchObject({ is_ytd: true, start: evolution[0].end });
    const chartTotals = history.data.map((point) =>
      history.account_types.reduce((sum, type) => sum + point[type], 0),
    );
    expect(evolution.map((y) => y.end)).toEqual(chartTotals);
  });
});
