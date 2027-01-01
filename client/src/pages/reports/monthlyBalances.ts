import type { ReportData } from '@cashctrl/types';

import { parseLocalDate } from '@/lib/dateUtils';
import { fmtMonthShort } from '@/lib/format';

export interface YearMonthly {
  year: number;
  monthly: ReportData['monthly'];
}

/** Bilan par mois, une clé par année ; les mois à venir valent null pour interrompre la courbe. */
export function buildMonthlyBalances(
  years: YearMonthly[],
  today: Date,
): Array<Record<string, string | number | null>> {
  const currentMonth = today.getFullYear() * 12 + today.getMonth();
  return Array.from({ length: 12 }, (_, month) => ({
    month: fmtMonthShort(parseLocalDate(`2026-${String(month + 1).padStart(2, '0')}-01`)),
    ...Object.fromEntries(
      years.map(({ year, monthly }) => {
        const point = monthly.at(month);
        const isFuture = year * 12 + month > currentMonth;
        return [String(year), point && !isFuture ? point.income - point.expense : null];
      }),
    ),
  }));
}
