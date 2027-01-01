import type { InsuranceOperation, InsuranceSupportView } from '@cashctrl/types';

import { toCents, toEuros } from '@/lib/money';

import { useInsuranceOperations } from './useInsurance';

const POSITIVE_TYPES = new Set<InsuranceOperation['type']>([
  'versement',
  'arbitrage_in',
  'interets',
  'revalorisation',
]);

/** Valeur d'un support en fin de journée à la date donnée : valeur actuelle moins les opérations postérieures. */
export function supportValueAt(
  support: InsuranceSupportView,
  operations: InsuranceOperation[],
  date: string,
): number {
  const later = operations
    .filter((op) => op.support_id === support.id && op.date > date)
    .reduce((sum, op) => {
      const gross = POSITIVE_TYPES.has(op.type) ? op.amount : -op.amount;
      return sum + gross - op.fees - op.social_fees;
    }, 0);
  return toEuros(toCents(support.value - later));
}

/** undefined tant que la valeur est inconnue : opérations non chargées ou date vidée. */
export function useSupportValueAt(
  accountId: number,
  support: InsuranceSupportView,
  date: string,
): number | undefined {
  const { data: operations } = useInsuranceOperations(accountId);
  if (operations === undefined || date === '') return undefined;
  return supportValueAt(support, operations, date);
}
