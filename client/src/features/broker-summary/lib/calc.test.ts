import type { Account, BrokerSummary } from '@cashctrl/types';
import { describe, expect, it } from 'vitest';

import { ACCOUNTS, BROKER_SUMMARY, INVESTMENT_ACCOUNT } from '@/tests/fixtures';

import {
  computeBrokerSummary,
  groupPlainAccounts,
  monthlyAverage,
  parseAmount,
  savingsKindOf,
  type SavingsRow,
  selectableAccounts,
  withDefaultExpenses,
} from './calc';
import { type BrokerSettings, DEFAULT_SETTINGS } from './settings';

const SALARY_KEY = 2;
const INTEREST_KEY = 7;
const RENT_KEY = 5;
const FOOD_KEY = 3;

function settings(patch: Partial<BrokerSettings> = {}): BrokerSettings {
  return { ...DEFAULT_SETTINGS, ...patch };
}

function compute(
  patch: Partial<BrokerSettings> = {},
  summary = BROKER_SUMMARY,
  accounts = ACCOUNTS,
) {
  return computeBrokerSummary(summary, settings(patch), accounts);
}

describe('monthlyAverage / parseAmount', () => {
  it('divise par le nombre de mois, 0 sans mois', () => {
    expect(monthlyAverage(1200, 12)).toBe(100);
    expect(monthlyAverage(1200, 0)).toBe(0);
  });

  it('ne retient que les montants strictement positifs', () => {
    expect(parseAmount('12.5')).toBe(12.5);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('.')).toBeNull();
  });
});

describe('revenus', () => {
  it("n'a aucun revenu par défaut", () => {
    const c = compute();
    expect(c.incomeRows).toEqual([]);
    expect(c.incomeTotal).toBe(0);
    expect(c.debtRatio).toBeNull();
  });

  it('retient les moyennes mensuelles des sous-catégories cochées', () => {
    const c = compute({ incomeLines: [SALARY_KEY, INTEREST_KEY], salaryLines: [SALARY_KEY] });
    expect(c.incomeRows.map((r) => r.monthly)).toEqual([3000, 10]);
    expect(c.incomeRows[0].source).toEqual({ type: 'cashed', months: 12 });
    expect(c.incomeTotal).toBe(3010);
  });

  it('le bulletin de paie remplace les sous-catégories salaire', () => {
    const c = compute({
      incomeLines: [SALARY_KEY, INTEREST_KEY],
      salaryLines: [SALARY_KEY],
      payslipNet: '2500',
      payslipMonths: '13',
    });
    expect(c.incomeRows).toHaveLength(2);
    expect(c.incomeRows[0]).toMatchObject({ line: null, source: { type: 'payslip' } });
    expect(c.incomeRows[0].monthly).toBeCloseTo((2500 * 13) / 12, 5);
    expect(c.incomeRows[1].line?.subcategory_id).toBe(INTEREST_KEY);
    expect(c.incomeTotal).toBeCloseTo((2500 * 13) / 12 + 10, 5);
  });

  it("utilise 12 mois par défaut quand le nombre de mois n'est pas exploitable", () => {
    const c = compute({ payslipNet: '2400', payslipMonths: '' });
    expect(c.incomeTotal).toBe(2400);
  });

  it("l'avis d'imposition remplace le salaire encaissé, le bulletin passe avant", () => {
    const tax = compute({
      incomeLines: [SALARY_KEY],
      salaryLines: [SALARY_KEY],
      taxYear: '2025',
      taxSalaries: '30000',
    });
    expect(tax.incomeRows).toHaveLength(1);
    expect(tax.incomeRows[0]).toMatchObject({
      source: { type: 'tax', year: '2025' },
      monthly: 2500,
    });

    const both = compute({ taxSalaries: '30000', payslipNet: '2000' });
    expect(both.incomeRows).toHaveLength(1);
    expect(both.incomeRows[0].source.type).toBe('payslip');
  });

  it('le revenu fiscal de référence n’entre dans aucun calcul', () => {
    const base = compute({ payslipNet: '2000' });
    const withRfr = compute({ payslipNet: '2000', taxRfr: '99999' });
    expect(withRfr.incomeTotal).toBe(base.incomeTotal);
    expect(withRfr.debtRatio).toBe(base.debtRatio);
  });

  it('signale un risque de double compte sans sous-catégorie salaire', () => {
    expect(compute({ payslipNet: '2000', incomeLines: [INTEREST_KEY] }).doubleCountRisk).toBe(true);
    expect(
      compute({
        payslipNet: '2000',
        incomeLines: [INTEREST_KEY, SALARY_KEY],
        salaryLines: [SALARY_KEY],
      }).doubleCountRisk,
    ).toBe(false);
    expect(compute({ payslipNet: '2000' }).doubleCountRisk).toBe(false);
    expect(compute({ incomeLines: [INTEREST_KEY] }).doubleCountRisk).toBe(false);
  });
});

