import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import i18n from '@/i18n';

import { isSameMonth, isThisMonth, today } from './dateUtils';
import {
  currentLang,
  fmt,
  fmtAmount,
  fmtCurrency,
  fmtDate,
  fmtDateShort,
  fmtPhone,
  fmtWeekday,
  formatNumber,
  monthLabel,
} from './format';

describe('currentLang', () => {
  afterEach(async () => {
    await i18n.changeLanguage('fr');
  });

  it('renvoie en pour une langue anglaise (en, en-GB)', async () => {
    await i18n.changeLanguage('en-GB');
    expect(currentLang()).toBe('en');
  });

  it('renvoie fr pour le français ou une langue non supportée', async () => {
    await i18n.changeLanguage('fr');
    expect(currentLang()).toBe('fr');
    await i18n.changeLanguage('de');
    expect(currentLang()).toBe('fr');
  });
});

describe('séparateur de milliers', () => {
  it("utilise l'espace insécable normale, jamais l'espace fine", () => {
    expect(fmt(1234567)).toBe('1\u00A0234\u00A0567\u00A0€');
    expect(fmtCurrency(5176.3)).toBe('5\u00A0176,30\u00A0€');
    expect(formatNumber(12345, {})).toBe('12\u00A0345');
  });
});

describe('fmt', () => {
  it('formate un entier positif en euros sans décimales', () => {
    const result = fmt(1234);
    expect(result).toMatch(/1.234/); // espace insécable ou normal selon ICU
    expect(result).toContain('€');
  });

  it('supprime les décimales', () => {
    expect(fmt(1234.9)).not.toContain(',');
    expect(fmt(1234.9)).toContain('€');
  });

  it('formate zéro', () => {
    expect(fmt(0)).toMatch(/0/);
    expect(fmt(0)).toContain('€');
  });

  it('formate un montant négatif', () => {
    const result = fmt(-50);
    expect(result).toContain('50');
    expect(result).toContain('€');
  });
});

describe('fmtCurrency', () => {
  it('inclut les centimes', () => {
    const result = fmtCurrency(24.5);
    expect(result).toMatch(/24/);
    expect(result).toMatch(/50/);
    expect(result).toContain('€');
  });

  it('affiche deux décimales pour un entier', () => {
    const result = fmtCurrency(100);
    expect(result).toMatch(/100/);
    expect(result).toContain('€');
  });
});

describe('fmtDate', () => {
  it('formate une date ISO en français avec jour, mois abrégé et année', () => {
    const result = fmtDate('2026-04-25');
    expect(result).toContain('25');
    expect(result).toContain('2026');
    expect(result).toMatch(/avr/i);
  });

  it('formate janvier', () => {
    const result = fmtDate('2026-01-15');
    expect(result).toContain('15');
    expect(result).toContain('2026');
    expect(result).toMatch(/jan/i);
  });
});

describe('fmtDateShort', () => {
  it("inclut le jour et le mois mais pas l'année", () => {
    const result = fmtDateShort('2026-04-25');
    expect(result).toContain('25');
    expect(result).not.toContain('2026');
    expect(result).toMatch(/avr/i);
  });
});

describe('fmtAmount', () => {
  it('arrondit un résidu de calcul et garde deux décimales, sans devise', () => {
    expect(fmtAmount(3421.1000000000004)).toBe('3\u00A0421,10');
    expect(fmtAmount(462.3)).toBe('462,30');
  });
});

describe('fmtPhone', () => {
  it('groupe un numéro français par deux chiffres, quelle que soit la saisie', () => {
    expect(fmtPhone('0123456789')).toBe('01 23 45 67 89');
    expect(fmtPhone(' 01.23-45 67 89 ')).toBe('01 23 45 67 89');
    expect(fmtPhone('+33612345678')).toBe('+33 6 12 34 56 78');
  });

  it('laisse tout autre format tel que saisi', () => {
    expect(fmtPhone(' +44 20 7946 0000 ')).toBe('+44 20 7946 0000');
    expect(fmtPhone('')).toBe('');
  });
});

