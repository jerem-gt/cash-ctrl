import { describe, expect, it } from 'vitest';

import {
  ageAt,
  computeAfterPurchase,
  computeFinancing,
  computeProject,
  surfaceRange,
} from './project';
import { type BrokerSettings, DEFAULT_SETTINGS } from './settings';

const SAVINGS = { availableTotal: 30000, homePurchaseTotal: 10000 };
const project = (patch: Partial<BrokerSettings>) =>
  computeProject({ ...DEFAULT_SETTINGS, ...patch }, SAVINGS);

describe('ageAt', () => {
  it("ne compte l'année qu'à partir de l'anniversaire", () => {
    expect(ageAt('1990-06-15', '2026-06-14')).toBe(35);
    expect(ageAt('1990-06-15', '2026-06-15')).toBe(36);
  });

  it('ignore une date vide, inexistante ou future', () => {
    expect(ageAt('', '2026-06-15')).toBeNull();
    expect(ageAt('1990-02-30', '2026-06-15')).toBeNull();
    expect(ageAt('2030-01-01', '2026-06-15')).toBeNull();
  });
});

describe('computeProject', () => {
  it('additionne le coût et déduit l’apport', () => {
    const p = project({
      projectPrice: '200000',
      projectWorks: '10000',
      projectNotaryFees: '15000',
      projectDownPayment: '25000',
    });
    expect(p).toMatchObject({ totalCost: 225000, loanAmount: 200000, shortfall: null });
  });

  it("attend l'apport avant de donner un montant à emprunter, zéro compris", () => {
    expect(project({ projectPrice: '200000' }).loanAmount).toBeNull();
    expect(project({ projectPrice: '200000', projectDownPayment: '0' }).loanAmount).toBe(200000);
  });

  it("n'emprunte rien quand l'apport égale le coût au centime", () => {
    const p = project({
      projectPrice: '240000.10',
      projectNotaryFees: '18500.20',
      projectDownPayment: '258500.30',
    });
    expect(p.loanAmount).toBe(0);
  });

  it('ne suppose rien sans prix et signale un apport trop élevé', () => {
    const p = project({ projectDownPayment: '45000' });
    expect(p.totalCost).toBeNull();
    expect(p.loanAmount).toBeNull();
    expect(p.downPayment).toBe(45000);
    expect(p.shortfall).toBe(5000);
  });

  it("n'alerte pas quand l'apport égale l'épargne au centime", () => {
    const savings = { availableTotal: 4028.67 + 2329.07 + 19992.96, homePurchaseTotal: 0 };
    const p = computeProject({ ...DEFAULT_SETTINGS, projectDownPayment: '26350.70' }, savings);
    expect(p.shortfall).toBeNull();
  });

  it('compte une épargne négative comme nulle dans le dépassement', () => {
    const savings = { availableTotal: -200, homePurchaseTotal: 0 };
    const shortfall = (projectDownPayment: string) =>
      computeProject({ ...DEFAULT_SETTINGS, projectDownPayment }, savings).shortfall;
    expect(shortfall('0')).toBeNull();
    expect(shortfall('1000')).toBe(1000);
  });

  it("ne compte l'épargne débloquable que pour une résidence principale", () => {
    const shortfall = (projectType: BrokerSettings['projectType']) =>
      project({ projectType, projectDownPayment: '35000' }).shortfall;
    expect(shortfall('')).toBeNull();
    expect(shortfall('main_home')).toBeNull();
    expect(shortfall('second_home')).toBe(5000);
    expect(shortfall('rental')).toBe(5000);
  });

  it('ne garde le bas de la fourchette que sous le prix', () => {
    expect(project({ projectPrice: '300000', projectPriceMin: '250000' }).priceMin).toBe(250000);
    expect(project({ projectPrice: '300000', projectPriceMin: '300000' }).priceMin).toBeNull();
    expect(project({ projectPriceMin: '250000' }).priceMin).toBeNull();
  });

  it('signale un minimum inutilisable', () => {
    const ignored = (projectPrice: string, projectPriceMin: string) =>
      project({ projectPrice, projectPriceMin }).isPriceMinIgnored;
    expect(ignored('300000', '310000')).toBe(true);
    expect(ignored('', '250000')).toBe(true);
    expect(ignored('300000', '250000')).toBe(false);
    expect(ignored('300000', '')).toBe(false);
  });

  it("plafonne l'apport retenu au coût total, sans taire le dépassement de l'épargne", () => {
    const p = project({ projectPrice: '10000', projectDownPayment: '45000' });
    expect(p).toMatchObject({ downPayment: 10000, loanAmount: 0, shortfall: 5000 });
  });
});

