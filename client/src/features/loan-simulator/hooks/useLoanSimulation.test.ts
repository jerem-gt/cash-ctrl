import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { safeStorage } from '@/lib/safeStorage';

import { loadSimulation } from '../lib/simulation';
import { useLoanSimulation } from './useLoanSimulation';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('useLoanSimulation', () => {
  it('modifie, ajoute, retire et réinitialise en conservant chaque étape', () => {
    const { result } = renderHook(() => useLoanSimulation(1));
    act(() => {
      result.current.setAmount('200000');
      result.current.updateOffer(1, 'rate', '3.2');
      result.current.duplicateLast();
    });
    expect(result.current.simulation.offers.map((o) => o.rate)).toEqual(['3.2', '3.2']);
    expect(loadSimulation(1)).toEqual(result.current.simulation);

    act(() => result.current.removeOffer(1));
    expect(result.current.simulation.offers.map((o) => o.id)).toEqual([2]);

    act(() => result.current.reset());
    expect(loadSimulation(1).amount).toBe('');
  });

  it('signale un stockage refusé sans perdre la saisie', () => {
    vi.spyOn(safeStorage, 'setItem').mockReturnValue(false);
    const { result } = renderHook(() => useLoanSimulation(1));
    act(() => result.current.setAmount('1'));
    expect(result.current.isPersisted).toBe(false);
    expect(result.current.simulation.amount).toBe('1');
  });
});
