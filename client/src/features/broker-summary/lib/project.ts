import {
  computeOffer,
  emptyOffer,
  type OfferResult,
  toFinances,
} from '@/features/loan-simulator/lib/simulation';
import { parseOptionalAmount } from '@/lib/amountInput';
import { isRealDate } from '@/lib/dateUtils';

import { type BrokerComputation, isMainHomePurchase, parseAmount } from './calc';
import type { BrokerSettings } from './settings';

/** Âge révolu à la date donnée ; null si la naissance est absente, invalide ou future. */
export function ageAt(birthDate: string, at: string): number | null {
  if (!isRealDate(birthDate) || birthDate > at) return null;
  const years = Number(at.slice(0, 4)) - Number(birthDate.slice(0, 4));
  const hadBirthday = at.slice(5) >= birthDate.slice(5);
  return hadBirthday ? years : years - 1;
}

export interface ProjectComputation {
  /** Bas de la fourchette ; null s'il n'est pas sous le prix. */
  priceMin: number | null;
  /** Un minimum est saisi mais ne peut pas former de fourchette. */
  isPriceMinIgnored: boolean;
  price: number | null;
  works: number | null;
  notaryFees: number | null;
  /** Apport retenu, plafonné au coût total quand il est connu. */
  downPayment: number | null;
  years: number | null;
  /** Prix, travaux et frais ; null tant que le prix est inconnu. */
  totalCost: number | null;
  /** null tant que le prix ou l'apport est inconnu. */
  loanAmount: number | null;
  /** Part de l'apport saisi que l'épargne mobilisable ne couvre pas ; null si elle suffit. */
  shortfall: number | null;
}

/** Arrondi au centime, sans « -0 » : les soldes additionnés laissent un résidu flottant. */
const roundCents = (n: number) => Math.round(n * 100) / 100 + 0;

type Savings = Pick<BrokerComputation, 'availableTotal' | 'homePurchaseTotal'>;

export function computeProject(s: BrokerSettings, savings: Savings): ProjectComputation {
  const price = parseOptionalAmount(s.projectPrice);
  const priceMin = parseAmount(s.projectPriceMin);
  const works = parseOptionalAmount(s.projectWorks);
  const notaryFees = parseOptionalAmount(s.projectNotaryFees);
  const enteredDownPayment = parseOptionalAmount(s.projectDownPayment);
  const releasable = isMainHomePurchase(s) ? savings.homePurchaseTotal : 0;
  const usableSavings = roundCents(savings.availableTotal + releasable);
  const uncovered = roundCents((enteredDownPayment ?? 0) - Math.max(0, usableSavings));
  const totalCost = price === null ? null : roundCents(price + (works ?? 0) + (notaryFees ?? 0));
  const downPayment =
    totalCost === null || enteredDownPayment === null
      ? enteredDownPayment
      : Math.min(enteredDownPayment, totalCost);
  const isRange = price !== null && priceMin !== null && priceMin < price;
  return {
    priceMin: isRange ? priceMin : null,
    isPriceMinIgnored: priceMin !== null && !isRange,
    price,
    works,
    notaryFees,
    downPayment,
    years: parseOptionalAmount(s.projectYears),
    totalCost,
    loanAmount:
      totalCost === null || downPayment === null ? null : roundCents(totalCost - downPayment),
    shortfall: uncovered > 0 ? uncovered : null,
  };
}

type Budget = Pick<BrokerComputation, 'incomeTotal' | 'monthlyCommitments' | 'affordablePayment'>;

/** Mensualité et endettement après projet, calculés comme dans le simulateur ; null sans montant, durée ou taux. */
export function computeFinancing(
  s: BrokerSettings,
  project: Pick<ProjectComputation, 'loanAmount' | 'years'>,
  c: Budget,
): Pick<OfferResult, 'payment' | 'debtRatio' | 'remainingIncome'> | null {
  const offer = {
    ...emptyOffer(1),
    rate: s.projectRate,
    insuranceRate: s.projectInsuranceRate,
  };
  return computeOffer(offer, project.loanAmount, project.years, toFinances(c));
}

export interface AfterPurchase {
  /** Mensualité du nouveau prêt ; null sans durée ou taux. */
  payment: number | null;
  /** Charges conservées plus la nouvelle mensualité. */
  commitments: number | null;
  debtRatio: number | null;
  remainingIncome: number | null;
  /** Épargne totale moins l'apport retenu. */
  savings: number;
}

type Situation = Budget & Pick<BrokerComputation, 'debtRatio' | 'savingsTotal'>;

/** Budget une fois le bien acheté ; null tant que le montant à emprunter est inconnu. */
export function computeAfterPurchase(
  s: BrokerSettings,
  project: Pick<ProjectComputation, 'loanAmount' | 'downPayment' | 'years'>,
  c: Situation,
): AfterPurchase | null {
  if (project.loanAmount === null || project.downPayment === null) return null;
  const savings = roundCents(c.savingsTotal - project.downPayment);
  // Achat sans prêt : aucune mensualité ne s'ajoute.
  if (project.loanAmount === 0) {
    return {
      payment: 0,
      commitments: roundCents(c.monthlyCommitments),
      debtRatio: c.debtRatio,
      remainingIncome: c.incomeTotal > 0 ? roundCents(c.incomeTotal - c.monthlyCommitments) : null,
      savings,
    };
  }
  const financing = computeFinancing(s, project, c);
  if (financing === null) {
    return { payment: null, commitments: null, debtRatio: null, remainingIncome: null, savings };
  }
  const { payment, debtRatio, remainingIncome } = financing;
  return {
    payment: roundCents(payment),
    commitments: roundCents(c.monthlyCommitments + payment),
    debtRatio,
    remainingIncome: remainingIncome === null ? null : roundCents(remainingIncome),
    savings,
  };
}

/** Surfaces saisies, de la plus petite à la plus grande : une ou deux valeurs. */
export function surfaceRange(s: BrokerSettings): number[] {
  const values = [s.projectSurfaceMin, s.projectSurface].map(parseAmount).filter((v) => v !== null);
  return [...new Set(values)].toSorted((a, b) => a - b);
}