describe('computeFinancing', () => {
  const PROJECT = { loanAmount: 120000, years: 20 };
  const BUDGET = { incomeTotal: 3000, monthlyCommitments: 200, affordablePayment: 850 };
  const financing = (patch: Partial<BrokerSettings>, project = PROJECT, budget = BUDGET) =>
    computeFinancing({ ...DEFAULT_SETTINGS, ...patch }, project, budget);

  it("ajoute l'assurance et les engagements gardés", () => {
    const result = financing({ projectRate: '0', projectInsuranceRate: '0.3' });
    expect(result?.payment).toBeCloseTo(530, 2);
    expect(result?.debtRatio).toBeCloseTo(730 / 3000, 5);
  });

  it('attend un taux, une durée et un montant', () => {
    expect(financing({})).toBeNull();
    expect(
      computeFinancing(
        { ...DEFAULT_SETTINGS, projectRate: '3' },
        { ...PROJECT, years: null },
        BUDGET,
      ),
    ).toBeNull();
    expect(financing({ projectRate: '3' }, { ...PROJECT, loanAmount: 0 })).toBeNull();
  });

  it("garde la mensualité sans taux d'endettement quand aucun revenu n'est retenu", () => {
    const budget = { incomeTotal: 0, monthlyCommitments: 0, affordablePayment: null };
    const result = computeFinancing({ ...DEFAULT_SETTINGS, projectRate: '0' }, PROJECT, budget);
    expect(result).toMatchObject({ payment: 500, debtRatio: null });
  });
});

describe('computeAfterPurchase', () => {
  const PLAN = { loanAmount: 100000, downPayment: 5000, years: 20 };
  const BEFORE = {
    incomeTotal: 3000,
    monthlyCommitments: 200,
    affordablePayment: 850,
    debtRatio: 200 / 3000,
    savingsTotal: 8073.55,
  };
  const after = (patch: Partial<BrokerSettings>, plan = PLAN, budget = BEFORE) =>
    computeAfterPurchase({ ...DEFAULT_SETTINGS, ...patch }, plan, budget);

  it("ajoute la mensualité et retire l'apport de l'épargne totale", () => {
    const result = after({ projectRate: '0' });
    expect(result?.payment).toBeCloseTo(416.67, 2);
    expect(result?.commitments).toBeCloseTo(616.67, 2);
    expect(result?.remainingIncome).toBeCloseTo(2383.33, 2);
    expect(result?.debtRatio).toBeCloseTo(616.67 / 3000, 4);
    expect(result?.savings).toBeCloseTo(3073.55, 2);
  });

  it("ne retire de l'épargne que l'apport plafonné au coût", () => {
    const plan = project({ projectPrice: '5000', projectDownPayment: '8000' });
    expect(computeAfterPurchase(DEFAULT_SETTINGS, plan, BEFORE)?.savings).toBeCloseTo(3073.55, 2);
  });

  it('arrondit au centime tous les montants', () => {
    const budget = { ...BEFORE, incomeTotal: 3000.1, monthlyCommitments: 200.2 };
    expect(after({ projectRate: '0' }, PLAN, budget)).toMatchObject({
      payment: 416.67,
      commitments: 616.87,
      remainingIncome: 2383.23,
    });
    // Comparaison textuelle : 3000,1 − 200,2 vaut 2799,9000000000005 sans arrondi.
    const cash = after({}, { ...PLAN, loanAmount: 0 }, budget);
    expect(String(cash?.remainingIncome)).toBe('2799.9');
  });

  it('garde la seule épargne sans taux', () => {
    expect(after({})).toEqual({
      payment: null,
      commitments: null,
      debtRatio: null,
      remainingIncome: null,
      savings: 3073.55,
    });
  });

  it("n'ajoute aucune mensualité quand rien n'est emprunté", () => {
    expect(after({}, { ...PLAN, loanAmount: 0 })).toMatchObject({
      payment: 0,
      commitments: 200,
      remainingIncome: 2800,
    });
  });

  it("attend le montant à emprunter et l'apport", () => {
    expect(
      computeAfterPurchase(DEFAULT_SETTINGS, { ...PLAN, loanAmount: null }, BEFORE),
    ).toBeNull();
    expect(
      computeAfterPurchase(DEFAULT_SETTINGS, { ...PLAN, downPayment: null }, BEFORE),
    ).toBeNull();
  });
});

describe('surfaceRange', () => {
  const range = (projectSurfaceMin: string, projectSurface: string) =>
    surfaceRange({ ...DEFAULT_SETTINGS, projectSurfaceMin, projectSurface });

  it("remet la fourchette dans l'ordre et tolère une seule valeur", () => {
    expect(range('50', '70')).toEqual([50, 70]);
    expect(range('70', '50')).toEqual([50, 70]);
    expect(range('50', '')).toEqual([50]);
    expect(range('60', '60')).toEqual([60]);
    expect(range('', '')).toEqual([]);
  });
});
