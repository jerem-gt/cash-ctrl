import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DeltaCell, DeltaHeader, signed } from './DeltaCell';

const renderRow = (values: (number | undefined)[], positiveIsGood?: boolean) =>
  render(
    <table>
      <thead>
        <tr>
          <DeltaHeader yearCount={values.length} />
        </tr>
      </thead>
      <tbody>
        <tr>
          <DeltaCell values={values} positiveIsGood={positiveIsGood} />
        </tr>
      </tbody>
    </table>,
  );

describe('signed', () => {
  it('ne signe pas un montant arrondi à zéro', () => {
    expect(signed(-0.4)).toBe(signed(0));
    expect(signed(0.4)).toBe(signed(0));
    expect(signed(12)).toMatch(/^\+12/);
  });
});

describe('DeltaCell', () => {
  it('colore selon le sens favorable', () => {
    renderRow([300, 500], false);
    expect(screen.getByRole('cell')).toHaveClass('text-success');
    expect(screen.getByRole('columnheader', { name: 'Évolution' })).toBeInTheDocument();
  });

  it("affiche « — » quand une des deux années n'a pas de valeur", () => {
    renderRow([300, undefined]);
    expect(screen.getByRole('cell')).toHaveTextContent('—');
  });

  it.each([[[300]], [[300, 200, 100]]])("n'affiche ni en-tête ni écart pour %j", (values) => {
    renderRow(values);
    expect(screen.queryByRole('cell')).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader')).not.toBeInTheDocument();
  });
});
