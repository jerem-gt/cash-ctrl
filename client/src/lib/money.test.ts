import { describe, expect, it } from 'vitest';

import { addEuros, offsetAmount, toCents, toEuros } from './money';

describe('money', () => {
  it('toCents arrondit les flottants', () => {
    expect(toCents(19.99)).toBe(1999);
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(toCents(-12.34)).toBe(-1234);
    expect(toCents(0)).toBe(0);
  });

  it('toEuros convertit les centimes', () => {
    expect(toEuros(1234)).toBeCloseTo(12.34, 10);
    expect(toEuros(-5)).toBeCloseTo(-0.05, 10);
  });

  it('addEuros additionne au centime près', () => {
    expect(addEuros(0.1, 0.2)).toBeCloseTo(0.3, 10);
    expect(addEuros(1500, -1623.4)).toBeCloseTo(-123.4, 10);
  });

  it('offsetAmount décale une saisie au centime près', () => {
    expect(offsetAmount('1100.05', -1073.55)).toBe('26.50');
    expect(offsetAmount('0.1', 0.2)).toBe('0.30');
    expect(offsetAmount('-', 10)).toBe('');
    expect(offsetAmount('', 10)).toBe('');
  });
});
