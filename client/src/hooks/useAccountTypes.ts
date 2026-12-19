import type { AccountType } from '@cashctrl/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { type AccountTypePayload, accountTypesApi } from '@/api/client';
import { fireAndForget } from '@/lib/async';
import { byName } from '@/lib/byName';
import { queryKeys } from '@/lib/queryKeys';

const sortAccountTypes = (types: AccountType[]) => [...types].sort(byName);

export function useAccountTypes() {
  return useQuery({
    queryKey: queryKeys.accountTypes(),
    queryFn: accountTypesApi.list,
    select: sortAccountTypes,
  });
}

export function useCreateAccountType() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: accountTypesApi.create,
    onSuccess: () => fireAndForget(qc.invalidateQueries({ queryKey: queryKeys.accountTypes() })),
  });
}

export function useUpdateAccountType() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: number } & AccountTypePayload) =>
      accountTypesApi.update(id, payload),
    onSuccess: () => {
      fireAndForget(qc.invalidateQueries({ queryKey: queryKeys.accountTypes() }));
      fireAndForget(qc.invalidateQueries({ queryKey: queryKeys.accounts() }));
    },
  });
}

export function useDeleteAccountType() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: accountTypesApi.remove,
    onSuccess: () => fireAndForget(qc.invalidateQueries({ queryKey: queryKeys.accountTypes() })),
  });
}
