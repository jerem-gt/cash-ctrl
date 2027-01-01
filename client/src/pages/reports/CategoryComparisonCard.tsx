import { useTranslation } from 'react-i18next';

import { Card, MaybeLink } from '@/components/ui';
import { categoryTransactionsUrl, yearRange } from '@/features/transactions/lib/txLinks';
import { categoryLabel } from '@/lib/categoryLabel';
import { fmt } from '@/lib/format';

import type { CatRow } from './catComparison';
import { DeltaCell, DeltaHeader } from './DeltaCell';

export { buildCatComparison, type CatRow } from './catComparison';

interface CategoryComparisonCardProps {
  catTab: 'expense' | 'income';
  setCatTab: (tab: 'expense' | 'income') => void;
  mergedCatData: { expense: CatRow[]; income: CatRow[] };
  /** Année principale en premier, puis les années comparées. */
  years: number[];
  accountId?: number;
}

export function CategoryComparisonCard({
  catTab,
  setCatTab,
  mergedCatData,
  years,
  accountId,
}: Readonly<CategoryComparisonCardProps>) {
  const { t } = useTranslation('reports');
  return (
    <Card>
      <div className="flex gap-1 mb-4">
        {(['expense', 'income'] as const).map((tab) => (
          <button
            type="button"
            key={tab}
            onClick={() => setCatTab(tab)}
            className={`px-3 py-1 text-xs rounded-lg transition-colors ${
              catTab === tab
                ? 'bg-brand-100 text-brand-700 font-medium'
                : 'text-content-muted hover:text-content-secondary hover:bg-canvas'
            }`}
          >
            {tab === 'expense' ? t('tab_expenses') : t('tab_income')}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-content-faint border-b border-line-subtle">
              <th className="sticky left-0 bg-surface font-medium pb-2">{t('col_category')}</th>
              {years.map((y) => (
                <th key={y} className="font-medium pb-2 pl-4 text-right">
                  {y}
                </th>
              ))}
              <DeltaHeader yearCount={years.length} />
            </tr>
          </thead>
          <tbody>
            {mergedCatData[catTab].map(({ category, categoryId, amounts }) => (
              <tr key={category} className="border-b border-line-subtle last:border-0">
                <td className="sticky left-0 bg-surface py-2 pr-3 text-content-secondary truncate max-w-[8rem]">
                  <MaybeLink
                    to={
                      categoryId === undefined
                        ? undefined
                        : categoryTransactionsUrl({
                            type: catTab,
                            categoryId,
                            range: yearRange(years[0]),
                            accountId,
                          })
                    }
                  >
                    {categoryLabel(category)}
                  </MaybeLink>
                </td>
                {years.map((y, i) => (
                  <td
                    key={y}
                    className={`py-2 pl-4 text-right tabular-nums ${i === 0 ? 'text-content-secondary font-medium' : 'text-content-muted'}`}
                  >
                    {fmt(amounts[i])}
                  </td>
                ))}
                <DeltaCell values={amounts} positiveIsGood={catTab === 'income'} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
