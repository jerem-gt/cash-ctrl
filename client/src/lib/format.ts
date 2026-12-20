import type { Lang } from '@/api/client';
import i18n from '@/i18n';

import { isRealDate, parseLocalDate } from './dateUtils';

/** Langue de l'interface réduite aux langues supportées (fr par défaut). */
export function currentLang(): Lang {
  return i18n.language.startsWith('en') ? 'en' : 'fr';
}

export function currentLocale(): string {
  if (currentLang() === 'en') return 'en-GB';
  return 'fr-FR';
}

const nfCache = new Map<string, Intl.NumberFormat>();
const dfCache = new Map<string, Intl.DateTimeFormat>();

function nf(opts: Intl.NumberFormatOptions): Intl.NumberFormat {
  const locale = currentLocale();
  const key = `${locale}${JSON.stringify(opts)}`;
  let f = nfCache.get(key);
  if (f === undefined) {
    f = new Intl.NumberFormat(locale, opts);
    nfCache.set(key, f);
  }
  return f;
}

/** L'espace fine des milliers (U+202F) est presque invisible dans nos polices : espace insécable normale. */
export const formatNumber = (n: number, opts: Intl.NumberFormatOptions) =>
  nf(opts).format(n).replaceAll('\u202F', '\u00A0');

function df(opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const locale = currentLocale();
  const key = `${locale}${JSON.stringify(opts)}`;
  let f = dfCache.get(key);
  if (f === undefined) {
    f = new Intl.DateTimeFormat(locale, opts);
    dfCache.set(key, f);
  }
  return f;
}

export const fmtStockPrice = (n: number, currency = 'EUR') =>
  formatNumber(n, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });

export const fmt = (n: number) =>
  formatNumber(n, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

export const fmtCurrency = (n: number, currency = 'EUR') =>
  formatNumber(n, { style: 'currency', currency });

/** Montant sans devise, pour un champ prérempli : 3 421,10. */
export const fmtAmount = (n: number) =>
  formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmtDate = (s: string) =>
  df({ day: '2-digit', month: 'short', year: 'numeric' }).format(parseLocalDate(s));

export const fmtMonthYear = (s: string) =>
  df({ month: 'long', year: 'numeric' }).format(parseLocalDate(s));

/** Numéro français groupé par deux chiffres ; tout autre format est laissé tel que saisi. */
export function fmtPhone(raw: string): string {
  const m = /^(0|\+33)(\d)(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(raw.replaceAll(/[\s.-]/g, ''));
  if (m === null) return raw.trim();
  const [, prefix, first, ...pairs] = m;
  return [prefix === '0' ? `0${first}` : `+33 ${first}`, ...pairs].join(' ');
}

/** Jour de la semaine d'une date ISO (aaaa-mm-jj), null si vide, mal formée ou inexistante. */
export function fmtWeekday(s: string): { short: string; long: string } | null {
  if (!isRealDate(s)) return null;
  const d = parseLocalDate(s);
  return { short: df({ weekday: 'short' }).format(d), long: df({ weekday: 'long' }).format(d) };
}

export const fmtDateShort = (s: string) =>
  df({ day: '2-digit', month: 'short' }).format(parseLocalDate(s));

export function fmtMonthShort(d: Date): string {
  return df({ month: 'short' }).format(d).replace('.', '');
}

export function fmtDayNum(d: Date): string {
  return df({ day: '2-digit' }).format(d);
}

export function monthLabel(offset: number): string {
  const d = new Date();
  // Se caler sur le 1er du mois : sinon un jour absent du mois cible (31 mars - 1 mois) fait déborder Date sur le mois suivant.
  d.setDate(1);
  d.setMonth(d.getMonth() - offset);
  return df({ month: 'short' }).format(d);
}

/** Fraction (0.035) → pourcentage localisé (3,5 %), jusqu'à 2 décimales. */
export const fmtPercent = (fraction: number) =>
  formatNumber(fraction, { style: 'percent', maximumFractionDigits: 2 });
