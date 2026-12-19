import { describe, expect, it } from 'vitest';

import { ACCOUNTS, BROKER_SUMMARY } from '@/tests/fixtures';

import { computeBrokerSummary, lineKey } from './calc';
import { requiredDocuments } from './documents';
import { type BrokerSettings, DEFAULT_SETTINGS } from './settings';

const EMPTY = { ...BROKER_SUMMARY, loans: [] };

function documents(
  summary = BROKER_SUMMARY,
  settings: Partial<BrokerSettings> = {},
  accounts = ACCOUNTS,
) {
  const d = requiredDocuments(
    computeBrokerSummary(summary, { ...DEFAULT_SETTINGS, ...settings }, accounts),
  );
  return [...d.firstMeeting, ...d.fullFile];
}

describe('requiredDocuments', () => {
  it('ne demande aucune pièce de crédit sans crédit en cours', () => {
    expect(documents()).toEqual(expect.arrayContaining(['loan_schedules', 'loan_offers']));
    expect(documents(EMPTY)).not.toContain('loan_schedules');
    expect(documents(EMPTY)).not.toContain('loan_offers');
  });

  it("ne demande les relevés d'épargne que si un compte d'épargne est inclus", () => {
    const base = ACCOUNTS[0];
    const current = [{ ...base, closed_at: null, envelope_type: null }];
    const savings = [{ ...base, closed_at: null, envelope_type: 'savings' as const }];
    expect(documents(EMPTY, {}, current)).not.toContain('savings');
    expect(documents(EMPTY, {}, savings)).toContain('savings');
    expect(documents(EMPTY, { excludedAccounts: [base.id] }, savings)).not.toContain('savings');
  });

  it('distingue salaire et autres revenus', () => {
    const [salaryKey, interestKey] = BROKER_SUMMARY.income.map(lineKey);
    const salary = documents(EMPTY, { incomeLines: [salaryKey] });
    expect(salary).toEqual(expect.arrayContaining(['payslips', 'employment']));
    expect(salary).not.toContain('other_income');

    const other = documents(EMPTY, { incomeLines: [interestKey] });
    expect(other).toContain('other_income');
    expect(other).not.toContain('payslips');
    expect(other).not.toContain('employment');
  });

  it('garde les pièces de salarié tant que les revenus ne sont pas renseignés', () => {
    expect(documents(EMPTY)).toEqual(expect.arrayContaining(['payslips', 'employment']));
    expect(documents(EMPTY, { payslipNet: '2000' })).toContain('payslips');
  });

  it("demande les quittances si une charge s'arrête avec le projet, sinon la ligne générale", () => {
    const key = lineKey(BROKER_SUMMARY.expense[0]);
    const ending = documents(EMPTY, { expenseLines: [key], endingLines: [key] });
    expect(ending).toContain('rent');
    expect(ending).not.toContain('housing');
    expect(documents(EMPTY)).toContain('housing');
  });
});
