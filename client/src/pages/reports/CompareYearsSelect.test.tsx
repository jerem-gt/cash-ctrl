import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { CompareYearsSelect } from './CompareYearsSelect';

function Harness() {
  const [value, setValue] = useState<number[]>([]);
  return (
    <CompareYearsSelect
      options={[2026, 2025, 2024, 2023, 2022]}
      value={value}
      onChange={setValue}
    />
  );
}

describe('CompareYearsSelect', () => {
  it('coche et décoche plusieurs années, quatre au maximum', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Comparer avec : Aucune' }));
    for (const year of ['2025', '2024', '2023', '2022']) {
      await user.click(screen.getByRole('checkbox', { name: year }));
    }
    expect(
      screen.getByRole('button', { name: 'Comparer avec : 2025, 2024, 2023, 2022' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '2026' })).toBeDisabled();

    await user.click(screen.getByRole('checkbox', { name: '2024' }));
    expect(screen.getByRole('checkbox', { name: '2026' })).toBeEnabled();
  });
});
