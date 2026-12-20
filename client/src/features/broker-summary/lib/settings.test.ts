import { describe, expect, it } from 'vitest';

import { safeStorage } from '@/lib/safeStorage';

import {
  clearSettings,
  DEFAULT_SETTINGS,
  isSameSettings,
  loadSettings,
  sanitizeSettings,
  saveSettings,
  storageKey,
} from './settings';

describe('storageKey', () => {
  it("inclut l'id de l'utilisateur", () => {
    expect(storageKey(7)).toBe('cashctrl.brokerSummary.7');
  });
});

describe('loadSettings', () => {
  it('renvoie les valeurs par défaut sans donnée', () => {
    expect(loadSettings(1)).toEqual(DEFAULT_SETTINGS);
  });

  it('relit ce qui a été enregistré, montants compris', () => {
    const saved = {
      ...DEFAULT_SETTINGS,
      name: 'Alex Martin',
      excludedAccounts: [2],
      incomeLines: [2, 7],
      replacedLines: { '2': false },
      savingsPlanLines: { '7': true },
      payslipNet: '2500.50',
      payslipVariableGross: '6000',
      variableHistory: { '2025': '5800' },
      savingsPlanHistory: { '2025': '1500' },
      proratedYears: ['2025'],
      accountRates: { '4': '2.5' },
      careerSince: '2008',
      mainBank: 'BNP',
      projectLocation: 'Lyon',
      projectSurface: '65',
      projectPriceMin: '180000',
      projectDownPaymentSource: 'PEL',
      projectTimeline: 'début 2027',
      showSavingsCapacity: true,
      taxRfr: '31000',
      loanInsurance: { '20': '18.4' },
      notes: 'Achat résidence principale',
    };
    saveSettings(1, saved);
    expect(loadSettings(1)).toEqual(saved);
  });

  it('sépare les réglages par utilisateur', () => {
    saveSettings(1, { ...DEFAULT_SETTINGS, name: 'Un' });
    saveSettings(2, { ...DEFAULT_SETTINGS, name: 'Deux' });
    expect(loadSettings(1).name).toBe('Un');
    expect(loadSettings(2).name).toBe('Deux');
    expect(loadSettings(3).name).toBe('');
  });

  it('retombe sur les défauts avec un JSON corrompu', () => {
    safeStorage.setItem(storageKey(1), '{pas du json');
    expect(loadSettings(1)).toEqual(DEFAULT_SETTINGS);
  });

  it('retombe sur les défauts avec un JSON qui n’est pas un objet', () => {
    safeStorage.setItem(storageKey(1), '[1,2]');
    expect(loadSettings(1)).toEqual(DEFAULT_SETTINGS);
    safeStorage.setItem(storageKey(1), 'null');
    expect(loadSettings(1)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('sanitizeSettings', () => {
  it('remplace champ par champ les valeurs invalides', () => {
    const result = sanitizeSettings({
      name: 42,
      excludedAccounts: [1, 'x', -3, 1.5, 1],
      savingsKinds: { '1': 'locked', '2': 'autre', '3': 5, '4': 'home_purchase' },
      incomeLines: 'oups',
      payslipNet: '12abc',
      payslipMonths: 13,
      taxYear: '2025',
      loanInsurance: { '20': '15', '21': 'nope' },
      notes: { a: 1 },
    });
    expect(result.name).toBe('');
    expect(result.excludedAccounts).toEqual([1]);
    expect(result.savingsKinds).toEqual({ '1': 'locked', '4': 'home_purchase' });
    expect(result.incomeLines).toEqual([]);
    expect(result.payslipNet).toBe('');
    expect(result.payslipMonths).toBe('12');
    expect(result.taxYear).toBe('2025');
    expect(result.loanInsurance).toEqual({ '20': '15' });
    expect(result.notes).toBe('');
    const prorated = (variableHistory: Record<string, string>) =>
      sanitizeSettings({ variableHistory, proratedYears: ['2024', '2024', '24', 5] }).proratedYears;
    expect(prorated({ '2024': '3250' })).toEqual(['2024']);
    expect(prorated({ '2024': '' })).toEqual([]);
  });
});

describe('choix par revenu', () => {
  it("reprend l'ancienne liste des lignes marquées salaire et ignore les valeurs invalides", () => {
    expect(sanitizeSettings({ salaryLines: [2] }).replacedLines).toEqual({ '2': true });
    const mixed = { replacedLines: { '2': false, '3': 'oui' }, savingsPlanLines: ['x'] };
    expect(sanitizeSettings(mixed).replacedLines).toEqual({ '2': false });
    expect(sanitizeSettings(mixed).savingsPlanLines).toEqual({});
  });
});

describe('situation et projet', () => {
  it('garde les valeurs valides', () => {
    const valid = {
      phone: '0600000000',
      email: 'alex@example.org',
      birthDate: '1990-01-15',
      familyStatus: 'married',
      children: '2',
      contract: 'permanent',
      jobSince: '2021-03-01',
      firstTimeBuyer: true,
      projectType: 'main_home',
      projectPrice: '200000',
      projectYears: '25',
    };
    expect(sanitizeSettings(valid)).toMatchObject(valid);
  });

  it('écarte les valeurs inconnues ou mal formées', () => {
    const result = sanitizeSettings({
      birthDate: '15/01/1990',
      familyStatus: 'autre',
      children: '-1',
      contract: 3,
      firstTimeBuyer: 'oui',
      projectType: 'château',
      projectPrice: '200k',
      projectYears: '250',
    });
    expect(result).toEqual(DEFAULT_SETTINGS);
  });
});

describe('année des revenus', () => {
  it("n'accepte que des chiffres, quatre au plus", () => {
    expect(sanitizeSettings({ taxYear: '2025' }).taxYear).toBe('2025');
    expect(sanitizeSettings({ taxYear: '20.5' }).taxYear).toBe('');
    expect(sanitizeSettings({ taxYear: '20255' }).taxYear).toBe('');
  });
});

describe('clearSettings', () => {
  it("supprime uniquement les réglages de l'utilisateur", () => {
    saveSettings(1, { ...DEFAULT_SETTINGS, name: 'Un' });
    saveSettings(2, { ...DEFAULT_SETTINGS, name: 'Deux' });
    clearSettings(1);
    expect(safeStorage.getItem(storageKey(1))).toBeNull();
    expect(loadSettings(2).name).toBe('Deux');
  });
});

describe('isSameSettings', () => {
  const base = { ...DEFAULT_SETTINGS, incomeLines: [2, 7], excludedAccounts: [1, 3] };

  it("ignore l'ordre des lignes et une assurance vidée", () => {
    const same = {
      ...base,
      incomeLines: [7, 2],
      excludedAccounts: [3, 1],
      loanInsurance: { '20': '' },
      variableHistory: { '2025': '' },
      accountRates: { '4': '' },
    };
    expect(isSameSettings(base, same)).toBe(true);
  });

  it('voit toute différence réelle', () => {
    expect(isSameSettings(base, { ...base, incomeLines: [2] })).toBe(false);
    expect(isSameSettings(base, { ...base, notes: 'x' })).toBe(false);
    expect(isSameSettings(base, { ...base, loanInsurance: { '20': '12' } })).toBe(false);
  });
});

describe('expenseChosen', () => {
  it('des charges enregistrées avant ce champ comptent comme un choix', () => {
    expect(sanitizeSettings({ expenseLines: [3] }).expenseChosen).toBe(true);
    expect(sanitizeSettings({ expenseLines: [] }).expenseChosen).toBe(false);
    expect(sanitizeSettings({ expenseLines: [], expenseChosen: true }).expenseChosen).toBe(true);
  });
});
