import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useNewValuePair } from './useNewValuePair';

describe('useNewValuePair', () => {
  it('calcule le montant depuis la nouvelle valeur', () => {
    const { result } = renderHook(() => useNewValuePair(1073.55));
    act(() => result.current.onNewValueChange('1100.05'));
    expect(result.current.amount).toBe('26.50');
    expect(result.current.newValue).toBe('1100.05');
  });

  it('calcule la nouvelle valeur depuis le montant', () => {
    const { result } = renderHook(() => useNewValuePair(1073.55));
    act(() => result.current.onAmountChange('-73.55'));
    expect(result.current.newValue).toBe('1000.00');
  });

  it('vide le champ lié si la saisie est incomplète', () => {
    const { result } = renderHook(() => useNewValuePair(100));
    act(() => result.current.onAmountChange('-'));
    expect(result.current.newValue).toBe('');
  });
});
