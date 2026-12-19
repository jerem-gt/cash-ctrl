import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createHookWrapper, spyInvalidations } from '@/tests/helpers/hookWrapper';

import {
  useCategories,
  useCreateCategory,
  useDeleteCategory,
  useUpdateCategory,
} from './useCategories';

describe('useCategories', () => {
  it('charge les catégories', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useCategories(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toMatchObject([{ name: 'Alimentation' }, { name: 'Logement' }]);
  });
});

describe('useCreateCategory', () => {
  it('crée une catégorie avec succès', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useCreateCategory(), { wrapper: Wrapper });
    result.current.mutate({ name: 'Loisirs', icon: '❓' });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});

describe('useUpdateCategory', () => {
  it('met à jour une catégorie avec succès', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useUpdateCategory(), { wrapper: Wrapper });
    result.current.mutate({ id: 1, name: 'Courses', icon: '❓' });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});

describe('useDeleteCategory', () => {
  it('supprime une catégorie avec succès', async () => {
    const { Wrapper } = createHookWrapper();
    const { result } = renderHook(() => useDeleteCategory(), { wrapper: Wrapper });
    result.current.mutate(1);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});

describe('synthèse courtier', () => {
  it('invalide la synthèse après création, modification et suppression', async () => {
    const { Wrapper, qc } = createHookWrapper();
    const invalidated = spyInvalidations(qc);
    const { result } = renderHook(
      () => ({
        create: useCreateCategory(),
        update: useUpdateCategory(),
        remove: useDeleteCategory(),
      }),
      { wrapper: Wrapper },
    );
    result.current.create.mutate({ name: 'Loisirs', icon: '❓' });
    await waitFor(() => expect(result.current.create.isSuccess).toBe(true));
    result.current.update.mutate({ id: 1, name: 'Loisirs', icon: '🎮' });
    await waitFor(() => expect(result.current.update.isSuccess).toBe(true));
    result.current.remove.mutate(1);
    await waitFor(() => expect(result.current.remove.isSuccess).toBe(true));
    expect(invalidated().filter((k) => k?.[0] === 'broker-summary')).toHaveLength(3);
  });
});
