import { useMutation, useQueryClient } from '@tanstack/react-query';

import { subcategoriesApi } from '@/api/client';
import { invalidateCategories, invalidateFrequentTransactions } from '@/lib/invalidate';

export function useCreateSubcategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: subcategoriesApi.create,
    onSuccess: () => invalidateCategories(qc),
  });
}

export function useUpdateSubcategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: number; name: string }) =>
      subcategoriesApi.update(id, payload),
    onSuccess: () => invalidateCategories(qc),
  });
}

export function useDeleteSubcategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: subcategoriesApi.remove,
    onSuccess: () => {
      invalidateFrequentTransactions(qc);
      return invalidateCategories(qc);
    },
  });
}
