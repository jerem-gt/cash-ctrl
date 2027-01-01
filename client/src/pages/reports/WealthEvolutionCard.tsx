import type { WealthEvolutionYear } from '@cashctrl/types';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Card, Skeleton } from '@/components/ui';
import { fmt } from '@/lib/format';

import {
  buildWealthRows,
  type WealthDetail,
  type WealthRow,
  type WealthSource,
} from './wealthEvolution';

const WealthChangeBarChart = lazy(() => import('@/components/charts/WealthChangeBarChart'));

const SOURCE_LABELS = {
  savings: 'wealth_savings',
  investment: 'wealth_investment',
  insurance: 'wealth_insurance',
  loans: 'wealth_loans',
  other: 'wealth_other',
} as const;

const SOURCE_COLORS: Record<WealthSource, string> = {
  savings: '#3b82f6',
  investment: '#8b5cf6',
  insurance: '#f59e0b',
  loans: '#ec4899',
  other: '#94a3b8',
};

const SAVINGS_LABELS = {
  income: 'wealth_income',
  interest: 'wealth_interest',
  expense: 'wealth_expense',
} as const;

const STICKY_CELL = 'sticky left-0 bg-surface py-2 pr-3 text-left';

function signed(value: number): string {
  // Arrondi d'abord : évite « -0 € » et « +0 € »
  const rounded = Math.round(value) + 0;
  return rounded > 0 ? `+${fmt(rounded)}` : fmt(rounded);
}

function signColor(value: number): string {
  const rounded = Math.round(value);
  if (rounded === 0) return 'text-content-muted';
  return rounded > 0 ? 'text-success' : 'text-danger';
}

/** Écart entre les deux années affichées, colonne absente au-delà. */
function DeltaCell({ values }: Readonly<{ values: number[] }>) {
  if (values.length !== 2) return null;
  const delta = values[0] - values[1];
  return (
    <td className={`py-2 pl-4 text-right tabular-nums font-medium ${signColor(delta)}`}>
      {signed(delta)}
    </td>
  );
}

function ValueCells({
  years,
  values,
  className,
}: Readonly<{ years: number[]; values: number[]; className: string }>) {
  return years.map((year, i) => (
    <td key={year} className={`py-2 pl-4 text-right tabular-nums ${className}`}>
      {signed(values[i])}
    </td>
  ));
}

function BalanceRow({
  label,
  years,
  values,
}: Readonly<{ label: string; years: number[]; values: number[] }>) {
  return (
    <tr className="border-b border-line-subtle last:border-0 text-content-muted">
      <th scope="row" className={`${STICKY_CELL} font-normal`}>
        {label}
      </th>
      {years.map((year, i) => (
        <td key={year} className="py-2 pl-4 text-right tabular-nums">
          {fmt(values[i])}
        </td>
      ))}
      {years.length === 2 && <td />}
    </tr>
  );
}

function SourceRows({ row, years }: Readonly<{ row: WealthRow; years: number[] }>) {
  const { t } = useTranslation('reports');
  const [open, setOpen] = useState(false);
  const label = t(SOURCE_LABELS[row.source]);
  const Chevron = open ? ChevronDown : ChevronRight;
  const dot = (
    <span
      aria-hidden="true"
      className="size-2 shrink-0 rounded-full"
      style={{ backgroundColor: SOURCE_COLORS[row.source] }}
    />
  );
  const detailLabel = (detail: WealthDetail) =>
    detail.label ?? t(SAVINGS_LABELS[detail.key as keyof typeof SAVINGS_LABELS]);

  return (
    <>
      <tr className="border-b border-line-subtle">
        <th scope="row" className={`${STICKY_CELL} font-medium text-content-secondary`}>
          {row.details.length === 0 ? (
            <span className="inline-flex items-center gap-1.5 pl-5">
              {dot}
              {label}
            </span>
          ) : (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 text-left hover:text-content"
            >
              <Chevron size={14} className="shrink-0" />
              {dot}
              {label}
            </button>
          )}
        </th>
        <ValueCells
          years={years}
          values={row.values}
          className="text-content-secondary font-medium"
        />
        <DeltaCell values={row.values} />
      </tr>
      {open &&
        row.details.map((detail) => (
          <tr key={detail.key} className="border-b border-line-subtle">
            <th scope="row" className={`${STICKY_CELL} pl-9 font-normal text-content-muted`}>
              {detailLabel(detail)}
            </th>
            <ValueCells years={years} values={detail.values} className="text-content-muted" />
            <DeltaCell values={detail.values} />
          </tr>
        ))}
    </>
  );
}

function WealthEvolutionChart({ rows, years }: Readonly<{ rows: WealthRow[]; years: number[] }>) {
  const { t } = useTranslation('reports');
  const data = years
    .map((year, i) => ({
      year: String(year),
      ...Object.fromEntries(rows.map((row) => [row.source, row.values[i]])),
    }))
    .sort((a, b) => a.year.localeCompare(b.year));
  const series = rows.map(({ source }) => ({
    key: source,
    label: t(SOURCE_LABELS[source]),
    color: SOURCE_COLORS[source],
  }));
  return (
    <Suspense fallback={<Skeleton className="h-60" />}>
      <WealthChangeBarChart data={data} series={series} />
    </Suspense>
  );
}

interface WealthEvolutionCardProps {
  /** Année principale en premier, puis les années comparées. */
  data: WealthEvolutionYear[];
}

export function WealthEvolutionCard({ data }: Readonly<WealthEvolutionCardProps>) {
  const { t } = useTranslation('reports');
  const years = data.map((y) => y.year);
  const rows = buildWealthRows(data);
  const totals = data.map((y) => y.end - y.start);

  return (
    <Card>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-content-faint border-b border-line-subtle">
              <td className={STICKY_CELL} />
              {data.map((y) => (
                <th key={y.year} scope="col" className="font-medium pb-2 pl-4 text-right">
                  {y.year}
                  {y.is_ytd && <span className="ml-1 text-[10px]">YTD</span>}
                </th>
              ))}
              {years.length === 2 && (
                <th scope="col" className="font-medium pb-2 pl-4 text-right">
                  {t('col_delta')}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            <BalanceRow label={t('wealth_start')} years={years} values={data.map((y) => y.start)} />
            {rows.map((row) => (
              <SourceRows key={row.source} row={row} years={years} />
            ))}
            <tr className="border-b border-line-subtle">
              <th scope="row" className={`${STICKY_CELL} font-semibold text-content`}>
                {t('wealth_total')}
              </th>
              {years.map((year, i) => (
                <td
                  key={year}
                  className={`py-2 pl-4 text-right tabular-nums font-semibold ${signColor(totals[i])}`}
                >
                  {signed(totals[i])}
                </td>
              ))}
              <DeltaCell values={totals} />
            </tr>
            <BalanceRow label={t('wealth_end')} years={years} values={data.map((y) => y.end)} />
          </tbody>
        </table>
      </div>
      {data.length > 1 && (
        <div className="mt-5">
          <WealthEvolutionChart rows={rows} years={years} />
        </div>
      )}
    </Card>
  );
}
