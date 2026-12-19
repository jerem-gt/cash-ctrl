import { useMutation, useQueryClient } from '@tanstack/react-query';

import { subcategoriesApi } from '@/api/client';
import { invalidateBrokerSummary, invalidateFrequentTransactions } from '@/lib/invalidate';
import { queryKeys } from '@/lib/queryKeys';

export function useCreateSubcategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: subcategoriesApi.create,
    onSuccess: () => {
      invalidateBrokerSummary(qc);
      return qc.invalidateQueries({ queryKey: queryKeys.categories() });
    },
  });
}

export function useUpdateSubcategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: number; name: string }) =>
      subcategoriesApi.update(id, payload),
    onSuccess: () => {
      invalidateBrokerSummary(qc);
      return qc.invalidateQueries({ queryKey: queryKeys.categories() });
    },
  });
}

export function useDeleteSubcategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: subcategoriesApi.remove,
    onSuccess: () => {
      invalidateFrequentTransactions(qc);
      invalidateBrokerSummary(qc);
      return qc.invalidateQueries({ queryKey: queryKeys.categories() });
    },
  });
}
