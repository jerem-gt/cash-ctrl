import { useQuery } from '@tanstack/react-query';

import { statsApi } from '@/api/client';
import { queryKeys } from '@/lib/queryKeys';

export function useBrokerSummary() {
  return useQuery({
    queryKey: queryKeys.brokerSummary(),
    queryFn: statsApi.brokerSummary,
    staleTime: 60_000,
  });
}
