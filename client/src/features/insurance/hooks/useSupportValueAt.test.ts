import type { InsuranceOperation } from '@cashctrl/types';
import { describe, expect, it } from 'vitest';

import { INSURANCE_OPERATIONS, INSURANCE_POSITIONS } from '@/tests/fixtures';

import { supportValueAt } from './useSupportValueAt';

const support = { ...INSURANCE_POSITIONS[0], value: 1000 };
const op = (fields: Partial<InsuranceOperation>): InsuranceOperation => ({
  ...INSURANCE_OPERATIONS[0],
  support_id: support.id,
  date: '2027-01-15',
  ...fields,
});

describe('supportValueAt', () => {
  it.each([
    ['un versement et ses frais', op({ type: 'versement', amount: 100, fees: 2 }), 902],
    [
      'un rachat, ses frais et prélèvements',
      op({ type: 'rachat', amount: 100, fees: 1, social_fees: 5.1 }),
      1106.1,
    ],
    ['un arbitrage sortant', op({ type: 'arbitrage_out', amount: 50 }), 1050],
    ['des intérêts', op({ type: 'interets', amount: 0.1 }), 999.9],
  ])('retire %s postérieurs à la date', (_cas, operation, expected) => {
    expect(supportValueAt(support, [operation], '2026-12-31')).toBe(expected);
  });

  it('garde les opérations du jour même, antérieures ou d’un autre support', () => {
    const operations = [
      op({ amount: 100 }),
      op({ amount: 100, date: '2026-06-01' }),
      op({ amount: 100, date: '2027-03-01', support_id: support.id + 1 }),
    ];
    expect(supportValueAt(support, operations, '2027-01-15')).toBe(1000);
  });
});
