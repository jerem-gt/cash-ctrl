import { describe, expect, it } from 'vitest';

import { buildMonthlyBalances } from './monthlyBalances';

const monthly = (year: number, income: number, expense: number) =>
  Array.from({ length: 12 }, (_, i) => ({
    month: `${year}-${String(i + 1).padStart(2, '0')}`,
    income,
    expense,
  }));

describe('buildMonthlyBalances', () => {
  it("donne un bilan par mois et par année, null pour les mois à venir de l'année en cours", () => {
    const points = buildMonthlyBalances(
      [
        { year: 2027, monthly: monthly(2027, 3000, 1000) },
        { year: 2026, monthly: monthly(2026, 1000, 1500) },
      ],
      new Date(2027, 1, 10),
    );
    expect(points).toHaveLength(12);
    expect(points[0]).toEqual({ month: 'janv', '2027': 2000, '2026': -500 });
    expect(points[1]['2027']).toBe(2000);
    expect(points[2]).toMatchObject({ '2027': null, '2026': -500 });
  });
});
