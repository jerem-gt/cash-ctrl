import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { BROKER_SUMMARY } from '@/tests/fixtures';
import { createHookWrapper } from '@/tests/helpers/hookWrapper';
import { server } from '@/tests/msw/server';

import { loadSettings } from '../lib/settings';
import { useBrokerSettings } from './useBrokerSettings';
import { useBrokerSummary } from './useBrokerSummary';

describe('useBrokerSummary', () => {
  it('charge la synthèse', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useBrokerSummary(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(BROKER_SUMMARY);
  });

  it("expose l'erreur du serveur", async () => {
    server.use(
      http.get('/api/stats/broker-summary', () =>
        HttpResponse.json({ error: { code: 'common.internal', message: 'x' } }, { status: 500 }),
      ),
    );
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useBrokerSummary(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe('useBrokerSettings', () => {
  it('persiste chaque modification et conserve les champs non modifiés', () => {
    const { result } = renderHook(() => useBrokerSettings(1));
    act(() => result.current.update({ name: 'Alex' }));
    act(() => result.current.update({ payslipNet: '2000' }));
    expect(result.current.settings).toMatchObject({ name: 'Alex', payslipNet: '2000' });
    expect(loadSettings(1)).toMatchObject({ name: 'Alex', payslipNet: '2000' });
  });

  it('relit les réglages enregistrés, séparés par utilisateur', () => {
    const first = renderHook(() => useBrokerSettings(1));
    act(() => first.result.current.update({ name: 'Alex' }));
    const second = renderHook(() => useBrokerSettings(2));
    expect(second.result.current.settings.name).toBe('');
  });

  it('reset efface le stockage et revient aux défauts', () => {
    const { result } = renderHook(() => useBrokerSettings(1));
    act(() => result.current.update({ name: 'Alex' }));
    act(() => result.current.reset());
    expect(result.current.settings.name).toBe('');
    expect(localStorage.getItem('cashctrl.brokerSummary.1')).toBeNull();
  });
});
