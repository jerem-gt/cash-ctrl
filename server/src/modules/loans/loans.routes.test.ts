import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { dateStr } from '../../lib/dateUtils.js';
import { createTestContext, type TestContext } from '../../tests/helpers/testApp.js';
import { SEED } from '../../tests/helpers/testDb.js';

describe('/api/loans', () => {
  let ctx: TestContext;
  let sourceAccountId: number;
  let depositAccountId: number;

  beforeAll(async () => {
    ctx = await createTestContext();
    ctx.db
      .prepare(
        "INSERT INTO account_types (user_id, name, envelope_type) VALUES (?, 'Prêt', 'loan')",
      )
      .run(ctx.userId);

    const src = await ctx.agent.post('/api/accounts').send({
      name: 'Compte courant source',
      bank_id: SEED.BANK_ID,
      account_type_id: SEED.AT_COURANT,
      initial_balance: 10000,
      opening_date: '2024-01-01',
    });
    sourceAccountId = src.body.id;

    const dep = await ctx.agent.post('/api/accounts').send({
      name: 'Compte courant dépôt',
      bank_id: SEED.BANK_ID,
      account_type_id: SEED.AT_COURANT,
      initial_balance: 0,
      opening_date: '2024-01-01',
    });
    depositAccountId = dep.body.id;
  });

  // --- Creation ---------------------------------------------------------------

  describe('POST /', () => {
    it('cree un pret et genere le bon nombre de mensualites', async () => {
      const res = await ctx.agent.post('/api/loans').send({
        name: 'Pret test',
        bank_id: SEED.BANK_ID,
        opening_date: '2024-01-01',
        principal_amount: 12000,
        interest_rate: 0.12,
        duration_months: 12,
        start_date: '2099-02-01',
        source_account_id: sourceAccountId,
        deposit_account_id: depositAccountId,
      });

      expect(res.status).toBe(201);
      expect(res.body.principal_amount).toBe(12000);
      expect(res.body.duration_months).toBe(12);
      expect(res.body.account_id).toBeGreaterThan(0);
      expect(res.body.source_account_id).toBe(sourceAccountId);

      const instRes = await ctx.agent.get(`/api/loans/${res.body.id}/installments`);
      expect(instRes.body).toHaveLength(12);
    });

    it('calcule la mensualite a 0% comme principal divise par duree', async () => {
      const res = await ctx.agent.post('/api/loans').send({
        name: 'Pret sans interets',
        bank_id: SEED.BANK_ID,
        opening_date: '2024-01-01',
        principal_amount: 1200,
        interest_rate: 0,
        duration_months: 12,
        start_date: '2099-02-01',
        source_account_id: sourceAccountId,
        deposit_account_id: depositAccountId,
      });

      expect(res.status).toBe(201);
      expect(res.body.monthly_payment).toBe(100);
    });

    it("la somme des capitaux de l'echeancier est egale au capital emprunte", async () => {
      const res = await ctx.agent.post('/api/loans').send({
        name: 'Pret amortissement',
        bank_id: SEED.BANK_ID,
        opening_date: '2024-01-01',
        principal_amount: 12000,
        interest_rate: 0.06,
        duration_months: 24,
        start_date: '2099-02-01',
        source_account_id: sourceAccountId,
        deposit_account_id: depositAccountId,
      });

      expect(res.status).toBe(201);
      const instRes = await ctx.agent.get(`/api/loans/${res.body.id}/installments`);
      const totalPrincipal = (instRes.body as { principal_amount: number }[]).reduce(
        (sum, i) => sum + i.principal_amount,
        0,
      );
      expect(Math.abs(totalPrincipal - 12000)).toBeLessThan(0.02);
    });

    it('cree un transfert de versement entre le compte-pret et le compte credite', async () => {
      const res = await ctx.agent.post('/api/loans').send({
        name: 'Pret avec versement',
        bank_id: SEED.BANK_ID,
        opening_date: '2024-03-01',
        principal_amount: 5000,
        interest_rate: 0.05,
        duration_months: 12,
        start_date: '2099-04-01',
        source_account_id: sourceAccountId,
        deposit_account_id: depositAccountId,
      });
      expect(res.status).toBe(201);

      // Income sur le compte crédité
      const txDep = await ctx.agent.get(`/api/transactions?account_id=${depositAccountId}`);
      const income = (
        txDep.body.data as {
          type: string;
          amount: number;
          date: string;
          transfer_peer_id: number | null;
        }[]
      ).find((t) => t.type === 'income' && t.amount === 5000);
      expect(income).toBeDefined();
      expect(income?.date).toBe('2024-03-01');
      expect(income?.transfer_peer_id).not.toBeNull();

      // Expense sur le compte-prêt
      const loanAccountId = res.body.account_id;
      const txLoan = await ctx.agent.get(`/api/transactions?account_id=${loanAccountId}`);
      const expense = (txLoan.body.data as { type: string; amount: number }[]).find(
        (t) => t.type === 'expense' && t.amount === 5000,
      );
      expect(expense).toBeDefined();
    });

    it('retourne 400 pour un payload invalide', async () => {
      const res = await ctx.agent.post('/api/loans').send({
        name: '',
        principal_amount: -1,
        duration_months: 0,
      });
      expect(res.status).toBe(400);
    });
  });

  // --- Recuperation par compte ------------------------------------------------

  describe('GET /account/:accountId', () => {
    let loanAccountId: number;

    beforeAll(async () => {
      const createRes = await ctx.agent.post('/api/loans').send({
        name: 'Pret immo',
        bank_id: SEED.BANK_ID,
        opening_date: '2024-01-01',
        principal_amount: 200000,
        interest_rate: 0.035,
        duration_months: 240,
        start_date: '2099-02-01',
        source_account_id: sourceAccountId,
        deposit_account_id: depositAccountId,
      });
      loanAccountId = createRes.body.account_id;
    });

    it('retourne le pret associe au compte', async () => {
      const res = await ctx.agent.get(`/api/loans/account/${loanAccountId}`);
      expect(res.status).toBe(200);
      expect(res.body.principal_amount).toBe(200000);
      expect(res.body.account_id).toBe(loanAccountId);
    });

    it('retourne 404 pour un compte sans pret', async () => {
      const res = await ctx.agent.get(`/api/loans/account/${sourceAccountId}`);
      expect(res.status).toBe(404);
    });
  });

  // --- Mise a jour ------------------------------------------------------------

  describe('PATCH /:loanId', () => {
    let loanId: number;
    let loanAccountId: number;

    beforeAll(async () => {
      const createRes = await ctx.agent.post('/api/loans').send({
        name: 'Pret a modifier',
        bank_id: SEED.BANK_ID,
        opening_date: '2024-01-01',
        principal_amount: 5000,
        interest_rate: 0.05,
        duration_months: 24,
        start_date: '2099-02-01',
        source_account_id: sourceAccountId,
        deposit_account_id: depositAccountId,
      });
      loanId = createRes.body.id;
      loanAccountId = createRes.body.account_id;
    });

    it('met a jour le nom et la date du compte associe', async () => {
      const res = await ctx.agent.patch(`/api/loans/${loanId}`).send({
        name: 'Nom modifie',
        bank_id: SEED.BANK_ID,
        opening_date: '2024-06-01',
        source_account_id: sourceAccountId,
        deposit_account_id: depositAccountId,
      });

      expect(res.status).toBe(200);

      const accRes = await ctx.agent.get('/api/accounts');
      const account = (accRes.body as { id: number; name: string; opening_date: string }[]).find(
        (a) => a.id === loanAccountId,
      );
      expect(account?.name).toBe('Nom modifie');
      expect(account?.opening_date).toBe('2024-06-01');
    });

    it('retourne 400 pour un payload invalide', async () => {
      const res = await ctx.agent.patch(`/api/loans/${loanId}`).send({ name: '' });
      expect(res.status).toBe(400);
    });

    it('retourne 404 pour un pret inconnu', async () => {
      const res = await ctx.agent.patch('/api/loans/99999').send({
        name: 'Test',
        bank_id: SEED.BANK_ID,
        opening_date: '2024-01-01',
        source_account_id: sourceAccountId,
        deposit_account_id: depositAccountId,
      });
      expect(res.status).toBe(404);
    });
  });

  // --- Echeancier -------------------------------------------------------------

  describe('GET /:loanId/installments', () => {
    let loanId: number;

    beforeAll(async () => {
      // Future start_date keeps generateScheduledTransactions from pre-linking transactions
      const createRes = await ctx.agent.post('/api/loans').send({
        name: 'Pret echeancier',
        bank_id: SEED.BANK_ID,
        opening_date: '2024-01-01',
        principal_amount: 12000,
        interest_rate: 0.06,
        duration_months: 12,
        start_date: '2099-01-01',
        source_account_id: sourceAccountId,
        deposit_account_id: depositAccountId,
      });
      loanId = createRes.body.id;
    });

    it('retourne toutes les mensualites dans le bon ordre', async () => {
      const res = await ctx.agent.get(`/api/loans/${loanId}/installments`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(12);
      expect(res.body[0].installment_number).toBe(1);
      expect(res.body[11].installment_number).toBe(12);
    });

    it('les dates progressent mensuellement depuis start_date', async () => {
      const res = await ctx.agent.get(`/api/loans/${loanId}/installments`);
      expect(res.body[0].due_date).toBe('2099-01-01');
      expect(res.body[1].due_date).toBe('2099-02-01');
      expect(res.body[11].due_date).toBe('2099-12-01');
    });

    it('les interets de la premiere mensualite egale principal x taux mensuel', async () => {
      const res = await ctx.agent.get(`/api/loans/${loanId}/installments`);
      // 12 000 x (6% / 12) = 60
      expect(res.body[0].interest_amount).toBe(60);
    });

    it('les mensualites ne sont pas encore liees a une transaction', async () => {
      const res = await ctx.agent.get(`/api/loans/${loanId}/installments`);
      expect(res.body[0].transaction_id).toBeNull();
      expect(res.body[0].transaction_validated).toBeNull();
    });
  });

  // --- Modification mensualite ------------------------------------------------

  describe('PATCH /:loanId/installments/:installmentId', () => {
    let loanId: number;
    let installmentId: number;

    beforeAll(async () => {
      const createRes = await ctx.agent.post('/api/loans').send({
        name: 'Pret modif mensualite',
        bank_id: SEED.BANK_ID,
        opening_date: '2024-01-01',
        principal_amount: 6000,
        interest_rate: 0,
        duration_months: 6,
        start_date: '2099-01-01',
        source_account_id: sourceAccountId,
        deposit_account_id: depositAccountId,
      });
      loanId = createRes.body.id;

      const instRes = await ctx.agent.get(`/api/loans/${loanId}/installments`);
      installmentId = instRes.body[0].id;
    });

    it('met a jour la date et le montant de la mensualite', async () => {
      const res = await ctx.agent
        .patch(`/api/loans/${loanId}/installments/${installmentId}`)
        .send({ due_date: '2099-03-15', total_amount: 1100 });

      expect(res.status).toBe(200);
      expect(res.body.due_date).toBe('2099-03-15');
      expect(res.body.total_amount).toBe(1100);
    });

    it('retourne 400 pour un montant negatif', async () => {
      const res = await ctx.agent
        .patch(`/api/loans/${loanId}/installments/${installmentId}`)
        .send({ due_date: '2099-03-01', total_amount: -100 });
      expect(res.status).toBe(400);
    });

    it('retourne 404 pour une mensualite inconnue', async () => {
      const res = await ctx.agent
        .patch(`/api/loans/${loanId}/installments/99999`)
        .send({ due_date: '2099-03-01', total_amount: 1000 });
      expect(res.status).toBe(404);
    });
  });

  // --- Intérêts par mensualité ---------------------------------------------------

  describe("part d'intérêts des mensualités", () => {
    interface Tx {
      id: number;
      type: string;
      amount: number;
      date: string;
      description: string;
      validated: number;
      transfer_peer_id: number | null;
    }
    let loanId: number;
    let loanAccountId: number;

    const txs = async () =>
      (await ctx.agent.get(`/api/transactions?account_id=${loanAccountId}`)).body.data as Tx[];
    const find = async (prefix: string) =>
      (await txs()).find((t) => t.description.startsWith(prefix));
    const account = async () =>
      (
        (await ctx.agent.get('/api/accounts')).body as {
          id: number;
          balance: number;
          capital_restant_du: number;
        }[]
      ).find((a) => a.id === loanAccountId)!;

    beforeEach(async () => {
      // 12 000 € à 12 % : 120 € d'intérêts et 946,19 € de capital sur la 1re mensualité
      const today = dateStr(new Date());
      const res = await ctx.agent.post('/api/loans').send({
        name: 'Pret interets',
        bank_id: SEED.BANK_ID,
        opening_date: today,
        principal_amount: 12000,
        interest_rate: 0.12,
        duration_months: 12,
        start_date: today,
        source_account_id: sourceAccountId,
        deposit_account_id: depositAccountId,
      });
      loanId = res.body.id;
      loanAccountId = res.body.account_id;
    });

    it("n'inscrit aucune dépense globale : le solde part du capital emprunté", async () => {
      expect(await find('Intérêts —')).toBeUndefined();
      expect((await account()).balance).toBe(-12000);
      expect(await find('Intérêts n°1')).toMatchObject({
        type: 'expense',
        amount: 120,
        validated: 0,
      });
    });

    it('valider la mensualité ou sa part valide les deux : solde = capital restant dû', async () => {
      const payment = (await find('Mensualité n°1'))!;
      await ctx.agent.patch(`/api/transactions/${payment.id}/validate`).send({ validated: true });
      expect((await find('Intérêts n°1'))!.validated).toBe(1);
      const after = await account();
      expect(after.balance).toBe(-after.capital_restant_du);
      expect(after.balance).toBeCloseTo(-11053.81, 2);

      const interest = (await find('Intérêts n°1'))!;
      await ctx.agent.patch(`/api/transactions/${interest.id}/validate`).send({ validated: false });
      expect((await find('Mensualité n°1'))!.validated).toBe(0);
      expect((await account()).balance).toBe(-12000);
    });

    it("ne demande pas de valider la part d'intérêts séparément", async () => {
      const res = await ctx.agent.get('/api/stats');
      const descriptions = (res.body.to_validate as Tx[]).map((t) => t.description);
      expect(descriptions.some((d) => d.startsWith('Mensualité n°1'))).toBe(true);
      expect(descriptions.some((d) => d.startsWith('Intérêts n°'))).toBe(false);
    });

    it("supprimer la mensualité supprime sa part d'intérêts", async () => {
      const payment = (await find('Mensualité n°1'))!;
      const res = await ctx.agent.delete(`/api/transfers/${payment.id}`);
      expect(res.status).toBe(204);
      expect(await find('Intérêts n°1')).toBeUndefined();
    });

    it("modifier l'échéance ajuste la date et le coût, pas le capital", async () => {
      const list = await ctx.agent.get(`/api/loans/${loanId}/installments`);
      const first = list.body[0];
      const res = await ctx.agent
        .patch(`/api/loans/${loanId}/installments/${first.id}`)
        .send({ due_date: '2024-03-15', total_amount: first.total_amount + 10 });
      expect(res.body.interest_amount).toBe(130);
      expect(res.body.principal_amount).toBe(first.principal_amount);
      expect(await find('Intérêts n°1')).toMatchObject({ amount: 130, date: '2024-03-15' });

      // Mensualité égale au capital : plus de part d'intérêts, puis elle revient
      const patch = (total: number) =>
        ctx.agent
          .patch(`/api/loans/${loanId}/installments/${first.id}`)
          .send({ due_date: '2024-03-15', total_amount: total });
      await patch(first.principal_amount);
      expect(await find('Intérêts n°1')).toBeUndefined();
      await patch(first.total_amount);
      expect(await find('Intérêts n°1')).toMatchObject({ amount: 120 });
    });

    it("refuse de modifier ou supprimer la part d'intérêts seule", async () => {
      const interest = (await find('Intérêts n°1'))!;
      const put = await ctx.agent.put(`/api/transactions/${interest.id}`).send({
        account_id: loanAccountId,
        type: 'expense',
        amount: 50,
        description: 'x',
        subcategory_id: SEED.SUBCAT_AUTRE,
        date: '2024-01-01',
        payment_method_id: SEED.PM_CARTE,
      });
      const del = await ctx.agent.delete(`/api/transactions/${interest.id}`);
      for (const res of [put, del]) {
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('transaction.is_loan_interest');
      }
      expect(await find('Intérêts n°1')).toMatchObject({ amount: 120 });
    });

    it("modifier le virement de la mensualité ajuste l'échéance et sa part d'intérêts", async () => {
      const payment = (await find('Mensualité n°1'))!;
      const put = (amount: number, extra = {}) =>
        ctx.agent.put(`/api/transfers/${payment.id}`).send({
          amount,
          description: payment.description,
          date: '2024-03-15',
          validated: true,
          ...extra,
        });

      expect((await put(payment.amount + 10)).status).toBe(200);
      expect(await find('Intérêts n°1')).toMatchObject({
        amount: 130,
        date: '2024-03-15',
        validated: 1,
      });
      const list = await ctx.agent.get(`/api/loans/${loanId}/installments`);
      expect(list.body[0]).toMatchObject({
        total_amount: payment.amount + 10,
        interest_amount: 130,
      });
      const after = await account();
      expect(after.balance).toBe(-after.capital_restant_du);

      // Versement inférieur au capital : aucun intérêt
      await put(900);
      expect(await find('Intérêts n°1')).toBeUndefined();

      const moved = await put(payment.amount, {
        from_account_id: sourceAccountId,
        to_account_id: depositAccountId,
      });
      expect(moved.status).toBe(400);
      expect(moved.body.error.code).toBe('transfer.loan_account_locked');
    });

    it("compte les intérêts dans les dépenses de l'année de la mensualité", async () => {
      const expenses = async (year: number) => {
        const res = await ctx.agent.get(
          `/api/stats/report?year=${year}&account_id=${loanAccountId}`,
        );
        return (res.body as { expense_total: number }).expense_total;
      };
      const payment = (await find('Mensualité n°1'))!;
      await ctx.agent.put(`/api/transfers/${payment.id}`).send({
        amount: payment.amount,
        description: payment.description,
        date: '2023-03-15',
        validated: true,
      });
      expect(await expenses(2023)).toBe(120);
      expect(await expenses(2022)).toBe(0);
    });

    it("exporte le lien entre la mensualité et sa part d'intérêts", async () => {
      const res = await ctx.agent.get('/api/export/json-full');
      const exported = (
        res.body.loans as {
          id: number;
          installments: { installment_number: number; interest_transaction_id: number | null }[];
        }[]
      ).find((l) => l.id === loanId)!;
      const first = exported.installments.find((i) => i.installment_number === 1)!;
      expect(first.interest_transaction_id).toBe((await find('Intérêts n°1'))!.id);
    });

    it('supprimer le compte du prêt ne laisse aucune transaction orpheline', async () => {
      const res = await ctx.agent.delete(`/api/accounts/${loanAccountId}`);
      expect(res.status).toBe(204);
      const left = ctx.db
        .prepare('SELECT COUNT(*) FROM transactions WHERE account_id = ?')
        .pluck()
        .get(loanAccountId);
      expect(left).toBe(0);
      expect(ctx.db.pragma('foreign_key_check')).toEqual([]);
    });
  });
});
