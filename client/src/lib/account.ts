import type { Account, AccountType, Bank } from '@cashctrl/types';
import { type TFunction } from 'i18next';

import { parseLocalDate } from '@/lib/dateUtils';

type TAccounts = TFunction<'accounts'>;

/** Type proposé par défaut : le plus ancien (« Courant »), quel que soit l'ordre d'affichage. */
export function defaultAccountTypeId(types: Pick<AccountType, 'id'>[]): number | null {
  return types.length === 0 ? null : Math.min(...types.map((at) => at.id));
}

/**
 * Index { nom de banque → sort_order }, prêt à passer à groupAccountsByBank.
 * Les comptes sans banque (clé '') sont rangés en dernier au moment du tri.
 */
export function bankSortOrderMap(banks: Bank[]): Record<string, number> {
  return Object.fromEntries(banks.map((b) => [b.name, b.sort_order]));
}

/**
 * Regroupe une liste de comptes par banque puis trie les groupes selon
 * `sortOrderMap` (sort_order de la banque), avec les comptes sans banque
 * en dernier. À sort_order égal, tri alphabétique.
 */
export function groupAccountsByBank(
  accounts: Account[],
  sortOrderMap: Record<string, number>,
): { bank: string | null; accounts: Account[] }[] {
  const groupMap = new Map<string, Account[]>();
  for (const acc of accounts) {
    const key = acc.bank ?? '';
    if (!groupMap.has(key)) groupMap.set(key, []);
    groupMap.get(key)!.push(acc);
  }
  return [...groupMap.entries()]
    .sort(([a], [b]) => {
      if (a === '') return 1;
      if (b === '') return -1;
      const orderA = sortOrderMap[a] ?? Infinity;
      const orderB = sortOrderMap[b] ?? Infinity;
      if (orderA !== orderB) return orderA - orderB;
      return a.localeCompare(b);
    })
    .map(([bank, accs]) => ({ bank: bank === '' ? null : bank, accounts: accs }));
}

export function isFavorite(account: Account): boolean {
  return account.favorite_order !== null;
}

/** Comptes favoris actifs, triés par favorite_order. */
export function favoriteAccounts(accounts: Account[]): Account[] {
  return accounts
    .filter((a) => isFavorite(a) && !a.closed_at)
    .sort((a, b) => (a.favorite_order ?? 0) - (b.favorite_order ?? 0));
}

/**
 * Comptes « liquides » éligibles comme source/destination d'un flux : ni
 * enveloppe (assurance/PER/bourse), ni clôturés, en excluant le compte courant
 * de l'opération.
 */
export function liquidAccounts(accounts: Account[], exceptId: number): Account[] {
  return accounts.filter(
    (a) => a.envelope_type == null && a.closed_at == null && a.id !== exceptId,
  );
}

/** Solde comptable ; pour un prêt, il inclut les intérêts des échéances à venir. */
export function accountLedgerBalance(a: Account): number {
  if (a.envelope_type === 'life_insurance' || a.envelope_type === 'per') {
    return a.balance_insurance;
  }
  return a.balance + a.balance_stocks;
}

/** Valeur du compte dans le patrimoine ; un prêt en cours compte pour son capital restant dû. */
export function accountDisplayBalance(a: Account): number {
  if (a.envelope_type === 'loan' && !a.closed_at && a.capital_restant_du !== null) {
    return 0 - Math.max(0, a.capital_restant_du);
  }
  return accountLedgerBalance(a);
}

export function accountSeniority(openingDate: string, t: TAccounts): string {
  const open = parseLocalDate(openingDate);
  const now = new Date();
  let years = now.getFullYear() - open.getFullYear();
  let months = now.getMonth() - open.getMonth();
  if (now.getDate() < open.getDate()) months--;
  if (months < 0) {
    years--;
    months += 12;
  }
  if (years === 0 && months === 0) return t('seniority.less_than_month');
  if (years === 0) return t('seniority.months', { count: months });
  if (months === 0) return t('seniority.year', { count: years });
  return t('seniority.year_months', { count: years, months });
}
