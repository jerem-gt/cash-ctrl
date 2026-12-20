import { formatLocalDate, parseLocalDate } from '@/lib/dateUtils';

import type { BrokerComputation } from './calc';
import type { BrokerSettings } from './settings';

/** Montant facultatif : null si le champ est vide, 0 accepté (« aucun apport »). */
export function parseOptionalAmount(raw: string): number | null {
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = parseLocalDate(value);
  return !Number.isNaN(d.getTime()) && formatLocalDate(d) === value;
}

/** Âge révolu à la date donnée ; null si la naissance est absente, invalide ou future. */
export function ageAt(birthDate: string, at: string): number | null {
  if (!isRealDate(birthDate) || birthDate > at) return null;
  const years = Number(at.slice(0, 4)) - Number(birthDate.slice(0, 4));
  const hadBirthday = at.slice(5) >= birthDate.slice(5);
  return hadBirthday ? years : years - 1;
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
  /** Épargne disponible et débloquable moins l'apport ; négative si l'apport la dépasse. */
  savingsAfter: number | null;
}

type Savings = Pick<BrokerComputation, 'availableTotal' | 'homePurchaseTotal'>;

export function computeProject(s: BrokerSettings, savings: Savings): ProjectComputation {
  const price = parseOptionalAmount(s.projectPrice);
  const works = parseOptionalAmount(s.projectWorks);
  const notaryFees = parseOptionalAmount(s.projectNotaryFees);
  const downPayment = parseOptionalAmount(s.projectDownPayment);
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
    savingsAfter:
      downPayment === null
        ? null
        : savings.availableTotal + savings.homePurchaseTotal - downPayment,
  };
}
