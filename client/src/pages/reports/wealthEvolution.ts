import type { AccountGain, WealthEvolutionYear } from '@cashctrl/types';

const WEALTH_SOURCES = ['savings', 'investment', 'insurance', 'loans', 'other'] as const;
export type WealthSource = (typeof WEALTH_SOURCES)[number];

export interface WealthDetail {
  key: string;
  /** Nom de compte ; absent pour les lignes traduites de l'épargne. */
  label?: string;
  values: number[];
}

export interface WealthRow {
  source: WealthSource;
  values: number[];
  details: WealthDetail[];
}

const sumGains = (gains: AccountGain[]) => gains.reduce((sum, g) => sum + g.gain, 0);

function sourceValue(y: WealthEvolutionYear, source: WealthSource): number {
  switch (source) {
    case 'savings':
      return y.income + y.interest - y.expense;
    case 'investment':
      return sumGains(y.investment);
    case 'insurance':
      return sumGains(y.insurance);
    case 'loans':
      return y.loans;
    case 'other':
      return y.other;
  }
}

function accountDetails(gainsByYear: AccountGain[][]): WealthDetail[] {
  const names = new Map(gainsByYear.flat().map((g) => [g.account_id, g.account_name]));
  return [...names].map(([id, label]) => ({
    key: String(id),
    label,
    values: gainsByYear.map((gains) => gains.find((g) => g.account_id === id)?.gain ?? 0),
  }));
}

function sourceDetails(years: WealthEvolutionYear[], source: WealthSource): WealthDetail[] {
  switch (source) {
    case 'savings':
      return [
        { key: 'income', values: years.map((y) => y.income) },
        { key: 'interest', values: years.map((y) => y.interest) },
        { key: 'expense', values: years.map((y) => -y.expense) },
      ];
    case 'investment':
      return accountDetails(years.map((y) => y.investment));
    case 'insurance':
      return accountDetails(years.map((y) => y.insurance));
    default:
      return [];
  }
}

/** Une ligne par origine, une valeur par année ; l'épargne reste affichée même à zéro. */
export function buildWealthRows(years: WealthEvolutionYear[]): WealthRow[] {
  return WEALTH_SOURCES.map((source) => ({
    source,
    values: years.map((y) => sourceValue(y, source)),
    details: sourceDetails(years, source),
  })).filter((row) => row.source === 'savings' || row.values.some((v) => Math.abs(v) >= 0.5));
}
