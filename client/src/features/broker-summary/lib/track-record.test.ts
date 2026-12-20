import type { BrokerSummary } from '@cashctrl/types';
import { describe, expect, it } from 'vitest';

import { ACCOUNTS, BROKER_SUMMARY } from '@/tests/fixtures';

import { type BrokerSettings, DEFAULT_SETTINGS } from './settings';
import {
  buildHistory,
  careerYears,
  historyYears,
  isRetirementPlan,
  prorataStart,
  savingsCapacity,
} from './track-record';

const [oldest, older, previous, current] = historyYears();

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
    { subcategory_id: 9, subcategory: 'Participation', year: previous, total: 1400 },
    { subcategory_id: 9, subcategory: 'Participation', year: current, total: 1500 },
    { subcategory_id: 2, subcategory: 'Salaire', year: current, total: 36000 },
  ],
};
const settings = (patch: Partial<BrokerSettings>) => ({ ...DEFAULT_SETTINGS, ...patch });

describe('historyYears', () => {
  it("couvre l'année en cours et les trois précédentes", () => {
    expect(historyYears('2026-12-20')).toEqual(['2023', '2024', '2025', '2026']);
  });
});

describe('buildHistory', () => {
  it('reprend la participation retenue, sans le salaire', () => {
    expect(buildHistory(SUMMARY, settings({ incomeLines: [2, 9] }))).toEqual([
      { year: previous, variable: null, isProrated: false, savingsPlan: 1400 },
      { year: current, variable: null, isProrated: false, savingsPlan: 1500 },
    ]);
  });

  it('fait primer la saisie et ajoute le variable', () => {
    const s = settings({
      incomeLines: [9],
      variableHistory: { [older]: '6000', [current]: '7000' },
      savingsPlanHistory: { [current]: '1600' },
    });
    expect(buildHistory(SUMMARY, s)).toEqual([
      { year: older, variable: 6000, isProrated: false, savingsPlan: null },
      { year: previous, variable: null, isProrated: false, savingsPlan: 1400 },
      { year: current, variable: 7000, isProrated: false, savingsPlan: 1600 },
    ]);
  });

  it('imprime les trois dernières années renseignées', () => {
    const past = { [oldest]: '5000', [older]: '6000', [previous]: '7000' };
    const years = (variableHistory: Record<string, string>) =>
      buildHistory(BROKER_SUMMARY, settings({ variableHistory })).map((r) => r.year);
    expect(years(past)).toEqual([oldest, older, previous]);
    expect(years({ ...past, [current]: '7500' })).toEqual([older, previous, current]);
  });

  it('garde la participation absente des douze derniers mois', () => {
    const summary = { ...SUMMARY, income: BROKER_SUMMARY.income };
    expect(buildHistory(summary, DEFAULT_SETTINGS).map((r) => r.savingsPlan)).toEqual([1400, 1500]);
  });

  it('accepte un zéro saisi à la place des transactions', () => {
    const s = settings({ incomeLines: [9], savingsPlanHistory: { [current]: '0' } });
    expect(buildHistory(SUMMARY, s).at(-1)).toEqual({
      year: current,
      variable: null,
      isProrated: false,
      savingsPlan: 0,
    });
  });

  it('est vide si la participation proposée est décochée, sans saisie', () => {
    expect(buildHistory(SUMMARY, DEFAULT_SETTINGS)).toEqual([]);
  });
});

describe('prorata', () => {
  const rows = (proratedYears: string[]) =>
    buildHistory(
      BROKER_SUMMARY,
      settings({ variableHistory: { [previous]: '3250', [current]: '6000' }, proratedYears }),
    );

  it('ne marque que les années cochées dont un montant est connu', () => {
    expect(rows([older, previous]).map((r) => [r.year, r.isProrated])).toEqual([
      [previous, true],
      [current, false],
    ]);
  });

  it('vaut aussi pour la participation seule', () => {
    const history = buildHistory(
      SUMMARY,
      settings({ incomeLines: [9], proratedYears: [previous] }),
    );
    expect(history[0]).toEqual({
      year: previous,
      variable: null,
      isProrated: true,
      savingsPlan: 1400,
    });
  });

  it("donne la date d'arrivée si elle explique le prorata", () => {
    const since = (year: string) => `${year}-07-01`;
    expect(prorataStart(rows([previous]), since(previous))).toBe(since(previous));
    expect(prorataStart(rows([previous]), since(older))).toBe(since(older));
    expect(prorataStart(rows([previous]), since(oldest))).toBe('');
    expect(prorataStart(rows([]), since(previous))).toBe('');
    expect(prorataStart(rows([previous]), '')).toBe('');
  });

  it("tait une date qui n'explique pas toutes les années, ou future", () => {
    expect(prorataStart(rows([previous, current]), `${current}-01-01`)).toBe('');
    expect(prorataStart(rows([previous, current]), `${previous}-07-01`)).toBe(`${previous}-07-01`);
    expect(prorataStart(rows([current]), `${Number(current) + 1}-01-01`)).toBe('');
  });
});

describe('savingsCapacity', () => {
  it('déduit les dépenses et les échéances payées', () => {
    // (36 120 - 18 000 - 3 000) / 12
    expect(savingsCapacity(BROKER_SUMMARY, DEFAULT_SETTINGS)).toBe(1260);
  });

  it("écarte l'épargne salariale, bloquée", () => {
    expect(savingsCapacity(SUMMARY, DEFAULT_SETTINGS)).toBe(1260);
  });

  it('est inconnue sans historique', () => {
    expect(savingsCapacity({ ...BROKER_SUMMARY, months: 0 }, DEFAULT_SETTINGS)).toBeNull();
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
    const wrapped = { ...named('Retraite'), envelope_type: 'per' };
    expect(isRetirementPlan(wrapped)).toBe(true);
    expect(isRetirementPlan({ ...wrapped, name: 'PERECO Amundi' })).toBe(false);
  });
});
