import type { LoanPrepayment, LoanPrepaymentPreview } from '@cashctrl/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { generateScheduledTransactions } from '../../lib/generateScheduled.js';
import { createTestContext, type TestContext } from '../../tests/helpers/testApp.js';
import { SEED } from '../../tests/helpers/testDb.js';
import { scheduledCreate } from '../scheduled/scheduled.service.js';
import type { CreateScheduledInput } from '../scheduled/scheduled.types.js';

interface Inst {
  id: number;
  installment_number: number;
  due_date: string;
  total_amount: number;
  principal_amount: number;
  interest_amount: number;
  transaction_id: number | null;
}
interface Account {
  id: number;
  balance: number;
  capital_restant_du: number | null;
  closed_at: string | null;
}

describe('/api/loans/:loanId/prepayments', () => {
  let ctx: TestContext;
  let sourceId: number;
  let loanId: number;
  let loanAccountId: number;

  const TODAY = '2026-06-20';
  const body = (extra = {}) => ({
    date: TODAY,
    amount: 5000,
    source_account_id: sourceId,
    ...extra,
  });
  const url = (path = '') => `/api/loans/${loanId}/prepayments${path}`;
  const post = (extra = {}) => ctx.agent.post(url()).send(body(extra));
  const preview = async (extra = {}) =>
    (await ctx.agent.post(url('/preview')).send(body(extra))).body as LoanPrepaymentPreview;
  const installments = async () =>
    (await ctx.agent.get(`/api/loans/${loanId}/installments`)).body as Inst[];
  const plan = async () =>
    (await installments()).map((i) => [
      i.installment_number,
      i.due_date,
      i.total_amount,
      i.principal_amount,
      i.interest_amount,
    ]);
  const account = async (id = loanAccountId) =>
    ((await ctx.agent.get('/api/accounts')).body as Account[]).find((a) => a.id === id)!;
  const validate = (txId: number) => ctx.agent.patch(`/api/transactions/${txId}/validate`);
  const setValidated = (txId: number, validated: boolean) => validate(txId).send({ validated });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T12:00:00`) });
    ctx = await createTestContext();
    ctx.db
      .prepare(
        "INSERT INTO account_types (user_id, name, envelope_type) VALUES (?, 'Prêt', 'loan')",
      )
      .run(ctx.userId);
    const src = await ctx.agent.post('/api/accounts').send({
      name: 'Courant',
      bank_id: SEED.BANK_ID,
      account_type_id: SEED.AT_COURANT,
      initial_balance: 50000,
      opening_date: '2026-01-01',
    });
    sourceId = (src.body as Account).id;
    const loan = await ctx.agent.post('/api/loans').send({
      name: 'Auto',
      bank_id: SEED.BANK_ID,
      opening_date: '2026-04-10',
      principal_amount: 12000,
      interest_rate: 0.12,
      duration_months: 12,
      start_date: '2026-05-10',
      source_account_id: sourceId,
      deposit_account_id: sourceId,
    });
    ({ id: loanId, account_id: loanAccountId } = loan.body as { id: number; account_id: number });
    for (const inst of (await installments()).slice(0, 2)) {
      expect((await setValidated(inst.transaction_id!, true)).status).toBeLessThan(300);
    }
  });

  afterEach(() => vi.useRealTimers());

  it('simule sans rien enregistrer, avec les intérêts courus au prorata', async () => {
    const before = await plan();
    const res = await preview({ fees: 20 });
    expect(res).toMatchObject({
      is_full: false,
      remaining_before: 10098.16,
      remaining_after: 5098.16,
      monthly_payment_after: res.monthly_payment_before,
      end_date_before: '2027-04-10',
      installments_before: 10,
      accrued_interest_due: 33.66, // 10 jours sur 30
      total_debited: 5053.66,
    });
    expect(res.installments_after).toBeLessThan(10);
    expect(res.end_date_after < '2027-04-10').toBe(true);
    expect(res.interest_saved).toBeGreaterThan(0);
    expect(await plan()).toEqual(before);
    expect((await ctx.agent.get(url())).body).toEqual([]);
  });

  it('partiel : débite, recalcule la suite et garde les échéances payées', async () => {
    const before = await plan();
    const source = await account(sourceId);
    const res = await post({ fees: 20 });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ amount: 5000, fees: 20, accrued_interest: 33.66, is_full: 0 });

    const after = await plan();
    expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
    expect(after.length).toBeLessThan(before.length);
    const loan = await account();
    expect(loan).toMatchObject({ capital_restant_du: 5098.16, balance: -5098.16 });
    expect(source.balance - (await account(sourceId)).balance).toBeCloseTo(5053.66, 2);
  });

  it('partiel en réduisant la mensualité : même date de fin', async () => {
    await post({ mode: 'payment' });
    const rows = await installments();
    expect(rows).toHaveLength(12);
    expect(rows.at(-1)!.due_date).toBe('2027-04-10');
    expect(rows[2].total_amount).toBeLessThan(rows[1].total_amount);
  });

  it("annuler rétablit exactement l'échéancier, les soldes et les opérations", async () => {
    const count = () => ctx.db.prepare('SELECT COUNT(*) FROM transactions').pluck().get() as number;
    const before = { plan: await plan(), loan: await account(), src: await account(sourceId) };
    const txBefore = count();
    const { body: created } = await post({ fees: 20, mode: 'payment' });
    const res = await ctx.agent.delete(url(`/${(created as LoanPrepayment).id}`));
    expect(res.status).toBe(204);
    expect(await plan()).toEqual(before.plan);
    expect(await account()).toEqual(before.loan);
    expect(await account(sourceId)).toEqual(before.src);
    expect(count()).toBe(txBefore);
    expect((await ctx.agent.get(url())).body).toEqual([]);
  });

  it('tout solder clôture le compte à zéro, annuler le rouvre', async () => {
    const before = await plan();
    const { body: created, status } = await post({ amount: 10098.16 });
    expect(status).toBe(201);
    expect(created).toMatchObject({ is_full: 1 });
    expect(await account()).toMatchObject({
      balance: 0,
      capital_restant_du: 0,
      closed_at: TODAY,
    });
    expect(await installments()).toHaveLength(2);

    const reopen = await ctx.agent.post(`/api/accounts/${loanAccountId}/reopen`);
    expect(reopen.status).toBe(409);
    expect(reopen.body.error.code).toBe('loan.reopen_requires_cancel');
    const again = await post({ amount: 1 });
    expect(again.body.error.code).toBe('loan.closed');

    await ctx.agent.delete(url(`/${(created as LoanPrepayment).id}`)).expect(204);
    expect((await account()).closed_at).toBeNull();
    expect(await plan()).toEqual(before);
  });

  it("n'annule que le dernier, et pas après une échéance payée", async () => {
    const first = (await post({ amount: 1000 })).body as LoanPrepayment;
    const second = (await post({ amount: 1000 })).body as LoanPrepayment;
    const locked = await ctx.agent.delete(url(`/${first.id}`));
    expect(locked.status).toBe(409);
    expect(locked.body.error.code).toBe('loan.prepayment_locked');

    vi.setSystemTime(new Date('2026-07-12T12:00:00'));
    generateScheduledTransactions(ctx.userId, ctx.db);
    vi.setSystemTime(new Date(`${TODAY}T12:00:00`)); // la session de test aurait expiré
    const third = (await installments())[2];
    await setValidated(third.transaction_id!, true);
    const paid = await ctx.agent.delete(url(`/${second.id}`));
    expect(paid.body.error.code).toBe('loan.prepayment_locked');
  });

  it("n'annule pas si une échéance antérieure a été dévalidée", async () => {
    const { id } = (await post()).body as LoanPrepayment;
    ctx.db
      .prepare('UPDATE transactions SET validated = 0 WHERE id = ?')
      .run((await installments())[1].transaction_id);
    const res = await ctx.agent.delete(url(`/${id}`));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('loan.installments_pending');
  });

  it('refuse les demandes invalides', async () => {
    const code = async (extra: object) => {
      const res = await post(extra);
      return [res.status, (res.body as { error: { code: string } }).error.code];
    };
    expect(await code({ amount: 0 })).toEqual([400, 'validation.invalid']);
    expect(await code({ amount: 20000 })).toEqual([400, 'loan.prepayment_exceeds']);
    expect(await code({ date: '2026-06-21' })).toEqual([400, 'loan.prepayment_date_invalid']);
    expect(await code({ date: '2026-06-01' })).toEqual([400, 'loan.prepayment_date_invalid']);
    expect(await code({ source_account_id: loanAccountId })).toEqual([
      400,
      'loan.prepayment_source_invalid',
    ]);
    expect(await code({ source_account_id: 9999 })).toEqual([404, 'account.not_found']);

    await setValidated((await installments())[1].transaction_id!, false);
    expect(await code({})).toEqual([409, 'loan.installments_pending']);

    expect((await ctx.agent.get('/api/loans/9999/prepayments')).status).toBe(404);
    expect((await ctx.agent.delete(url('/9999'))).body.error.code).toBe(
      'loan.prepayment_not_found',
    );
  });

  it('protège le virement du remboursement et refuse les virements manuels vers le prêt', async () => {
    await post();
    const txId = ctx.db
      .prepare('SELECT transaction_id FROM loan_prepayments')
      .pluck()
      .get() as number;
    const transfer = { amount: 10, description: 'x', date: TODAY, validated: true };
    for (const res of [
      await ctx.agent.put(`/api/transfers/${txId}`).send(transfer),
      await ctx.agent.delete(`/api/transfers/${txId}`),
      await setValidated(txId, false),
    ]) {
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('transfer.is_loan_prepayment');
    }
    const manual = await ctx.agent
      .post('/api/transfers')
      .send({ ...transfer, from_account_id: sourceId, to_account_id: loanAccountId });
    expect(manual.status).toBe(400);
    expect(manual.body.error.code).toBe('transfer.use_loan_prepayment');
  });

  it('un prêt non soldé ne se clôture pas directement', async () => {
    const res = await ctx.agent
      .post(`/api/accounts/${loanAccountId}/close`)
      .send({ closed_at: TODAY, transfer_to_account_id: sourceId });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('loan.close_requires_prepayment');
  });

  it('les Rapports déduisent le remboursement de la dette', async () => {
    const wealth = async () =>
      ((await ctx.agent.get('/api/stats/wealth-evolution')).body as { end: number }[]).at(-1)!.end;
    const before = await wealth();
    await post();
    // Seuls les intérêts courus (33,66 €) réduisent le patrimoine
    expect(before - (await wealth())).toBeCloseTo(33.66, 2);
  });

  it('supprimer le compte du prêt retire aussi frais et intérêts du compte débité', async () => {
    await post({ fees: 20 });
    await ctx.agent.delete(`/api/accounts/${loanAccountId}`).expect(204);
    const left = ctx.db
      .prepare('SELECT COUNT(*) FROM transactions WHERE account_id = ?')
      .pluck()
      .get(sourceId);
    expect(left).toBe(0);
  });

  it("export puis import : l'annulation reste possible", async () => {
    const before = await plan();
    await post({ fees: 20 });
    const exported = (await ctx.agent.get('/api/export/json-full')).body as object;

    const other = await createTestContext();
    const imported = await other.agent.post('/api/import/json-full').send(exported);
    expect(imported.status).toBe(201);
    ctx = other;
    loanId = ctx.db.prepare('SELECT id FROM loans').pluck().get() as number;
    const [prepayment] = (await ctx.agent.get(url())).body as LoanPrepayment[];
    expect(prepayment).toMatchObject({ amount: 5000, fees: 20, accrued_interest: 33.66 });
    await ctx.agent.delete(url(`/${prepayment.id}`)).expect(204);
    expect(await plan()).toEqual(before);
    const fees = ctx.db
      .prepare("SELECT COUNT(*) FROM transactions WHERE description LIKE 'Indemnités%'")
      .pluck()
      .get();
    expect(fees).toBe(0);
  });

  it('une échéance payée avant un remboursement reste payée, capital compris', async () => {
    await post({ amount: 10098.16 });
    const paid = (await installments())[1];
    const txId = paid.transaction_id!;
    const interestId = ctx.db
      .prepare('SELECT interest_transaction_id FROM loan_installments WHERE id = ?')
      .pluck()
      .get(paid.id) as number;
    const transfer = { amount: 1, description: 'x', date: '2026-06-10', validated: true };
    for (const res of [
      await ctx.agent.delete(`/api/transfers/${txId}`),
      await ctx.agent.put(`/api/transfers/${txId}`).send(transfer),
      await setValidated(txId, false),
      await setValidated(interestId, false),
      await ctx.agent
        .patch(`/api/loans/${loanId}/installments/${paid.id}`)
        .send({ due_date: '2026-06-10', total_amount: 1 }),
    ]) {
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('loan.installment_locked');
    }
    expect((await account()).balance).toBe(0);
  });

  it('ne solde pas un prêt dont le solde ne suit plus le capital restant dû', async () => {
    const second = (await installments())[1];
    await ctx.agent
      .put(`/api/transfers/${second.transaction_id}`)
      .send({ amount: 700, description: 'x', date: '2026-06-10', validated: true })
      .expect(200);
    const res = await post({ amount: 10098.16 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('loan.balance_mismatch');
  });

  it("ne rouvre pas un prêt clôturé avant l'existence des remboursements anticipés", async () => {
    ctx.db
      .prepare(
        `INSERT INTO transactions (user_id, account_id, type, amount, description, date, validated)
         VALUES (?, ?, 'income', 1009816, 'Virement de clôture', ?, 1)`,
      )
      .run(ctx.userId, loanAccountId, TODAY);
    ctx.db.prepare('UPDATE accounts SET closed_at = ? WHERE id = ?').run(TODAY, loanAccountId);
    const res = await ctx.agent.post(`/api/accounts/${loanAccountId}/reopen`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('loan.balance_mismatch');
  });

  it('frais modifiés : la liste suit la dépense', async () => {
    await post({ fees: 20 });
    ctx.db
      .prepare("UPDATE transactions SET amount = 2500 WHERE description LIKE 'Indemnités%'")
      .run();
    expect((await ctx.agent.get(url())).body).toMatchObject([{ fees: 25 }]);
  });

  it('simulation : mêmes refus que la création', async () => {
    const status = async (extra: object) =>
      (await ctx.agent.post(url('/preview')).send(body(extra))).status;
    expect(await status({ amount: 0 })).toBe(400);
    expect(await status({ amount: 20000 })).toBe(400);
    await setValidated((await installments())[1].transaction_id!, false);
    expect(await status({})).toBe(409);
    expect((await ctx.agent.post('/api/loans/9999/prepayments/preview').send(body())).status).toBe(
      404,
    );
  });

  it('refuse planification, import et virement existant redirigés vers le prêt', async () => {
    const other = (
      await ctx.agent.post('/api/accounts').send({
        name: 'Autre',
        bank_id: SEED.BANK_ID,
        account_type_id: SEED.AT_COURANT,
      })
    ).body as Account;
    const transfer = { amount: 10, description: 'x', date: TODAY, validated: true };
    const created = await ctx.agent
      .post('/api/transfers')
      .send({ ...transfer, from_account_id: sourceId, to_account_id: other.id });
    const txId = ctx.db
      .prepare('SELECT MAX(id) FROM transactions WHERE account_id = ?')
      .pluck()
      .get(other.id) as number;
    expect(created.status).toBe(201);
    const moved = await ctx.agent
      .put(`/api/transfers/${txId}`)
      .send({ ...transfer, from_account_id: sourceId, to_account_id: loanAccountId });
    const imported = await ctx.agent.post('/api/import/structured').send({
      newAccounts: [],
      newSubcategories: [],
      transactions: [],
      transfers: [
        {
          ...transfer,
          notes: null,
          from_account_id: sourceId,
          from_account_source_name: null,
          to_account_id: loanAccountId,
          to_account_source_name: null,
        },
      ],
    });
    for (const res of [moved, imported]) {
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('transfer.use_loan_prepayment');
    }
    expect(() =>
      scheduledCreate(ctx.db, ctx.userId, {
        account_id: sourceId,
        to_account_id: loanAccountId,
        active: true,
      } as CreateScheduledInput),
    ).toThrow(expect.objectContaining({ code: 'transfer.use_loan_prepayment' }));
  });

  it('synthèse courtier et prévisions tiennent compte du prêt', async () => {
    await post();
    const summary = (await ctx.agent.get('/api/stats/broker-summary')).body as {
      loans: { remaining_principal: number }[];
    };
    expect(summary.loans).toMatchObject([{ remaining_principal: 5098.16 }]);
    const forecast = (await ctx.agent.get('/api/stats/forecast?horizon=90')).body as {
      accounts: { account_id: number }[];
    };
    const ids = forecast.accounts.map((a) => a.account_id);
    expect(ids).toContain(sourceId);
    expect(ids).not.toContain(loanAccountId);
  });
});
