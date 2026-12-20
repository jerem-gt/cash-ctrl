import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Alert } from '@/components/ui';
import { MAX_DEBT_RATIO } from '@/features/broker-summary/lib/calc';
import { fmt, fmtCurrency, fmtPercent } from '@/lib/format';

import type { OfferResult } from '../lib/simulation';

function Row({
  label,
  strong = false,
  children,
}: Readonly<{ label: string; strong?: boolean; children: ReactNode }>) {
  const tone = strong ? 'font-medium text-content' : 'text-content-secondary';
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1.5 text-sm ${tone}`}>
      <dt>{label}</dt>
      <dd className="shrink-0 tabular-nums">{children}</dd>
    </div>
  );
}

function Badge({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <span className="rounded-full bg-success-surface px-2 py-0.5 text-[11px] font-medium text-success">
      {children}
    </span>
  );
}

interface Props {
  result: OfferResult | null;
  borrowable: number | null;
  /** Réserve la place des pastilles : les lignes restent alignées d'une offre à l'autre. */
  isCompared: boolean;
  isLowestPayment: boolean;
  isLowestCost: boolean;
}

export function OfferResults({
  result,
  borrowable,
  isCompared,
  isLowestPayment,
  isLowestCost,
}: Readonly<Props>) {
  const { t } = useTranslation('loanSimulator');
  const max = fmtPercent(MAX_DEBT_RATIO);
  const isOverMax = (result?.debtRatio ?? 0) > MAX_DEBT_RATIO;
  return (
    <div className="space-y-3 border-t border-line-subtle pt-4">
      {result === null ? (
        <p className="text-sm text-content-muted">{t('result.incomplete')}</p>
      ) : (
        <>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-content-subtle">
              {t('result.payment')}
            </p>
            <p className="font-display text-2xl tabular-nums">{fmtCurrency(result.payment)}</p>
            <p className="text-xs text-content-muted">
              {t('result.payment_insurance', { amount: fmtCurrency(result.monthlyInsurance) })}
            </p>
          </div>
          {isCompared && (
            <div className="flex flex-wrap gap-1.5 empty:hidden md:min-h-5.5 md:empty:flex">
              {isLowestPayment && <Badge>{t('result.lowest_payment')}</Badge>}
              {isLowestCost && <Badge>{t('result.lowest_cost')}</Badge>}
            </div>
          )}
          <dl className="divide-y divide-line-subtle">
            <Row label={t('result.interest')}>{fmt(result.interest)}</Row>
            <Row label={t('result.insurance')}>{fmt(result.insurance)}</Row>
            <Row label={t('result.fees')}>{fmt(result.fees)}</Row>
            <Row label={t('result.total_cost')} strong>
              {fmt(result.totalCost)}
            </Row>
            {result.apr !== null && <Row label={t('result.apr')}>{fmtPercent(result.apr)}</Row>}
            {result.debtRatio !== null && (
              <Row label={t('result.debt_ratio')} strong>
                <span className={isOverMax ? 'text-danger' : undefined}>
                  {fmtPercent(result.debtRatio)}
                </span>
              </Row>
            )}
            {result.remainingIncome !== null && (
              <Row label={t('result.remaining_income')}>{fmt(result.remainingIncome)}</Row>
            )}
          </dl>
          {isOverMax && <Alert variant="warning">{t('result.over_max', { max })}</Alert>}
        </>
      )}
      {borrowable !== null && (
        <p className="rounded-lg bg-surface-muted px-3 py-2 text-sm text-content-secondary">
          {t('result.borrowable', { max })}{' '}
          <strong className="font-medium tabular-nums text-content">{fmt(borrowable)}</strong>
        </p>
      )}
    </div>
  );
}
