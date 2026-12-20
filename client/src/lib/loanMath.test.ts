import { describe, expect, it } from 'vitest';

import { calcBorrowable, calcMonthlyPayment, estimateApr } from './loanMath';

describe('calcMonthlyPayment', () => {
  it('calcule une mensualité à taux fixe', () => {
    expect(calcMonthlyPayment(200000, 0.035, 240)).toBeCloseTo(1159.92, 5);
  });

  it('divise le capital quand le taux est nul', () => {
    expect(calcMonthlyPayment(12000, 0, 12)).toBe(1000);
  });

  it('vaut zéro sans capital ni durée', () => {
    expect(calcMonthlyPayment(0, 0.03, 240)).toBe(0);
    expect(calcMonthlyPayment(1000, 0.03, 0)).toBe(0);
  });
});

describe('calcBorrowable', () => {
  it('est la réciproque de la mensualité, assurance comprise', () => {
    const payment = calcMonthlyPayment(200000, 0.035, 240) + (200000 * 0.003) / 12;
    expect(Math.abs(calcBorrowable(payment, 0.035, 0.003, 240) - 200000)).toBeLessThan(2);
  });

  it('gère un taux nul et une mensualité nulle', () => {
    expect(calcBorrowable(1000, 0, 0, 12)).toBeCloseTo(12000);
    expect(calcBorrowable(0, 0.03, 0, 240)).toBe(0);
  });
});

describe('estimateApr', () => {
  const payment = calcMonthlyPayment(200000, 0.036, 240);

  it('vaut le taux annuel effectif sans frais ni assurance', () => {
    expect(estimateApr(200000, payment, 240)).toBeCloseTo(1.003 ** 12 - 1, 5);
  });

  it('augmente avec les frais', () => {
    expect(estimateApr(196000, payment, 240)).toBeGreaterThan(0.038);
  });

  it('est nul pour un prêt gratuit', () => {
    expect(estimateApr(12000, 1000, 12)).toBe(0);
    expect(estimateApr(20000, calcMonthlyPayment(20000, 0, 240), 240)).toBe(0);
  });

  it("est absent si les frais absorbent l'emprunt ou donnent un taux démesuré", () => {
    expect(estimateApr(-10, 1000, 12)).toBeNull();
    expect(estimateApr(13000, 1000, 12)).toBeNull();
    expect(estimateApr(100, 1000, 12)).toBeNull();
  });
});
