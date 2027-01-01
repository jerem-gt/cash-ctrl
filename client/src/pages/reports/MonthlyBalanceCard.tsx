import { lazy, Suspense, useState } from 'react';

import { Card, Skeleton } from '@/components/ui';

import { buildMonthlyBalances, type YearMonthly } from './monthlyBalances';

const MonthlyBalanceLineChart = lazy(() => import('@/components/charts/MonthlyBalanceLineChart'));

const YEAR_COLORS = ['#139AAE', '#8b5cf6', '#f59e0b', '#ec4899', '#84cc16'];

interface MonthlyBalanceCardProps {
  /** Année principale en premier, puis les années comparées. */
  years: YearMonthly[];
}

/** Bilan mensuel de plusieurs années, une courbe chacune. */
export function MonthlyBalanceCard({ years }: Readonly<MonthlyBalanceCardProps>) {
  const [today] = useState(() => new Date());
  const series = years.map(({ year }, i) => ({
    key: String(year),
    color: YEAR_COLORS[i % YEAR_COLORS.length],
  }));
  return (
    <Card>
      <div className="flex flex-wrap gap-4 mb-3">
        {series.map(({ key, color }) => (
          <div key={key} className="flex items-center gap-1.5 text-[11px] text-content-subtle">
            <div className="w-2 h-2 rounded-sm" style={{ background: color }} />
            {key}
          </div>
        ))}
      </div>
      <Suspense fallback={<Skeleton className="h-55" />}>
        <MonthlyBalanceLineChart data={buildMonthlyBalances(years, today)} series={series} />
      </Suspense>
    </Card>
  );
}