describe('taux d’endettement', () => {
  it('somme mensualités, assurances et charges non arrêtées', () => {
    const c = compute({
      incomeLines: [SALARY_KEY],
      salaryLines: [SALARY_KEY],
      expenseLines: [RENT_KEY, FOOD_KEY],
      endingLines: [RENT_KEY],
      loanInsurance: { '20': '20' },
    });
    // 250 (prêt) + 20 (assurance) + 500 (courses) ; le loyer s'arrête avec le projet
    expect(c.monthlyCommitments).toBe(770);
    expect(c.debtRatio).toBeCloseTo(770 / 3000, 8);
    expect(c.expenseRows.find((r) => r.line.subcategory_id === RENT_KEY)?.endsWithProject).toBe(
      true,
    );
  });

  it('compte une charge non marquée comme arrêtée', () => {
    const c = compute({ incomeLines: [SALARY_KEY], expenseLines: [RENT_KEY] });
    expect(c.monthlyCommitments).toBe(1250);
  });

  it('renvoie null (jamais NaN/Infinity) quand les revenus sont nuls', () => {
    const c = compute({ expenseLines: [RENT_KEY] });
    expect(c.debtRatio).toBeNull();
  });

  it('ignore une assurance non numérique', () => {
    const c = compute({ loanInsurance: { '20': 'abc' } });
    expect(c.loanRows[0].insurance).toBe(0);
  });
});

describe('épargne et patrimoine', () => {
  const loanAccount: Account = {
    ...ACCOUNTS[0],
    id: 20,
    name: 'Prêt auto',
    envelope_type: 'loan',
    balance: -5000,
  };
  const closed: Account = { ...ACCOUNTS[1], id: 30, closed_at: '2025-01-01' };
  const per: Account = {
    ...ACCOUNTS[0],
    id: 40,
    name: 'PER',
    envelope_type: 'per',
    availability: 'locked',
    balance_insurance: 2000,
  };
  const all = [...ACCOUNTS, INVESTMENT_ACCOUNT, per, loanAccount, closed];

  it('exclut comptes-prêt et clôturés des comptes sélectionnables', () => {
    expect(selectableAccounts(all).map((a) => a.id)).toEqual([1, 2, 10, 3, 40]);
  });

  it('reprend la disponibilité du type de compte, sans en supposer une', () => {
    const unset = { ...per, availability: null };
    expect(savingsKindOf(per, settings())).toBe('locked');
    expect(savingsKindOf(INVESTMENT_ACCOUNT, settings())).toBe('available');
    expect(savingsKindOf(unset, settings())).toBeNull();
    expect(savingsKindOf(unset, settings({ savingsKinds: { '40': 'locked' } }))).toBe('locked');
  });

  it('signale les comptes inclus sans disponibilité, pas ceux écartés', () => {
    const unset = { ...per, availability: null };
    expect(compute({}, BROKER_SUMMARY, [unset]).withoutAvailability).toEqual([unset]);
    expect(
      compute({ excludedAccounts: [40] }, BROKER_SUMMARY, [unset]).withoutAvailability,
    ).toEqual([]);
  });

  it("compte à part l'épargne débloquable pour l'achat", () => {
    const pee = { ...INVESTMENT_ACCOUNT, availability: 'home_purchase' as const };
    const c = compute({}, BROKER_SUMMARY, [per, pee]);
    expect(c.homePurchase.map((r) => r.account.id)).toEqual([3]);
    expect([c.availableTotal, c.homePurchaseTotal, c.lockedTotal]).toEqual([0, 3000, 2000]);
    expect(c.savingsTotal).toBe(5000);
  });

  it('totalise disponible, bloqué, total et patrimoine net', () => {
    const c = compute({}, BROKER_SUMMARY, all);
    // disponible : 1500 + 500 + 6073,55 + 3000 (bourse) ; bloqué : 2000 (PER)
    expect(c.availableTotal).toBeCloseTo(11073.55, 2);
    expect(c.lockedTotal).toBe(2000);
    expect(c.savingsTotal).toBeCloseTo(13073.55, 2);
    expect(c.remainingPrincipalTotal).toBe(5000);
    expect(c.netWorth).toBeCloseTo(8073.55, 2);
  });

  it('respecte exclusions et surcharges du choix disponible/bloqué', () => {
    const c = compute(
      { excludedAccounts: [10, 3, 40], savingsKinds: { '2': 'locked' } },
      BROKER_SUMMARY,
      all,
    );
    expect(c.savings.map((r) => r.account.id)).toEqual([1, 2]);
    expect(c.availableTotal).toBe(1500);
    expect(c.lockedTotal).toBe(500);
  });
});

