import { describe, expect, it } from 'vitest';

import { isAmountInput, isCountInput, isRecord, parseOptionalAmount } from './amountInput';

describe('isAmountInput', () => {
  it('accepte une saisie en cours, refuse le reste', () => {
    expect(['', '.', '12', '12.5'].every(isAmountInput)).toBe(true);
    expect(['-1', '1e3', 'abc', 12, null].some(isAmountInput)).toBe(false);
  });
});

describe('isCountInput', () => {
  it('accepte deux chiffres au plus', () => {
    expect(['', '0', '25'].every(isCountInput)).toBe(true);
    expect(['100', '1.5', 25].some(isCountInput)).toBe(false);
  });
});

describe('parseOptionalAmount', () => {
  it('distingue un champ vide de zéro', () => {
    expect(parseOptionalAmount('')).toBeNull();
    expect(parseOptionalAmount('.')).toBeNull();
    expect(parseOptionalAmount('0')).toBe(0);
  });
});

describe('isRecord', () => {
  it('écarte null, tableaux et primitives', () => {
    expect(isRecord({})).toBe(true);
    expect([null, [], 'a'].some(isRecord)).toBe(false);
  });
});
