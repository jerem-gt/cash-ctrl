import { afterEach, describe, expect, it } from 'vitest';

import {
  addOffer,
  computeBorrowable,
  computeOffer,
  defaultSimulation,
  loadSimulation,
  lowestIndex,
  type Offer,
  saveSimulation,
} from './simulation';

const KEY = 'cashctrl.loanSimulator.1';

const offer = (patch: Partial<Offer> = {}): Offer => ({
  id: 1,
  name: '',
  rate: '3.5',
  years: '20',
  insuranceRate: '0.3',
  bankFees: '1000',
  guaranteeFees: '2000',
  ...patch,
});

const FINANCES = { income: 5000, commitments: 250, affordablePayment: 1500 };

afterEach(() => localStorage.clear());

describe('computeOffer', () => {
  it('détaille la mensualité, le coût total et la situation après achat', () => {
    const r = computeOffer(offer(), 200000, null, FINANCES);
    expect(r?.payment).toBeCloseTo(1209.92, 2);
    expect(r?.monthlyInsurance).toBeCloseTo(50, 2);
    expect(r?.interest).toBeCloseTo(78380.8, 1);
    expect(r?.insurance).toBeCloseTo(12000, 2);
    expect(r?.fees).toBe(3000);
    expect(r?.totalCost).toBeCloseTo(93380.8, 1);
    expect(r?.debtRatio).toBeCloseTo(1459.92 / 5000, 4);
    expect(r?.remainingIncome).toBeCloseTo(3540.08, 2);
    expect(r?.apr).toBeGreaterThan(0.04);
  });

  it("prend la durée du projet quand celle de l'offre est vide", () => {
    const own = computeOffer(offer(), 200000, 25, null);
    const inherited = computeOffer(offer({ years: '' }), 200000, 20, null);
    expect(own).not.toBeNull();
    expect(inherited).toEqual(own);
  });

  it('accepte un taux nul, sans intérêts', () => {
    const free = offer({ rate: '0', insuranceRate: '', bankFees: '', guaranteeFees: '' });
    const r = computeOffer(free, 10000, null, null);
    expect(r?.totalCost).toBe(0);
    expect(r?.debtRatio).toBeNull();
    expect(r?.remainingIncome).toBeNull();
  });

  it('attend le montant, le taux et la durée', () => {
    expect(computeOffer(offer(), null, 20, null)).toBeNull();
    expect(computeOffer(offer(), 0, 20, null)).toBeNull();
    expect(computeOffer(offer({ rate: '' }), 1000, 20, null)).toBeNull();
    expect(computeOffer(offer({ years: '' }), 1000, null, null)).toBeNull();
    expect(computeOffer(offer({ years: '0' }), 1000, 20, null)).toBeNull();
  });
});

describe('computeBorrowable', () => {
  it('retrouve le montant dont la mensualité atteint le plafond', () => {
    const borrowable = computeBorrowable(offer(), null, FINANCES);
    expect(borrowable).not.toBeNull();
    expect(computeOffer(offer(), borrowable, null, null)?.payment).toBeCloseTo(1500, 1);
  });

  it("ne déclenche jamais l'alerte une fois reporté dans le montant", () => {
    for (let payment = 500; payment < 600; payment += 0.37) {
      const finances = { income: payment / 0.35, commitments: 0, affordablePayment: payment };
      const borrowable = computeBorrowable(offer(), null, finances);
      expect(computeOffer(offer(), borrowable, null, finances)?.isOverMax).toBe(false);
      expect(computeOffer(offer(), (borrowable ?? 0) + 10, null, finances)?.isOverMax).toBe(true);
    }
  });

  it('alerte dès que les charges atteignent déjà le plafond', () => {
    const finances = { income: 2000, commitments: 900, affordablePayment: 0 };
    expect(computeOffer(offer(), 10000, null, finances)?.isOverMax).toBe(true);
  });

  it('vaut zéro sans marge et reste inconnu sans revenus', () => {
    expect(computeBorrowable(offer(), null, { ...FINANCES, affordablePayment: 0 })).toBe(0);
    expect(computeBorrowable(offer(), null, null)).toBeNull();
  });
});

describe('lowestIndex', () => {
  it("désigne la plus basse, sauf égalité ou absence d'élément de comparaison", () => {
    expect(lowestIndex([3, 1, 2])).toBe(1);
    expect(lowestIndex([null, 4, 5])).toBe(1);
    expect(lowestIndex([1, 1])).toBeNull();
    expect(lowestIndex([1, null])).toBeNull();
  });
});

describe('addOffer', () => {
  it('reprend la dernière offre sans son nom, trois au plus', () => {
    const two = addOffer([offer({ id: 4, name: 'Banque A' })]);
    expect(two[1]).toEqual(offer({ id: 5 }));
    const three = addOffer(two);
    expect(three).toHaveLength(3);
    expect(addOffer(three)).toBe(three);
  });

  it('crée une première offre vide', () => {
    expect(addOffer([])).toEqual(defaultSimulation().offers);
  });
});

describe('stockage', () => {
  it('relit ce qui a été enregistré, propre à chaque utilisateur', () => {
    const simulation = { amount: '200000', offers: [offer({ name: 'Banque A' })] };
    expect(saveSimulation(1, simulation)).toBe(true);
    expect(loadSimulation(1)).toEqual(simulation);
    expect(loadSimulation(2)).toEqual(defaultSimulation());
  });

  it('écarte les valeurs invalides', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ amount: 'abc', offers: [null, { rate: '-1', years: '200', name: 3 }] }),
    );
    expect(loadSimulation(1)).toEqual(defaultSimulation());
  });

  it.each(['{', '[]', '{"offers":[]}'])('retombe sur une simulation vide pour %s', (raw) => {
    localStorage.setItem(KEY, raw);
    expect(loadSimulation(1)).toEqual(defaultSimulation());
  });
});
