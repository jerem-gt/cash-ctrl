import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { transferLabel } from '@/lib/transfer-label';
import { ACCOUNTS } from '@/tests/fixtures';
import { renderWithProviders } from '@/tests/helpers/renderWithProviders';

import { TransferAccountsRow } from './TransferAccountsRow';

const logoMap: Record<string, string | null> = {};
const [a, b] = ACCOUNTS;

const baseValue = { account_id: String(a.id), to_account_id: String(b.id), description: '' };

function setup(value = baseValue, lockedAccountId?: number) {
  const onChange = vi.fn();
  renderWithProviders(
    <TransferAccountsRow
      value={value}
      onChange={onChange}
      accounts={ACCOUNTS}
      logoMap={logoMap}
      lockedAccountId={lockedAccountId}
    />,
  );
  return onChange;
}

describe('TransferAccountsRow', () => {
  it('le bouton ⇄ permute source et destination', async () => {
    const onChange = setup();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Inverser le sens' }));
    expect(onChange).toHaveBeenCalledWith({
      account_id: String(b.id),
      to_account_id: String(a.id),
      description: transferLabel(b, a),
    });
  });

  it('régénère la description si elle est vide ou automatique', async () => {
    const onChange = setup({ ...baseValue, description: transferLabel(a, b) });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Inverser le sens' }));
    expect(onChange.mock.calls[0][0].description).toBe(transferLabel(b, a));
  });

  it('conserve une description personnalisée', async () => {
    const onChange = setup({ ...baseValue, description: 'Epargne mensuelle' });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Inverser le sens' }));
    expect(onChange.mock.calls[0][0]).not.toHaveProperty('description');
  });

  it('affiche le côté verrouillé en lecture seule', () => {
    setup(baseValue, a.id);
    expect(document.getElementById('source-account-select')).toBeDisabled();
    expect(document.getElementById('dest-account-select')).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Inverser le sens' })).toBeEnabled();
  });
});
