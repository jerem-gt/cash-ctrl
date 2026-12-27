import type { TFunction } from 'i18next';

import { parseOptionalAmount } from '@/lib/amountInput';
import { isRealDate, today } from '@/lib/dateUtils';
import { fmt, fmtMonthYear, fmtPercent, formatNumber } from '@/lib/format';

import { type IncomeRow, lineName, parseAmount } from './calc';
import { ageAt, type ProjectComputation, surfaceRange } from './project';
import type { BrokerSettings } from './settings';
import { careerYears } from './track-record';

type T = TFunction<'brokerSummary'>;

const filled = (parts: string[]): string[] => parts.map((p) => p.trim()).filter(Boolean);

/** « CDI depuis mars 2019 », le contrat seul ou la date seule ; une date future est ignorée. */
function contractPart(t: T, s: BrokerSettings, now: string): string {
  const contract = s.contract === '' ? '' : t(`profile.contract_${s.contract}`);
  if (!isRealDate(s.jobSince) || s.jobSince > now) return contract;
  const date = fmtMonthYear(s.jobSince);
  return contract === ''
    ? t('header.in_post_since', { date })
    : `${contract} ${t('profile.since', { date })}`;
}

/** Les deux lignes de l'en-tête, « · » entre les seules valeurs renseignées ; vide si aucune. */
export function profileLines(
  t: T,
  s: BrokerSettings,
  now = today(),
): { main: string; secondary: string } {
  const age = ageAt(s.birthDate, now);
  const experience = careerYears(s.careerSince, now);
  const bank = s.mainBank.trim();
  const children = Number.parseInt(s.children, 10);
  const main = [
    age === null ? '' : t('profile.years_value', { count: age }),
    s.familyStatus === '' ? '' : t(`profile.family_${s.familyStatus}`),
    children > 0 ? t('header.children', { count: children }) : '',
    s.firstTimeBuyer ? t('header.first_time_buyer') : '',
    s.job,
    contractPart(t, s, now),
  ];
  const secondary = [
    s.employer,
    experience === null ? '' : t('header.experience', { count: experience }),
    bank === '' ? '' : t('header.main_bank', { name: bank }),
  ];
  return { main: filled(main).join(' · '), secondary: filled(secondary).join(' · ') };
}

/** « Résidence principale · Lyon · 50 à 70 m² · début 2027 ». */
export function projectDescription(t: T, s: BrokerSettings): string {
  const surfaces = surfaceRange(s).map((v) => formatNumber(v, { maximumFractionDigits: 1 }));
  const range =
    surfaces.length === 2
      ? t('project.range', { min: surfaces[0], max: surfaces[1] })
      : surfaces.join('');
  return filled([
    s.projectType === '' ? '' : t(`project.type_${s.projectType}`),
    s.projectLocation,
    range === '' ? '' : `${range} m²`,
    s.projectTimeline,
  ]).join(' · ');
}

/** Prix seul ou fourchette ; vide sans prix. */
export function priceLabel(t: T, p: Pick<ProjectComputation, 'price' | 'priceMin'>): string {
  if (p.price === null) return '';
  return p.priceMin === null
    ? fmt(p.price)
    : t('project.range', { min: fmt(p.priceMin), max: fmt(p.price) });
}

/** « 20 ans à 3,4 %, assurance 0,3 % », selon ce qui est saisi. */
export function loanTerms(t: T, s: BrokerSettings, years: number | null): string {
  const rate = parseOptionalAmount(s.projectRate);
  const insurance = parseAmount(s.projectInsuranceRate);
  const loan = filled([
    years ? t('project.duration_value', { count: years }) : '',
    rate === null ? '' : t('project.at_rate', { rate: fmtPercent(rate / 100) }),
  ]).join(' ');
  return filled([
    loan,
    insurance === null ? '' : t('project.insurance_at', { rate: fmtPercent(insurance / 100) }),
  ]).join(', ');
}

export function incomeName(t: T, row: IncomeRow): string {
  if (row.line !== null) return lineName(row.line, t('settings.uncategorized'));
  if (row.source.type === 'payslip') return t('doc.salary_payslip');
  if (row.source.type === 'variable') return t('doc.salary_variable');
  return t('doc.salary_tax');
}
