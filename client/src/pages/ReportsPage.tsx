import type { CategoryAmount, TransactionType } from '@cashctrl/types';
import { FileText, Scale, TrendingDown, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import type { IncomeExpenseDatum } from '@/components/charts/IncomeExpenseBarChart';
import { Card, Empty, Metric, Skeleton } from '@/components/ui';
import { AccountSelect } from '@/features/accounts/components/AccountSelect';
import { categoryTransactionsUrl, yearRange } from '@/features/transactions/lib/txLinks';
import { useAccounts } from '@/hooks/useAccounts';
import { useCategories } from '@/hooks/useCategories';
import { useLogoMap } from '@/hooks/useLogoMap';
import { useReport, useReports, useReportYears, type YearReport } from '@/hooks/useReport';
import { useProfitability, useWealthEvolution } from '@/hooks/useStats';
import { categoryColorMap } from '@/lib/colors';
import { parseLocalDate } from '@/lib/dateUtils';
import { fmt, fmtMonthShort } from '@/lib/format';

import { buildCatComparison, CategoryComparisonCard } from './reports/CategoryComparisonCard';
import { CategoryPieCard } from './reports/CategoryPieCard';
import { CompareYearsSelect } from './reports/CompareYearsSelect';
import { ComparisonSummaryCard } from './reports/ComparisonSummaryCard';
import { MonthlyBalanceCard } from './reports/MonthlyBalanceCard';
import { MonthlyChartCard } from './reports/MonthlyChartCard';
import { SectionLabel } from './reports/SectionLabel';
import { StockGainsCard } from './reports/StockGainsCard';
import { WealthEvolutionCard } from './reports/WealthEvolutionCard';

const CURRENT_YEAR = new Date().getFullYear();

function toBarData({ monthly }: YearReport): IncomeExpenseDatum[] {
  return monthly.map((m) => ({
    month: fmtMonthShort(parseLocalDate(`${m.month}-01`)),
    Revenus: m.income,
    Depenses: m.expense,
  }));
}

/** Revenus et dépenses jusqu'à deux années ; au-delà, une courbe de bilan par année. */
function MonthlySection({ reports }: Readonly<{ reports: YearReport[] }>) {
  const { t } = useTranslation('reports');
  const [barData = [], compareBarData = []] = useMemo(() => reports.map(toBarData), [reports]);
  if (reports.every((r) => r.monthly.every((m) => m.income <= 0 && m.expense <= 0))) {
    return (
      <Card>
        <Empty>{t('no_data')}</Empty>
      </Card>
    );
  }
  if (reports.length > 2) {
    return (
      <>
        <SectionLabel label={t('section_monthly_balance')} />
        <MonthlyBalanceCard years={reports} />
      </>
    );
  }
  return (
    <>
      <SectionLabel label={t('section_monthly')} />
      <MonthlyChartCard
        barData={barData}
        compareBarData={compareBarData}
        compareYear={reports.at(1)?.year}
      />
    </>
  );
}

/** Tient la place d'une section tant que toutes les années cochées ne sont pas chargées. */
function SectionSkeleton({ label }: Readonly<{ label: string }>) {
  return (
    <>
      <SectionLabel label={label} />
      <Card>
        <Skeleton className="h-44" />
      </Card>
    </>
  );
}

export default function ReportsPage() {
  const { t } = useTranslation('reports');
  const [year, setYear] = useState(CURRENT_YEAR);
  const [compareYears, setCompareYears] = useState<number[]>([]);
  const [catTab, setCatTab] = useState<'expense' | 'income'>('expense');
  const [accountValue, setAccountValue] = useState('');

  const { data: reportYears } = useReportYears();
  // L'année en cours reste proposée même sans transaction validée (1er janvier)
  const yearOptions = useMemo(
    () => [...new Set([CURRENT_YEAR, ...(reportYears ?? [])])].sort((a, b) => b - a),
    [reportYears],
  );
  const { data: accounts = [] } = useAccounts();
  const { data: categories = [] } = useCategories();
  const logoMap = useLogoMap();
  const { data: profitabilityData = [] } = useProfitability();
  const { data: wealthEvolution = [] } = useWealthEvolution();

  const activeAccounts = useMemo(() => accounts.filter((a) => !a.closed_at), [accounts]);
  const accountId = accountValue === '' ? undefined : Number(accountValue);
  const { data: report, isLoading } = useReport(year, accountId);
  const {
    reports: compareReports,
    isLoading: isCompareLoading,
    failedYears,
  } = useReports(compareYears, accountId);
  // Année principale en premier, puis les années comparées
  const reports = useMemo(
    () => (report === undefined ? [] : [{ ...report, year }, ...compareReports]),
    [report, year, compareReports],
  );
  const isComparing = !isCompareLoading && reports.length > 1;

  const handleYearChange = (newYear: number) => {
    setYear(newYear);
    setCompareYears((years) => years.filter((y) => y !== newYear));
  };

  const colorMap = useMemo(() => categoryColorMap(categories), [categories]);

  const { expense: expenseCatData, income: incomeCatData } = useMemo(() => {
    const toCatData = (rows: CategoryAmount[], type: TransactionType) =>
      rows.map((d) => ({
        name: d.category,
        value: d.amount,
        fill: colorMap[d.category],
        to: categoryTransactionsUrl({
          type,
          categoryId: d.category_id,
          range: yearRange(year),
          accountId,
        }),
      }));
    return {
      expense: toCatData(report?.expense_by_category ?? [], 'expense'),
      income: toCatData(report?.income_by_category ?? [], 'income'),
    };
  }, [report, colorMap, year, accountId]);

  const mergedCatData = useMemo(
    () => ({
      expense: buildCatComparison(reports.map((r) => r.expense_by_category)),
      income: buildCatComparison(reports.map((r) => r.income_by_category)),
    }),
    [reports],
  );

  const selectedYears = [year, ...compareYears];
  const stockGains = profitabilityData
    .filter(
      (p) =>
        p.envelope_type === 'investment' && (accountId === undefined || p.account_id === accountId),
    )
    .map(({ account_id, account_name, yearly_returns }) => ({
      account_id,
      account_name,
      returns: selectedYears.map((y) => yearly_returns.find((r) => r.year === String(y))),
    }))
    .filter(({ returns }) => returns.some((r) => r !== undefined));

  // Patrimoine global : sans objet quand un seul compte est filtré
  const wealthYears =
    accountId === undefined
      ? selectedYears.flatMap((y) => wealthEvolution.find((e) => e.year === y) ?? [])
      : [];

  const incomeTotal = report?.income_total ?? 0;
  const expenseTotal = report?.expense_total ?? 0;
  const bilan = incomeTotal - expenseTotal;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl tracking-tight">{t('title')}</h2>
          <p className="text-sm text-content-subtle mt-0.5">{t('subtitle')}</p>
        </div>
        <Link
          to="/reports/summary"
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-700"
        >
          <FileText size={14} />
          {t('broker_summary_link')}
        </Link>
      </div>

      {/* Filtres */}
      <div className="flex flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <label className="text-xs text-content-muted whitespace-nowrap">{t('filter_year')}</label>
          <select
            value={year}
            onChange={(e) => handleYearChange(Number(e.target.value))}
            className="h-8 px-2 text-sm text-content-secondary bg-surface border border-line rounded-lg outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500/20 transition-all"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-content-muted whitespace-nowrap">
            {t('filter_account')}
          </label>
          <div className="w-52">
            <AccountSelect
              id="report-account"
              value={accountValue}
              onChange={setAccountValue}
              accounts={activeAccounts}
              logoMap={logoMap}
              placeholder={t('filter_all_accounts')}
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-content-muted whitespace-nowrap">{t('compare_with')}</span>
          <CompareYearsSelect
            options={yearOptions.filter((y) => y !== year)}
            value={compareYears}
            onChange={setCompareYears}
          />
        </div>
      </div>

      {failedYears.length > 0 && (
        <p role="alert" className="text-sm text-danger">
          {t('compare_failed', { years: failedYears.join(', ') })}
        </p>
      )}

      {isLoading ? (
        <div className="space-y-5 animate-pulse">
          <div className="grid grid-cols-3 gap-3">
            {[0, 1, 2].map((i) => (
              <Card key={i} size="sm">
                <Skeleton className="h-3 w-20 mb-3" />
                <Skeleton className="h-7 w-28" />
              </Card>
            ))}
          </div>
          <Card>
            <Skeleton className="h-3 w-40 mb-4" />
            <Skeleton className="h-44" />
          </Card>
        </div>
      ) : (
        <>
          {/* Métriques */}
          <div className="grid grid-cols-3 gap-3">
            <Metric
              label={t('metric_income')}
              value={fmt(incomeTotal)}
              variant="positive"
              icon={<TrendingUp size={15} />}
            />
            <Metric
              label={t('metric_expense')}
              value={fmt(expenseTotal)}
              variant="negative"
              icon={<TrendingDown size={15} />}
            />
            <Metric
              label={t('metric_balance')}
              value={fmt(bilan)}
              variant={bilan >= 0 ? 'positive' : 'negative'}
              icon={<Scale size={15} />}
            />
          </div>

          {wealthYears.length > 0 && (
            <>
              <SectionLabel label={t('section_wealth')} />
              <WealthEvolutionCard data={wealthYears} />
            </>
          )}

          {isCompareLoading && <SectionSkeleton label={t('section_summary')} />}
          {isComparing && (
            <>
              <SectionLabel label={t('section_summary')} />
              <ComparisonSummaryCard totals={reports} />
            </>
          )}

          {isCompareLoading ? (
            <SectionSkeleton label={t('section_monthly')} />
          ) : (
            <MonthlySection reports={reports} />
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <CategoryPieCard
              sectionLabel={t('section_expenses_cat')}
              data={expenseCatData}
              total={expenseTotal}
              emptyMessage={t('no_expenses')}
            />
            <CategoryPieCard
              sectionLabel={t('section_income_cat')}
              data={incomeCatData}
              total={incomeTotal}
              emptyMessage={t('no_income')}
            />
          </div>

          {isCompareLoading && <SectionSkeleton label={t('section_cat_comparison')} />}
          {isComparing && (
            <>
              <SectionLabel label={t('section_cat_comparison')} />
              <CategoryComparisonCard
                catTab={catTab}
                setCatTab={setCatTab}
                mergedCatData={mergedCatData}
                years={reports.map((r) => r.year)}
                accountId={accountId}
              />
            </>
          )}

          {stockGains.length > 0 && (
            <>
              <SectionLabel label={t('section_stock_gains')} />
              <StockGainsCard stockGains={stockGains} years={selectedYears} />
            </>
          )}
        </>
      )}
    </div>
  );
}
