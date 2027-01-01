import type { SystemRefsPayload } from '@cashctrl/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { settingsApi } from '@/api/client';
import { fireAndForget } from '@/lib/async';
import { queryKeys } from '@/lib/queryKeys';

export function useSettings() {
  return useQuery({
    queryKey: queryKeys.settings(),
    queryFn: settingsApi.get,
  });
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: settingsApi.update,
    onSuccess: (data) => {
      qc.setQueryData(queryKeys.settings(), data);
    },
  });
}

export function useUpdateSystemRefs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: SystemRefsPayload) => settingsApi.updateSystemRefs(payload),
    onSuccess: (data) => {
      qc.setQueryData(queryKeys.settings(), data);
      // La catégorie des revenus financiers sépare les intérêts des autres revenus
      fireAndForget(qc.invalidateQueries({ queryKey: queryKeys.wealthEvolution() }));
    },
  });
}
