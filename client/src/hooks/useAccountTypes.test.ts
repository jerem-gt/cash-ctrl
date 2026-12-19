import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { ACCOUNT_TYPES } from '@/tests/fixtures';
import { createHookWrapper } from '@/tests/helpers/hookWrapper';
import { server } from '@/tests/msw/server';

import {
  useAccountTypes,
  useCreateAccountType,
  useDeleteAccountType,
  useUpdateAccountType,
} from './useAccountTypes';

describe('useAccountTypes', () => {
  it('charge les types de compte', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useAccountTypes(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toHaveLength(3);
  });

  it('trie les types par nom, accents compris', async () => {
    const [base] = ACCOUNT_TYPES;
    const names = ['Prêt', 'Épargne', 'Courant', 'autre'];
    server.use(
      http.get('/api/account-types', () =>
        HttpResponse.json(names.map((name, i) => ({ ...base, id: i + 1, name }))),
      ),
    );
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useAccountTypes(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map((at) => at.name)).toEqual([
      'autre',
      'Courant',
      'Épargne',
      'Prêt',
    ]);
  });
});

describe('useCreateAccountType', () => {
  it('crée un type avec succès', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useCreateAccountType(), { wrapper: Wrapper });
    result.current.mutate({ name: 'PEA', envelope_type: null, availability: 'available' });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});

describe('useUpdateAccountType', () => {
  it('met à jour un type avec succès', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useUpdateAccountType(), { wrapper: Wrapper });
    result.current.mutate({
      id: 1,
      name: 'Livret',
      envelope_type: null,
      availability: 'available',
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});

describe('useDeleteAccountType', () => {
  it('supprime un type avec succès', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useDeleteAccountType(), { wrapper: Wrapper });
    result.current.mutate(1);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});
