import type { BrokerSummary } from '@cashctrl/types';
import { describe, expect, it } from 'vitest';

import { ACCOUNTS, BROKER_SUMMARY } from '@/tests/fixtures';

import { type BrokerSettings, DEFAULT_SETTINGS } from './settings';
import {
  buildHistory,
  careerYears,
  historyYears,
  isRetirementPlan,
  savingsCapacity,
} from './track-record';

const [oldest, previous, current] = historyYears();

const PLAN_LINE = {
  subcategory_id: 9,
  subcategory: 'Participation',
  category_id: 5,
  category: 'Revenus du travail',
  total: 1500,
};
const SUMMARY: BrokerSummary = {
  ...BROKER_SUMMARY,
  income: [...BROKER_SUMMARY.income, PLAN_LINE],
  income_history: [
    { subcategory_id: 9, year: previous, total: 1400 },
    { subcategory_id: 9, year: current, total: 1500 },
    { subcategory_id: 2, year: current, total: 36000 },
  ],
};
const settings = (patch: Partial<BrokerSettings>) => ({ ...DEFAULT_SETTINGS, ...patch });

describe('historyYears', () => {
  it("couvre l'année en cours et les deux précédentes", () => {
    expect(historyYears('2026-12-20')).toEqual(['2024', '2025', '2026']);
  });
});

describe('buildHistory', () => {
  it('reprend la participation retenue, sans le salaire', () => {
    expect(buildHistory(SUMMARY, settings({ incomeLines: [2, 9] }))).toEqual([
      { year: previous, variable: null, savingsPlan: 1400 },
      { year: current, variable: null, savingsPlan: 1500 },
    ]);
  });

  it('fait primer la saisie et ajoute le variable', () => {
    const s = settings({
      incomeLines: [9],
      variableHistory: { [oldest]: '6000', [current]: '7000' },
      savingsPlanHistory: { [current]: '1600' },
    });
    expect(buildHistory(SUMMARY, s)).toEqual([
      { year: oldest, variable: 6000, savingsPlan: null },
      { year: previous, variable: null, savingsPlan: 1400 },
      { year: current, variable: 7000, savingsPlan: 1600 },
    ]);
  });

  it('est vide sans revenu retenu ni saisie', () => {
    expect(buildHistory(SUMMARY, DEFAULT_SETTINGS)).toEqual([]);
  });
});

describe('savingsCapacity', () => {
  it('déduit les dépenses et les mensualités de crédit', () => {
    // (36 120 - 18 000) / 12 - 250
    expect(savingsCapacity(BROKER_SUMMARY)).toBe(1260);
  });

  it('est inconnue sans historique', () => {
    expect(savingsCapacity({ ...BROKER_SUMMARY, months: 0 })).toBeNull();
  });
});

describe('careerYears', () => {
  it("compte les années, et écarte une année incomplète, future ou l'année en cours", () => {
    expect(careerYears('2008', '2026-12-20')).toBe(18);
    for (const bad of ['', '200', '2027', '2026', '1800']) {
      expect(careerYears(bad, '2026-12-20')).toBeNull();
    }
  });
});

describe('types de compte', () => {
  const named = (name: string, type = 'Épargne') => ({ ...ACCOUNTS[0], name, type });

  it('distingue un PER du PERCOL', () => {
    expect(isRetirementPlan(named('PER Linxea'))).toBe(true);
    expect(isRetirementPlan(named('PERCOL'))).toBe(false);
    expect(isRetirementPlan(named('Compte per', 'Courant'))).toBe(false);
  });
});
