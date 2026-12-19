import type { Category } from '@cashctrl/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { categoriesApi } from '@/api/client';
import { invalidateBrokerSummary } from '@/lib/invalidate';
import { queryKeys } from '@/lib/queryKeys';

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

const sortCategories = (cats: Category[]) =>
  [...cats].sort(byName).map((c) => ({ ...c, subcategories: [...c.subcategories].sort(byName) }));

export function useCategories() {
  return useQuery({
    queryKey: queryKeys.categories(),
    queryFn: categoriesApi.list,
    select: sortCategories,
  });
}

export function useCreateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: categoriesApi.create,
    onSuccess: () => {
      invalidateBrokerSummary(qc);
      return qc.invalidateQueries({ queryKey: queryKeys.categories() });
    },
  });
}

export function useUpdateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: number; name: string; icon: string }) =>
      categoriesApi.update(id, payload),
    onSuccess: () => {
      invalidateBrokerSummary(qc);
      return qc.invalidateQueries({ queryKey: queryKeys.categories() });
    },
  });
}

export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: categoriesApi.remove,
    onSuccess: () => {
      invalidateBrokerSummary(qc);
      return qc.invalidateQueries({ queryKey: queryKeys.categories() });
    },
  });
}