describe('fmtWeekday', () => {
  afterEach(async () => {
    await i18n.changeLanguage('fr');
  });

  it('renvoie le jour abrégé et complet en français', () => {
    expect(fmtWeekday('2026-11-15')).toEqual({ short: 'dim.', long: 'dimanche' });
  });

  it('renvoie le jour en anglais', async () => {
    await i18n.changeLanguage('en');
    expect(fmtWeekday('2026-11-15')).toEqual({ short: 'Sun', long: 'Sunday' });
  });

  it.each(['', '2026-11', '15/11/2026', '2026-13-01', '2026-02-30', '2026-04-31'])(
    'renvoie null pour %j',
    (value) => {
      expect(fmtWeekday(value)).toBeNull();
    },
  );
});

describe('today', () => {
  it('retourne une chaîne au format YYYY-MM-DD', () => {
    expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('correspond à la date du jour fixée', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-25T10:00:00'));
    expect(today()).toBe('2026-04-25');
    vi.useRealTimers();
  });

  it('reste sur la date locale même tôt le matin (pas de décalage UTC via toISOString)', () => {
    // Piège classique : new Date().toISOString() convertit en UTC, donc entre
    // minuit et l'heure du décalage local (été Europe/Paris = UTC+2), la date
    // UTC est encore la veille. today() doit rester construit sur les
    // composants de date locaux (getFullYear/getMonth/getDate).
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-01T01:00:00'));
    expect(today()).toBe('2026-07-01');
    vi.useRealTimers();
  });
});

describe('isThisMonth', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-25'));
  });
  afterEach(() => vi.useRealTimers());

  it('retourne true pour des dates du mois courant', () => {
    expect(isThisMonth('2026-04-01')).toBe(true);
    expect(isThisMonth('2026-04-25')).toBe(true);
  });

  it('retourne false pour le mois précédent', () => {
    expect(isThisMonth('2026-03-31')).toBe(false);
  });

  it('retourne false pour le même mois une autre année', () => {
    expect(isThisMonth('2025-04-15')).toBe(false);
  });
});

describe('monthLabel', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-25'));
  });
  afterEach(() => vi.useRealTimers());

  it('retourne le mois courant pour offset 0', () => {
    expect(monthLabel(0)).toMatch(/avr/i);
  });

  it('retourne le mois précédent pour offset 1', () => {
    expect(monthLabel(1)).toMatch(/mars/i);
  });

  it("gère le changement d'année (offset 4 depuis avril = décembre)", () => {
    expect(monthLabel(4)).toMatch(/déc/i);
  });
});

describe('monthLabel — jours de fin de mois (pas de rollover Date)', () => {
  afterEach(() => vi.useRealTimers());

  it('depuis le 31 mars, offset 1 renvoie février (pas mars en double)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-31'));
    expect(monthLabel(1)).toMatch(/févr/i);
  });

  it('depuis le 31 mars, offset 0 renvoie bien mars', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-31'));
    expect(monthLabel(0)).toMatch(/mars/i);
  });

  it('depuis le 31 mai, offset 1 renvoie avril (pas mai en double)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-31'));
    expect(monthLabel(1)).toMatch(/avr/i);
  });

  it('depuis le 30 mars, offset 1 renvoie février (année non bissextile)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-30'));
    expect(monthLabel(1)).toMatch(/févr/i);
  });
});

describe('isSameMonth', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-25'));
  });
  afterEach(() => vi.useRealTimers());

  it('retourne true pour le mois courant (offset 0)', () => {
    expect(isSameMonth('2026-04-10', 0)).toBe(true);
  });

  it('retourne true pour le mois précédent (offset 1)', () => {
    expect(isSameMonth('2026-03-15', 1)).toBe(true);
  });

  it("retourne false si la date ne correspond pas à l'offset", () => {
    expect(isSameMonth('2026-04-10', 1)).toBe(false);
    expect(isSameMonth('2026-02-10', 1)).toBe(false);
  });
});
