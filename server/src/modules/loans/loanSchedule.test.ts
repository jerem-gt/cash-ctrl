import { describe, expect, it } from 'vitest';

import { applyPrepayment, type ScheduleRow } from './loanSchedule.js';

// 1 000 € à 12 % (1 % par mois), mensualité de 100 €, montants en centimes
const upcoming: ScheduleRow[] = Array.from({ length: 11 }, (_, i) => ({
  installment_number: i + 2,
  due_date: `2026-${String(i + 2).padStart(2, '0')}-01`,
  total_amount: 10000,
  principal_amount: 9000,
  interest_amount: 1000,
}));

const base = {
  upcoming,
  remaining: 100000,
  amount: 50000,
  date: '2026-01-11',
  previousDueDate: '2026-01-01',
  previousPrepaymentDate: null,
  annualRate: 0.12,
  monthlyPayment: 10000,
  mode: 'duration' as const,
};
const sum = (rows: ScheduleRow[], key: 'principal_amount' | 'interest_amount') =>
  rows.reduce((total, r) => total + r[key], 0);

describe('applyPrepayment', () => {
  it('réduit la durée en gardant la mensualité', () => {
    const { schedule, monthlyPayment, accruedDue } = applyPrepayment(base);
    // 10 jours sur 31 : 1 000 × 10/31 = 323
    expect(accruedDue).toBe(323);
    expect(monthlyPayment).toBe(10000);
    expect(schedule.length).toBeLessThan(upcoming.length);
    expect(schedule[0]).toMatchObject({
      installment_number: 2,
      due_date: '2026-02-01',
      total_amount: 10000,
      interest_amount: 339, // 500 € sur les 21 jours restants
    });
    expect(sum(schedule, 'principal_amount')).toBe(50000);
  });

  it('réduit la mensualité en gardant la date de fin', () => {
    const { schedule, monthlyPayment } = applyPrepayment({ ...base, mode: 'payment' });
    expect(monthlyPayment).toBeLessThan(10000);
    expect(schedule).toHaveLength(upcoming.length);
    expect(schedule.at(-1)!.due_date).toBe('2026-12-01');
    expect(sum(schedule, 'principal_amount')).toBe(50000);
  });

  it("reporte sur l'échéance suivante les intérêts courus non réglés", () => {
    const paid = applyPrepayment(base).schedule[0].interest_amount;
    const unpaid = applyPrepayment({ ...base, accruedPaid: 0 }).schedule[0].interest_amount;
    expect(unpaid - paid).toBe(323);
  });

  it('solde tout : plus aucune échéance', () => {
    const { schedule, accruedPaid } = applyPrepayment({ ...base, amount: 100000 });
    expect(schedule).toEqual([]);
    expect(accruedPaid).toBe(323);
  });

  it('second remboursement sur la même période : ne compte pas deux fois les intérêts', () => {
    const first = applyPrepayment({ ...base, accruedPaid: 0 });
    const second = applyPrepayment({
      ...base,
      upcoming: first.schedule,
      remaining: 50000,
      amount: 50000,
      date: '2026-01-21',
      previousPrepaymentDate: '2026-01-11',
    });
    // 323 reportés + 500 € pendant 10 jours (161)
    expect(Math.abs(second.accruedDue - 484)).toBeLessThanOrEqual(1);
  });

  it('taux zéro : aucun intérêt', () => {
    const { schedule, accruedDue } = applyPrepayment({ ...base, annualRate: 0 });
    expect(accruedDue).toBe(0);
    expect(sum(schedule, 'interest_amount')).toBe(0);
    expect(schedule).toHaveLength(5);
  });

  it("n'ajoute pas une échéance pour quelques centimes", () => {
    const { schedule } = applyPrepayment({ ...base, annualRate: 0, amount: 49950 });
    expect(schedule).toHaveLength(5);
    expect(schedule.at(-1)!.total_amount).toBe(10050);
  });

  it("première échéance différée : pas plus d'un mois d'intérêts avant elle", () => {
    const { schedule, accruedDue } = applyPrepayment({ ...base, date: '2025-07-01' });
    expect(accruedDue).toBe(0);
    expect(schedule[0].interest_amount).toBe(500);
  });
});
