import type { ReportData } from '@cashctrl/types';
import { useQueries, useQuery } from '@tanstack/react-query';

import { statsApi } from '@/api/client';
import { queryKeys } from '@/lib/queryKeys';

export interface YearReport extends ReportData {
  year: number;
}

export function useReportYears() {
  return useQuery({
    queryKey: queryKeys.reportYears(),
    queryFn: statsApi.reportYears,
    staleTime: 5 * 60_000,
  });
}

function reportQuery(year: number, accountId?: number) {
  return {
    queryKey: queryKeys.report(year, accountId),
    queryFn: () => statsApi.report({ year, account_id: accountId }),
    staleTime: 60_000,
  };
}

export function useReport(year: number, accountId?: number) {
  return useQuery(reportQuery(year, accountId));
}

/** Rapports de plusieurs années, dans l'ordre demandé. */
export function useReports(years: number[], accountId?: number) {
  return useQueries({
    queries: years.map((year) => reportQuery(year, accountId)),
    combine: (results) => ({
      reports: results.flatMap(({ data }, i): YearReport[] =>
        data === undefined ? [] : [{ ...data, year: years[i] }],
      ),
      isLoading: results.some((r) => r.isLoading),
      failedYears: years.filter((_, i) => results[i].isError && results[i].data === undefined),
    }),
  });
}
