import { useTranslation } from 'react-i18next';

import { parseOptionalAmount } from '@/lib/amountInput';
import { fmt, fmtPercent, formatNumber } from '@/lib/format';

import { type BrokerComputation, parseAmount } from '../lib/calc';
import { computeFinancing, type ProjectComputation, surfaceRange } from '../lib/project';
import type { BrokerSettings } from '../lib/settings';

export interface Fact {
  label: string;
  value: string;
  /** Précision en petit sous la valeur. */
  detail?: string;
  strong?: boolean;
}

export const textFact = (label: string, value: string): Fact | null =>
  value.trim() === '' ? null : { label, value: value.trim() };

const moneyFact = (label: string, amount: number | null, detail = ''): Fact | null =>
  amount === null ? null : { label, value: fmt(amount), detail };

const strong = (fact: Fact | null): Fact | null => fact && { ...fact, strong: true };

const joined = (parts: (string | null)[], separator: string): string =>
  parts.filter(Boolean).join(separator);

/** Coût total et son détail ; sans prix, travaux et frais restent affichés seuls. */
function useCostFacts(p: ProjectComputation): (Fact | null)[] {
  const { t } = useTranslation('brokerSummary');
  if (p.totalCost === null)
    return [
      moneyFact(t('project.works'), p.works),
      moneyFact(t('project.notary_fees'), p.notaryFees),
    ];
  const detail = joined(
    [
      p.works ? t('project.including_works', { amount: fmt(p.works) }) : null,
      p.notaryFees ? t('project.including_notary_fees', { amount: fmt(p.notaryFees) }) : null,
    ],
    ', ',
  );
  return detail === '' ? [] : [moneyFact(t('project.total_cost'), p.totalCost, detail)];
}

/** Montant à emprunter, sa durée et ses taux ; les conditions seules tant que le montant est inconnu. */
function useLoanFact(s: BrokerSettings, p: ProjectComputation): Fact | null {
  const { t } = useTranslation('brokerSummary');
  const duration = p.years ? t('project.duration_value', { count: p.years }) : null;
  const rate = parseOptionalAmount(s.projectRate);
  const insurance = parseAmount(s.projectInsuranceRate);
  const loan = [
    duration && t('project.over', { duration }),
    rate === null ? null : t('project.at_rate', { rate: fmtPercent(rate / 100) }),
  ];
  const terms = joined(
    [
      joined(loan, ' '),
      insurance === null ? null : t('project.insurance_at', { rate: fmtPercent(insurance / 100) }),
    ],
    ', ',
  );
  return p.loanAmount === null
    ? textFact(t('project.loan_terms'), terms)
    : strong(moneyFact(t('project.loan_amount'), p.loanAmount, terms));
}

function usePaymentFact(
  s: BrokerSettings,
  p: ProjectComputation,
  c: BrokerComputation,
): Fact | null {
  const { t } = useTranslation('brokerSummary');
  const financing = computeFinancing(s, p, c);
  if (financing === null) return null;
  const { payment, debtRatio } = financing;
  const isInsured = parseAmount(s.projectInsuranceRate) !== null;
  const details = [
    isInsured ? t('project.with_insurance') : t('project.without_insurance'),
    debtRatio === null ? null : t('project.debt_ratio', { rate: fmtPercent(debtRatio) }),
  ];
  return strong(moneyFact(t('project.payment'), payment, joined(details, ', ')));
}

/** Coût, apport et prêt portent leur détail : le projet tient en deux rangées à l'impression. */
export function useProjectFacts(
  s: BrokerSettings,
  p: ProjectComputation,
  c: BrokerComputation,
): (Fact | null)[] {
  const { t } = useTranslation('brokerSummary');
  const costFacts = useCostFacts(p);
  const paymentFact = usePaymentFact(s, p, c);
  const loanFact = useLoanFact(s, p);
  /** Une valeur seule, ou « 50 à 70 ». */
  const range = (values: string[]): string =>
    values.length === 2 ? t('project.range', { min: values[0], max: values[1] }) : values.join('');
  const surface = range(surfaceRange(s).map((v) => formatNumber(v, { maximumFractionDigits: 1 })));
  return [
    textFact(t('project.type'), s.projectType === '' ? '' : t(`project.type_${s.projectType}`)),
    textFact(t('project.location'), s.projectLocation),
    textFact(t('project.surface_fact'), surface === '' ? '' : `${surface} m²`),
    textFact(t('project.price'), range([p.priceMin, p.price].filter((v) => v !== null).map(fmt))),
    textFact(t('project.timeline'), s.projectTimeline),
    ...costFacts,
    p.downPayment === null
      ? textFact(t('project.down_payment_source'), s.projectDownPaymentSource)
      : moneyFact(t('project.down_payment'), p.downPayment, s.projectDownPaymentSource.trim()),
    loanFact,
    paymentFact,
    moneyFact(t('project.savings_after'), p.savingsAfter),
  ];
}
