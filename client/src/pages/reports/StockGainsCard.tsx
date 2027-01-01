import type { YearlyReturn } from '@cashctrl/types';
import { useTranslation } from 'react-i18next';

import { Card } from '@/components/ui';
import { fmt } from '@/lib/format';

import { DeltaCell, DeltaHeader, signColor, signed } from './DeltaCell';

interface StockGainEntry {
  account_id: number;
  account_name: string;
  /** Un rendement par année affichée, absent si le compte n'existait pas encore. */
  returns: (YearlyReturn | undefined)[];
}

function GainCell({ yearly }: Readonly<{ yearly: YearlyReturn | undefined }>) {
  if (yearly === undefined) {
    return <td className="py-2 pl-4 text-right text-content-faint">—</td>;
  }
  const { gain, return_pct: pct } = yearly;
  return (
    <td
      className={`py-2 pl-4 text-right tabular-nums font-medium whitespace-nowrap ${signColor(gain)}`}
    >
      {signed(gain)}
      {pct !== null && (
        <span className="ml-1 text-[10px] font-normal text-content-muted">
          ({pct >= 0 ? '+' : ''}
          {pct.toFixed(1)} %)
        </span>
      )}
    </td>
  );
}

/** Début, fin et flux de l'année principale. */
function ValueCells({ yearly }: Readonly<{ yearly: YearlyReturn | undefined }>) {
  return (['start_value', 'end_value', 'net_flows'] as const).map((field) => (
    <td key={field} className="py-2 pl-4 text-right tabular-nums text-content-muted">
      {yearly === undefined ? '—' : fmt(yearly[field])}
    </td>
  ));
}

interface StockGainsCardProps {
  stockGains: StockGainEntry[];
  /** Année principale en premier, puis les années comparées. */
  years: number[];
}

export function StockGainsCard({ stockGains, years }: Readonly<StockGainsCardProps>) {
  const { t } = useTranslation('reports');
  // Au-delà de deux années, seule la performance est gardée
  const showValues = years.length <= 2;
  return (
    <Card>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-content-faint border-b border-line-subtle">
              <th className="sticky left-0 bg-surface font-medium pb-2">{t('stock_account')}</th>
              {showValues && (
                <>
                  <th className="font-medium pb-2 pl-4 text-right">{t('stock_start')}</th>
                  <th className="font-medium pb-2 pl-4 text-right">{t('stock_end')}</th>
                  <th className="font-medium pb-2 pl-4 text-right">{t('stock_flows')}</th>
                </>
              )}
              {years.map((year) => (
                <th key={year} className="font-medium pb-2 pl-4 text-right">
                  {t('stock_gain')} {year}
                </th>
              ))}
              <DeltaHeader yearCount={years.length} />
            </tr>
          </thead>
          <tbody>
            {stockGains.map(({ account_id, account_name, returns }) => (
              <tr key={account_id} className="border-b border-line-subtle last:border-0">
                <td className="sticky left-0 bg-surface py-2 pr-3 text-content-secondary">
                  {account_name}
                  {returns[0]?.is_ytd && (
                    <span className="ml-1.5 text-[10px] text-content-faint">YTD</span>
                  )}
                </td>
                {showValues && <ValueCells yearly={returns[0]} />}
                {years.map((year, i) => (
                  <GainCell key={year} yearly={returns[i]} />
                ))}
                <DeltaCell values={returns.map((r) => r?.gain)} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
