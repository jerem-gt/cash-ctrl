import type { YearlyReturn } from '@cashctrl/types';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { StockGainsCard } from './StockGainsCard';

const yearly = (year: number, gain: number): YearlyReturn => ({
  year: String(year),
  start_value: 12500,
  end_value: 12500 + gain,
  net_flows: 0,
  gain,
  return_pct: (gain / 12500) * 100,
  is_ytd: year === 2026,
});
const entry = (...returns: (YearlyReturn | undefined)[]) => ({
  account_id: 3,
  account_name: 'PEA',
  returns,
});
const headers = () => screen.getAllByRole('columnheader').map((h) => h.textContent);

describe('StockGainsCard', () => {
  it("affiche le badge YTD et la valeur de l'année en cours", () => {
    render(<StockGainsCard stockGains={[entry(yearly(2026, 1000))]} years={[2026]} />);
    expect(screen.getByText('YTD')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: /PEA/ })).toBeInTheDocument();
    expect(headers()).toEqual(['Compte', 'Début', 'Fin', 'Flux nets', 'Performance 2026']);
  });

  it("ajoute l'année comparée et l'écart, une perte en text-danger", () => {
    render(
      <StockGainsCard
        stockGains={[entry(yearly(2026, -1000), yearly(2025, 1500))]}
        years={[2026, 2025]}
      />,
    );
    expect(headers().slice(-3)).toEqual(['Performance 2026', 'Performance 2025', 'Évolution']);
    const danger = screen.getAllByRole('cell').filter((el) => el.className.includes('text-danger'));
    expect(danger).toHaveLength(2);
  });

  it('ne garde que la performance au-delà de deux années, « — » avant ouverture du compte', () => {
    render(
      <StockGainsCard
        stockGains={[entry(yearly(2026, 1000), yearly(2025, 500), undefined)]}
        years={[2026, 2025, 2024]}
      />,
    );
    expect(headers()).toEqual([
      'Compte',
      'Performance 2026',
      'Performance 2025',
      'Performance 2024',
    ]);
    expect(screen.getByRole('cell', { name: '—' })).toBeInTheDocument();
  });
});