describe('prêts sans échéancier', () => {
  const loanAccount = (patch: Partial<Account>): Account => ({
    ...ACCOUNTS[0],
    id: 99,
    envelope_type: 'loan',
    capital_restant_du: null,
    ...patch,
  });
  const missing = (patch: Partial<Account>) =>
    compute({}, BROKER_SUMMARY, [loanAccount(patch)]).loansWithoutSchedule.map((a) => a.id);

  it('signale un compte-prêt sans prêt rattaché ou encore dû sans échéance', () => {
    expect(missing({})).toEqual([99]);
    expect(missing({ capital_restant_du: 1200 })).toEqual([99]);
  });

  it('ignore un prêt connu, remboursé ou clôturé', () => {
    expect(missing({ id: BROKER_SUMMARY.loans[0].account_id })).toEqual([]);
    expect(missing({ capital_restant_du: 0 })).toEqual([]);
    expect(missing({ closed_at: '2025-01-01' })).toEqual([]);
  });
});

describe('historique vide', () => {
  it('ne produit aucune moyenne quand months vaut 0', () => {
    const empty: BrokerSummary = {
      ...BROKER_SUMMARY,
      months: 0,
      income: [],
      expense: [],
      loans: [],
    };
    const c = compute({ incomeLines: [SALARY_KEY] }, empty);
    expect(c.incomeTotal).toBe(0);
    expect(c.debtRatio).toBeNull();
  });
});

describe('groupPlainAccounts', () => {
  const row = (id: number, type: string, amount: number, envelope: string | null = null) =>
    ({
      account: { ...ACCOUNTS[0], id, type, envelope_type: envelope },
      amount,
      kind: 'available',
    }) as SavingsRow;

  it('additionne les comptes sans enveloppe de même type', () => {
    const livret = row(3, 'Livret', 500);
    const savings = [row(4, 'Épargne', 10, 'savings'), row(5, 'Épargne', 20, 'savings')];
    expect(
      groupPlainAccounts([row(1, 'Courant', 100), livret, row(2, 'Courant', -30), ...savings]),
    ).toEqual({
      groups: [{ type: 'Courant', count: 2, amount: 70 }],
      detailed: [livret, ...savings],
    });
  });

  it('laisse un compte seul de son type sous son nom', () => {
    const rows = [row(1, 'Courant', 100), row(3, 'Livret', 500)];
    expect(groupPlainAccounts(rows)).toEqual({ groups: [], detailed: rows });
  });
});

describe('variable annuel', () => {
  it("s'ajoute au bulletin, pas à l'avis d'imposition qui le comprend déjà", () => {
    const payslip = compute({ payslipNet: '2500', payslipVariableGross: '7500' });
    expect(payslip.incomeRows.map((r) => r.monthly)).toEqual([2500, 500]);
    expect(payslip.incomeTotal).toBe(3000);
    expect(compute({ taxSalaries: '30000', payslipVariableGross: '7500' }).incomeTotal).toBe(2500);
  });
});

describe('withDefaultExpenses', () => {
  it("retient le loyer tant que rien n'a été choisi, en français comme en anglais", () => {
    const expected = { expenseLines: [RENT_KEY], endingLines: [RENT_KEY] };
    expect(withDefaultExpenses(settings(), BROKER_SUMMARY)).toMatchObject(expected);
    const [rent] = BROKER_SUMMARY.expense;
    const english = { ...BROKER_SUMMARY, expense: [{ ...rent, subcategory: 'Rent' }] };
    expect(withDefaultExpenses(settings(), english)).toMatchObject(expected);
  });

  it('laisse un choix existant intact, même vide', () => {
    const chosen = settings({ expenseChosen: true });
    expect(withDefaultExpenses(chosen, BROKER_SUMMARY)).toBe(chosen);
  });
});
