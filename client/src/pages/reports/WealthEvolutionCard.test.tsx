import type { WealthEvolutionYear } from '@cashctrl/types';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { WealthEvolutionCard } from './WealthEvolutionCard';

const Y2026: WealthEvolutionYear = {
  year: 2026,
  is_ytd: false,
  start: 20_000,
  end: 26_400,
  income: 10_000,
  expense: 5_000,
  interest: 100,
  investment: [{ account_id: 3, account_name: 'PEA', gain: 800 }],
  insurance: [{ account_id: 4, account_name: 'Mon PER', gain: 500 }],
  loans: 0,
  other: 0,
};
const Y2025: WealthEvolutionYear = {
  ...Y2026,
  year: 2025,
  start: 16_000,
  end: 20_000,
  income: 9_000,
  investment: [],
  insurance: [{ account_id: 4, account_name: 'Mon PER', gain: -100 }],
};
const Y2024: WealthEvolutionYear = { ...Y2025, year: 2024, other: 50 };

const cellsOf = (name: RegExp | string) =>
  within(screen.getByRole('rowheader', { name }).closest('tr')!)
    .getAllByRole('cell')
    .map((cell) => cell.textContent.replaceAll('\u00A0', ' '));

describe('WealthEvolutionCard', () => {
  it('explique la variation, année principale en premier, avec l’écart entre deux années', () => {
    render(<WealthEvolutionCard data={[Y2026, Y2025]} />);
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      '2026',
      '2025',
      'Évolution',
    ]);
    expect(cellsOf('Épargne')).toEqual(['+5 100 €', '+4 100 €', '+1 000 €']);
    expect(cellsOf('Bourse')).toEqual(['+800 €', '0 €', '+800 €']);
    expect(cellsOf('Assurance-vie et PER')).toEqual(['+500 €', '-100 €', '+600 €']);
    expect(cellsOf('Évolution totale')).toEqual(['+6 400 €', '+4 000 €', '+2 400 €']);
  });

  it('déplie le détail par compte et par nature', async () => {
    const user = userEvent.setup();
    render(<WealthEvolutionCard data={[Y2026]} />);
    expect(screen.queryByText('Mon PER')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Assurance-vie et PER' }));
    expect(cellsOf('Mon PER')).toEqual(['+500 €']);
    await user.click(screen.getByRole('button', { name: 'Épargne' }));
    expect(cellsOf('Dépenses')).toEqual(['-5 000 €']);
  });

  it('affiche une colonne par année sans écart au-delà de deux, et les postes non nuls', () => {
    const { rerender } = render(<WealthEvolutionCard data={[Y2026, Y2025]} />);
    expect(screen.queryByRole('rowheader', { name: 'Autres' })).not.toBeInTheDocument();
    rerender(<WealthEvolutionCard data={[Y2026, Y2025, Y2024]} />);
    expect(screen.queryByText('Évolution')).not.toBeInTheDocument();
    expect(cellsOf('Autres')).toEqual(['0 €', '0 €', '+50 €']);
  });
});
