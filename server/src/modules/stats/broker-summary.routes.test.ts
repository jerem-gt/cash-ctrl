import type { BrokerSummary } from '@cashctrl/types';
import supertest from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';

import { dateStr } from '../../lib/dateUtils.js';
import { createTestContext, type TestContext } from '../../tests/helpers/testApp.js';
import { SEED } from '../../tests/helpers/testDb.js';
import { computeWindow } from './broker-summary.repo.js';

// Date du jour `day` du mois situé `offset` mois avant le mois courant.
function monthDate(offset: number, day = 1): string {
  const now = new Date();
  return dateStr(new Date(now.getFullYear(), now.getMonth() - offset, day));
}

describe('GET /api/stats/broker-summary', () => {
  let ctx: TestContext;
  let accountId: number;

  function insertTx(opts: {
    type: 'income' | 'expense';
    amount: number;
    date: string;
    subcategoryId: number;
    validated?: number;
    userId?: number;
    account?: number;
    peer?: number | null;
  }): number {
    return Number(
      ctx.db
        .prepare(
          `INSERT INTO transactions (user_id, account_id, type, amount, description, subcategory_id, date, validated, transfer_peer_id)
           VALUES (?, ?, ?, ?, 'tx', ?, ?, ?, ?)`,
        )
        .run(
          opts.userId ?? ctx.userId,
          opts.account ?? accountId,
          opts.type,
          Math.round(opts.amount * 100),
          opts.subcategoryId,
          opts.date,
          opts.validated ?? 1,
          opts.peer ?? null,
        ).lastInsertRowid,
    );
  }

  async function get(): Promise<BrokerSummary> {
    const res = await ctx.agent.get('/api/stats/broker-summary');
    expect(res.status).toBe(200);
    return res.body as BrokerSummary;
  }

  beforeEach(async () => {
    ctx = await createTestContext();
    const acc = await ctx.agent.post('/api/accounts').send({
      name: 'Courant',
      bank_id: SEED.BANK_ID,
      account_type_id: SEED.AT_COURANT,
      opening_date: '2020-01-01',
      initial_balance: 0,
    });
    accountId = acc.body.id;
  });

  it('retourne 401 sans authentification', async () => {
    const res = await supertest(ctx.app).get('/api/stats/broker-summary');
    expect(res.status).toBe(401);
  });

  it('renvoie tout vide sans donnée', async () => {
    const body = await get();
    expect(body.months).toBe(0);
    expect(body.income).toEqual([]);
    expect(body.expense).toEqual([]);
    expect(body.income_history).toEqual([]);
    expect(body.loan_payments).toBe(0);
    expect(body.loans).toEqual([]);
  });

  it("totalise les revenus par année civile, sur l'année en cours et les trois précédentes", async () => {
    const year = new Date().getFullYear();
    const salary = (amount: number, date: string) =>
      insertTx({ type: 'income', amount, date, subcategoryId: SEED.SUBCAT_SALAIRE });
    salary(500, `${year - 4}-12-31`);
    salary(700, `${year - 3}-01-01`);
    salary(1000, `${year - 2}-01-01`);
    salary(2000, `${year - 1}-04-10`);
    salary(200, `${year - 1}-12-31`);
    salary(3000, `${year}-01-01`);
    salary(9000, `${year + 1}-01-01`);
    insertTx({
      type: 'expense',
      amount: 70,
      date: `${year - 1}-04-10`,
      subcategoryId: SEED.SUBCAT_LOYER,
    });

    const { income_history } = await get();
    expect(income_history).toEqual(
      [
        [year - 3, 700],
        [year - 2, 1000],
        [year - 1, 2200],
        [year, 3000],
      ].map(([y, total]) => ({
        subcategory_id: SEED.SUBCAT_SALAIRE,
        subcategory: 'Salaire',
        year: String(y),
        total,
      })),
    );
  });

  it('agrège 12 mois complets par sous-catégorie', async () => {
    insertTx({
      type: 'income',
      amount: 2000,
      date: monthDate(12),
      subcategoryId: SEED.SUBCAT_SALAIRE,
    });
    insertTx({
      type: 'income',
      amount: 2100,
      date: monthDate(1),
      subcategoryId: SEED.SUBCAT_SALAIRE,
    });
    insertTx({
      type: 'expense',
      amount: 700,
      date: monthDate(2),
      subcategoryId: SEED.SUBCAT_LOYER,
    });
    insertTx({
      type: 'expense',
      amount: 50,
      date: monthDate(2),
      subcategoryId: SEED.SUBCAT_CINEMA,
    });

    const body = await get();
    expect(body.months).toBe(12);
    expect(body.from).toBe(monthDate(12, 1));
    const now = new Date();
    expect(body.to).toBe(dateStr(new Date(now.getFullYear(), now.getMonth(), 0)));
    expect(body.income).toEqual([
      {
        subcategory_id: SEED.SUBCAT_SALAIRE,
        subcategory: 'Salaire',
        category_id: 2,
        category: 'Revenus du travail',
        total: 4100,
      },
    ]);
    expect(body.expense.map((l) => [l.subcategory, l.total])).toEqual([
      ['Loyer', 700],
      ['Cinéma', 50],
    ]);
  });

  it('réduit la fenêtre à un historique court, sans le premier mois entamé', async () => {
    insertTx({
      type: 'income',
      amount: 1000,
      date: monthDate(4, 20),
      subcategoryId: SEED.SUBCAT_SALAIRE,
    });
    insertTx({
      type: 'income',
      amount: 1000,
      date: monthDate(1, 5),
      subcategoryId: SEED.SUBCAT_SALAIRE,
    });

    const body = await get();
    expect(body.months).toBe(3);
    expect(body.from).toBe(monthDate(3, 1));
    expect(body.income[0].total).toBe(1000);
  });

  it('exclut le mois en cours et les transactions plus anciennes que la fenêtre', async () => {
    insertTx({
      type: 'income',
      amount: 1000,
      date: monthDate(2),
      subcategoryId: SEED.SUBCAT_SALAIRE,
    });
    insertTx({
      type: 'income',
      amount: 999,
      date: monthDate(0, 1),
      subcategoryId: SEED.SUBCAT_SALAIRE,
    });
    insertTx({
      type: 'income',
      amount: 500,
      date: monthDate(14),
      subcategoryId: SEED.SUBCAT_SALAIRE,
    });

    const body = await get();
    expect(body.months).toBe(12);
    expect(body.income[0].total).toBe(1000);
  });

  it('ne compte aucun mois si seul le mois en cours a des transactions', async () => {
    insertTx({
      type: 'income',
      amount: 1000,
      date: monthDate(0, 1),
      subcategoryId: SEED.SUBCAT_SALAIRE,
    });
    const body = await get();
    expect(body.months).toBe(0);
    expect(body.income).toEqual([]);
  });

  it('ignore les non validées et les transferts', async () => {
    insertTx({
      type: 'income',
      amount: 300,
      date: monthDate(1),
      subcategoryId: SEED.SUBCAT_SALAIRE,
    });
    insertTx({
      type: 'income',
      amount: 400,
      date: monthDate(1),
      subcategoryId: SEED.SUBCAT_SALAIRE,
      validated: 0,
    });
    const peer = insertTx({
      type: 'expense',
      amount: 900,
      date: monthDate(1),
      subcategoryId: SEED.SUBCAT_TRANSFERT,
    });
    const incomePeer = insertTx({
      type: 'income',
      amount: 900,
      date: monthDate(1),
      subcategoryId: SEED.SUBCAT_TRANSFERT,
      peer,
    });
    ctx.db
      .prepare('UPDATE transactions SET transfer_peer_id = ? WHERE id = ?')
      .run(incomePeer, peer);

    const body = await get();
    expect(body.income.map((l) => l.total)).toEqual([300]);
    expect(body.expense).toEqual([]);
  });

  it('répartit une transaction ventilée sur ses sous-catégories', async () => {
    const id = insertTx({
      type: 'expense',
      amount: 100,
      date: monthDate(1),
      subcategoryId: SEED.SUBCAT_SUPERMARCHE,
    });
    const split = ctx.db.prepare(
      'INSERT INTO transaction_splits (user_id, transaction_id, subcategory_id, amount) VALUES (?, ?, ?, ?)',
    );
    split.run(ctx.userId, id, SEED.SUBCAT_SUPERMARCHE, 6000);
    split.run(ctx.userId, id, SEED.SUBCAT_CINEMA, 4000);

    const body = await get();
    expect(body.expense.map((l) => [l.subcategory, l.total])).toEqual([
      ['Supermarché', 60],
      ['Cinéma', 40],
    ]);
  });

  it('renvoie une ligne non catégorisée avec subcategory_id null', async () => {
    ctx.db
      .prepare(
        `INSERT INTO transactions (user_id, account_id, type, amount, description, date, validated)
         VALUES (?, ?, 'expense', 2500, 'sans cat', ?, 1)`,
      )
      .run(ctx.userId, accountId, monthDate(1));
    const body = await get();
    expect(body.expense).toEqual([
      { subcategory_id: null, subcategory: '', category_id: null, category: '', total: 25 },
    ]);
  });

  it("n'inclut pas les données d'un autre utilisateur", async () => {
    const other = Number(
      ctx.db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run('other', 'x')
        .lastInsertRowid,
    );
    const otherAccount = Number(
      ctx.db
        .prepare(
          'INSERT INTO accounts (user_id, name, bank_id, account_type_id, opening_date) VALUES (?, ?, ?, ?, ?)',
        )
        .run(other, 'Autre', SEED.BANK_ID, SEED.AT_COURANT, '2020-01-01').lastInsertRowid,
    );
    insertTx({
      type: 'income',
      amount: 5000,
      date: monthDate(6),
      subcategoryId: SEED.SUBCAT_SALAIRE,
      userId: other,
      account: otherAccount,
    });
    insertTx({
      type: 'income',
      amount: 100,
      date: monthDate(1),
      subcategoryId: SEED.SUBCAT_SALAIRE,
    });

    const body = await get();
    expect(body.months).toBe(1);
    expect(body.income.map((l) => l.total)).toEqual([100]);
  });

  describe('prêts', () => {
    let loanId: number;
    let loanAccountId: number;
    let installments: Array<{
      id: number;
      due_date: string;
      total_amount: number;
      principal_amount: number;
    }>;

    function markPaid(count: number) {
      for (const inst of installments.slice(0, count)) {
        const txId = insertTx({
          type: 'expense',
          amount: inst.total_amount,
          date: inst.due_date,
          subcategoryId: SEED.SUBCAT_AUTRE,
          account: loanAccountId,
        });
        ctx.db
          .prepare('UPDATE loan_installments SET transaction_id = ? WHERE id = ?')
          .run(txId, inst.id);
      }
    }

    beforeEach(async () => {
      ctx.db
        .prepare(
          "INSERT INTO account_types (user_id, name, envelope_type) VALUES (?, 'Prêt', 'loan')",
        )
        .run(ctx.userId);
      const res = await ctx.agent.post('/api/loans').send({
        name: 'Prêt immo',
        bank_id: SEED.BANK_ID,
        opening_date: monthDate(6),
        principal_amount: 12000,
        interest_rate: 0.12,
        duration_months: 12,
        start_date: '2099-02-01',
        source_account_id: accountId,
        deposit_account_id: accountId,
      });
      loanId = res.body.id;
      loanAccountId = res.body.account_id;
      const inst = await ctx.agent.get(`/api/loans/${loanId}/installments`);
      installments = inst.body;
    });

    it('exclut les intérêts écrits sur le compte-prêt des charges', async () => {
      insertTx({
        type: 'expense',
        amount: 10,
        date: monthDate(1),
        subcategoryId: SEED.SUBCAT_CINEMA,
      });
      const body = await get();
      expect(body.expense.map((l) => l.subcategory)).toEqual(['Cinéma']);
    });

    it('calcule le capital restant dû hors intérêts, la prochaine mensualité et la fin', async () => {
      markPaid(3);
      const paid = installments.slice(0, 3).reduce((s, i) => s + i.principal_amount, 0);

      const { loans } = await get();
      expect(loans).toHaveLength(1);
      expect(loans[0]).toMatchObject({
        account_id: loanAccountId,
        name: 'Prêt immo',
        bank: 'DefaultBank',
        interest_rate: 0.12,
        monthly_payment: installments[3].total_amount,
        end_date: installments[11].due_date,
      });
      expect(loans[0].remaining_principal).toBeCloseTo(12000 - paid, 2);
    });

    it("compte tout le capital tant qu'aucune échéance n'est payée", async () => {
      const { loans } = await get();
      expect(loans[0].remaining_principal).toBeCloseTo(12000, 2);
    });

    it('totalise les échéances payées sur la période, même pour un prêt soldé', async () => {
      insertTx({
        type: 'income',
        amount: 1000,
        date: monthDate(3),
        subcategoryId: SEED.SUBCAT_SALAIRE,
      });
      expect((await get()).loan_payments).toBe(0);

      markPaid(12);
      const pay = ctx.db.prepare(
        'UPDATE transactions SET date = ? WHERE id = (SELECT transaction_id FROM loan_installments WHERE id = ?)',
      );
      pay.run(monthDate(2), installments[0].id);
      pay.run(monthDate(1), installments[1].id);
      pay.run(monthDate(0), installments[2].id);

      const body = await get();
      expect(body.loans).toEqual([]);
      expect(body.loan_payments).toBeCloseTo(
        installments[0].total_amount + installments[1].total_amount,
        2,
      );
    });

    it('omet un prêt terminé', async () => {
      markPaid(12);
      const { loans } = await get();
      expect(loans).toEqual([]);
    });

    it('omet un prêt dont le compte est clôturé', async () => {
      ctx.db
        .prepare("UPDATE accounts SET closed_at = '2025-01-01' WHERE id = ?")
        .run(loanAccountId);
      const { loans } = await get();
      expect(loans).toEqual([]);
    });
  });
});

describe('computeWindow', () => {
  it('limite à 12 mois et fixe le dernier mois complet', () => {
    const w = computeWindow(new Date(2026, 11, 19), '2020-01-03');
    expect(w).toEqual({ from: '2025-12-01', to: '2026-11-30', months: 12 });
  });

  it("gère le passage d'année avec un historique court", () => {
    const w = computeWindow(new Date(2026, 1, 5), '2025-11-01');
    expect(w).toEqual({ from: '2025-11-01', to: '2026-01-31', months: 3 });
  });

  it('ignore un premier mois entamé après le 1er', () => {
    const w = computeWindow(new Date(2026, 1, 5), '2025-11-20');
    expect(w).toEqual({ from: '2025-12-01', to: '2026-01-31', months: 2 });
  });

  it('ne compte aucun mois si le seul mois passé est incomplet', () => {
    expect(computeWindow(new Date(2026, 1, 5), '2026-01-20').months).toBe(0);
  });
});
