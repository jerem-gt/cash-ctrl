import type { ReportData } from '@cashctrl/types';
import { useTranslation } from 'react-i18next';

import { Card } from '@/components/ui';
import { fmt } from '@/lib/format';

import { DeltaCell, DeltaHeader } from './DeltaCell';

interface YearTotals extends Pick<ReportData, 'income_total' | 'expense_total'> {
  year: number;
}

interface ComparisonSummaryCardProps {
  /** Année principale en premier, puis les années comparées. */
  totals: YearTotals[];
}

export function ComparisonSummaryCard({ totals }: Readonly<ComparisonSummaryCardProps>) {
  const { t } = useTranslation('reports');
  const rows = [
    {
      label: t('summary_income'),
      values: totals.map((y) => y.income_total),
      positiveIsGood: true,
    },
    {
      label: t('summary_expense'),
      values: totals.map((y) => y.expense_total),
      positiveIsGood: false,
    },
    {
      label: t('summary_balance'),
      values: totals.map((y) => y.income_total - y.expense_total),
      positiveIsGood: true,
    },
  ];
  return (
    <Card>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-content-faint border-b border-line-subtle">
              <td className="sticky left-0 bg-surface pb-2" />
              {totals.map(({ year }) => (
                <th key={year} className="font-medium pb-2 pl-4 text-right">
                  {year}
                </th>
              ))}
              <DeltaHeader yearCount={totals.length} />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ label, values, positiveIsGood }) => (
              <tr key={label} className="border-b border-line-subtle last:border-0">
                <td className="sticky left-0 bg-surface py-2 pr-3 text-content-muted font-medium">
                  {label}
                </td>
                {totals.map(({ year }, i) => (
                  <td
                    key={year}
                    className={`py-2 pl-4 text-right tabular-nums ${i === 0 ? 'text-content-secondary font-medium' : 'text-content-muted'}`}
                  >
                    {fmt(values[i])}
                  </td>
                ))}
                <DeltaCell values={values} positiveIsGood={positiveIsGood} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
