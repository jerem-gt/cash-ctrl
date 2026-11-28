import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createHookWrapper, spyInvalidations } from '@/tests/helpers/hookWrapper';

import {
  useApplyRemoteBankLogo,
  useBanks,
  useCreateBank,
  useDeleteBank,
  useRemoteBankLogo,
  useReorderBanks,
  useUpdateBank,
} from './useBanks';

describe('useBanks', () => {
  it('charge les banques', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useBanks(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toHaveLength(1);
    expect(result.current.data![0].name).toBe('BNP');
  });
});

describe('useCreateBank', () => {
  it('crée une banque avec succès', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useCreateBank(), { wrapper: Wrapper });
    result.current.mutate({ name: 'Société Générale' });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});

describe('useUpdateBank', () => {
  it('met à jour une banque avec succès', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useUpdateBank(), { wrapper: Wrapper });
    result.current.mutate({
      id: 1,
      name: 'BNP Paribas',
      login_url: 'https://mabanque.bnpparibas.com/fr/connexion',
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});

describe('useRemoteBankLogo', () => {
  it('récupère le logo du site sans rien invalider', async () => {
    const { qc, Wrapper } = createHookWrapper();
    const keys = spyInvalidations(qc);
    const { result } = renderHook(() => useRemoteBankLogo(), { wrapper: Wrapper });
    result.current.mutate(1);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ logo: 'data:image/png;base64,AAAA', same: false });
    expect(keys()).toEqual([]);
  });
});

describe('useApplyRemoteBankLogo', () => {
  it('applique le logo du site et invalide banques et comptes', async () => {
    const { qc, Wrapper } = createHookWrapper();
    const keys = spyInvalidations(qc);
    const { result } = renderHook(() => useApplyRemoteBankLogo(), { wrapper: Wrapper });
    result.current.mutate(1);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.logo_source).toBe('auto');
    expect(keys()).toEqual(expect.arrayContaining([['banks'], ['accounts']]));
  });
});

describe('useDeleteBank', () => {
  it('supprime une banque avec succès', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useDeleteBank(), { wrapper: Wrapper });
    result.current.mutate(1);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});

describe('useReorderBanks', () => {
  it('réordonne les banques avec succès', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useReorderBanks(), { wrapper: Wrapper });
    result.current.mutate([
      { id: 1, sort_order: 0 },
      { id: 2, sort_order: 1 },
    ]);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});

describe('invalidation des banques', () => {
  it('useUpdateBank invalide aussi les comptes (nom de banque dénormalisé)', async () => {
    const { qc, Wrapper } = createHookWrapper();
    const keys = spyInvalidations(qc);
    const { result } = renderHook(() => useUpdateBank(), { wrapper: Wrapper });
    result.current.mutate({ id: 1, name: 'BNP Paribas' });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(keys()).toEqual(expect.arrayContaining([['banks'], ['accounts']]));
  });

  it('useDeleteBank invalide aussi les comptes', async () => {
    const { qc, Wrapper } = createHookWrapper();
    const keys = spyInvalidations(qc);
    const { result } = renderHook(() => useDeleteBank(), { wrapper: Wrapper });
    result.current.mutate(1);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(keys()).toEqual(expect.arrayContaining([['banks'], ['accounts']]));
  });
});
