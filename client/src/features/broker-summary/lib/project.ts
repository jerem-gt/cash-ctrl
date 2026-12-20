import type { TFunction } from 'i18next';

import { isRealDate } from '@/lib/dateUtils';
import { fmtCurrency } from '@/lib/format';

import { type BrokerComputation, isMainHomePurchase } from './calc';
import type { BrokerSettings } from './settings';

/** Montant facultatif : null si le champ est vide, 0 accepté (« aucun apport »). */
export function parseOptionalAmount(raw: string): number | null {
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Âge révolu à la date donnée ; null si la naissance est absente, invalide ou future. */
export function ageAt(birthDate: string, at: string): number | null {
  if (!isRealDate(birthDate) || birthDate > at) return null;
  const years = Number(at.slice(0, 4)) - Number(birthDate.slice(0, 4));
  const hadBirthday = at.slice(5) >= birthDate.slice(5);
  return hadBirthday ? years : years - 1;
}

/** Type d'achat et prix, « Résidence principale · 240 000 € » ; vide si rien n'est saisi. */
export function projectLabel(
  t: TFunction<'brokerSummary'>,
  type: BrokerSettings['projectType'],
  price: number | null,
): string {
  const typeLabel = type === '' ? '' : t(`project.type_${type}`);
  const priceLabel = price === null ? '' : fmtCurrency(price);
  return [typeLabel, priceLabel].filter(Boolean).join(' · ');
}

export interface ProjectComputation {
  price: number | null;
  works: number | null;
  notaryFees: number | null;
  downPayment: number | null;
  years: number | null;
  /** Prix, travaux et frais ; null tant que le prix est inconnu. */
  totalCost: number | null;
  /** null tant que le prix ou l'apport est inconnu. */
  loanAmount: number | null;
  /** Épargne mobilisable pour ce type d'achat moins l'apport ; négative si l'apport la dépasse. */
  savingsAfter: number | null;
  /** Part de l'apport que l'épargne ne couvre pas ; null si elle suffit. */
  shortfall: number | null;
}

/** Arrondi au centime, sans « -0 » : les soldes additionnés laissent un résidu flottant. */
const roundCents = (n: number) => Math.round(n * 100) / 100 + 0;

type Savings = Pick<BrokerComputation, 'availableTotal' | 'homePurchaseTotal'>;

export function computeProject(s: BrokerSettings, savings: Savings): ProjectComputation {
  const price = parseOptionalAmount(s.projectPrice);
  const works = parseOptionalAmount(s.projectWorks);
  const notaryFees = parseOptionalAmount(s.projectNotaryFees);
  const downPayment = parseOptionalAmount(s.projectDownPayment);
  const releasable = isMainHomePurchase(s) ? savings.homePurchaseTotal : 0;
  const usableSavings = roundCents(savings.availableTotal + releasable);
  const uncovered = roundCents((downPayment ?? 0) - Math.max(0, usableSavings));
  const totalCost = price === null ? null : price + (works ?? 0) + (notaryFees ?? 0);
  return {
    price,
    works,
    notaryFees,
    downPayment,
    years: parseOptionalAmount(s.projectYears),
    totalCost,
    loanAmount:
      totalCost === null || downPayment === null ? null : Math.max(0, totalCost - downPayment),
    savingsAfter: downPayment === null ? null : roundCents(usableSavings - downPayment),
    shortfall: uncovered > 0 ? uncovered : null,
  };
}
