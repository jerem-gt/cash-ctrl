import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ACCOUNTS, CATEGORIES, INVESTMENT_ACCOUNT, PAYMENT_METHODS } from '@/tests/fixtures';
import { renderWithProviders } from '@/tests/helpers/renderWithProviders';
import { server } from '@/tests/msw/server';

import type { TxCoreState } from './TxCoreFields';
import { TxCoreFields } from './TxCoreFields';

const logoMap: Record<string, string | null> = { BNP: null, LCL: null };

const defaultValue: TxCoreState = {
  type: 'expense',
  amount: '',
  description: '',
  category_id: '',
  subcategory_id: '',
  account_id: '',
  to_account_id: '',
  payment_method_id: '',
};

const defaultProps = {
  value: defaultValue,
  onChange: vi.fn(),
  accounts: ACCOUNTS,
  logoMap,
  categories: CATEGORIES,
  paymentMethods: PAYMENT_METHODS,
  isTransfer: false,
};

describe('TxCoreFields', () => {
  it('affiche les champs montant et description', () => {
    renderWithProviders(<TxCoreFields {...defaultProps} />);
    expect(screen.getByPlaceholderText('0,00')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Ex : Courses Leclerc')).toBeInTheDocument();
  });

  it('affiche le sélecteur type (Dépense/Revenu) en mode transaction', () => {
    renderWithProviders(<TxCoreFields {...defaultProps} />);
    expect(screen.getByText('Dépense')).toBeInTheDocument();
    expect(screen.getByText('Revenu')).toBeInTheDocument();
  });

  it('affiche les catégories et moyens de paiement en mode transaction', () => {
    renderWithProviders(<TxCoreFields {...defaultProps} />);
    expect(screen.getByText('Alimentation')).toBeInTheDocument();
    expect(screen.getByText(/CB/)).toBeInTheDocument();
  });

  it('masque type, catégorie et moyen de paiement en mode transfert', () => {
    renderWithProviders(<TxCoreFields {...defaultProps} isTransfer />);
    expect(screen.queryByText('Dépense')).not.toBeInTheDocument();
    expect(screen.queryByText('Alimentation')).not.toBeInTheDocument();
    expect(screen.queryByText(/CB/)).not.toBeInTheDocument();
  });

  it('masque les catégories quand hideCategories est true', () => {
    renderWithProviders(<TxCoreFields {...defaultProps} hideCategories />);
    expect(screen.queryByText('Alimentation')).not.toBeInTheDocument();
    expect(screen.queryByText('Logement')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('0,00')).toBeInTheDocument();
  });

  it('affiche le sélecteur de compte destination en mode transfert', () => {
    renderWithProviders(<TxCoreFields {...defaultProps} isTransfer />);
    expect(screen.getByText('Compte destination')).toBeInTheDocument();
  });

  it('masque le sélecteur de compte source si fixedAccountId est fourni', () => {
    renderWithProviders(<TxCoreFields {...defaultProps} fixedAccountId={1} />);
    expect(screen.queryByText('Compte')).not.toBeInTheDocument();
  });

  it('appelle onChange lors de la saisie du montant', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<TxCoreFields {...defaultProps} onChange={onChange} />);
    await user.type(screen.getByPlaceholderText('0,00'), '50');
    expect(onChange).toHaveBeenCalled();
  });

  it('appelle onChange lors de la saisie de la description', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<TxCoreFields {...defaultProps} onChange={onChange} />);
    await user.type(screen.getByPlaceholderText('Ex : Courses Leclerc'), 'Marché');
    expect(onChange).toHaveBeenCalled();
  });

  it('handleSourceChange en mode simple appelle onChange avec account_id', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<TxCoreFields {...defaultProps} onChange={onChange} />);
    const trigger = screen.getByRole('button', { name: /choisir/i });
    await user.click(trigger);
    await user.click(await screen.findByRole('option', { name: /Compte test/i }));
    expect(onChange).toHaveBeenCalledWith({ account_id: '1' });
  });

  it('handleDestChange en mode transfert appelle onChange avec to_account_id et description', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <TxCoreFields
        {...defaultProps}
        onChange={onChange}
        isTransfer
        value={{ ...defaultValue, account_id: '1' }}
      />,
    );
    // Source sélectionné = "Compte courant" ; destination affiche "— Choisir —"
    const destTrigger = screen.getByRole('button', { name: /choisir/i });
    await user.click(destTrigger);
    await user.click(await screen.findByRole('option', { name: /Livret A/i }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ to_account_id: '2' }));
  });

  it('description utilise les noms de banques différentes (BNP → LCL)', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <TxCoreFields
        {...defaultProps}
        onChange={onChange}
        logoMap={logoMap}
        isTransfer
        value={{ ...defaultValue, account_id: '1' }}
      />,
    );
    document.getElementById('account-select')!;
    const destTrigger = screen.getByRole('button', { name: /choisir/i });
    await user.click(destTrigger);
    await user.click(await screen.findByRole('option', { name: /Livret A/i }));
    // ACCOUNTS[0].bank = 'BNP', ACCOUNT_B.bank = 'LCL' → description = 'BNP → LCL'
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ description: 'BNP → LCL' }));
  });

  it('affiche le badge suggestion quand une règle correspond à la description', async () => {
    server.use(
      http.get('/api/categorization-rules/match', () =>
        HttpResponse.json({
          id: 1,
          user_id: 1,
          pattern: '%courses%',
          subcategory_id: 1,
          sort_order: 0,
        }),
      ),
    );
    renderWithProviders(
      <TxCoreFields
        {...defaultProps}
        value={{ ...defaultValue, description: 'Courses Leclerc' }}
      />,
    );
    expect(await screen.findByText('Alimentation › Supermarché')).toBeInTheDocument();
  });

  it('masque le badge suggestion si la sous-catégorie est déjà appliquée', async () => {
    server.use(
      http.get('/api/categorization-rules/match', () =>
        HttpResponse.json({
          id: 1,
          user_id: 1,
          pattern: '%courses%',
          subcategory_id: 1,
          sort_order: 0,
        }),
      ),
    );
    renderWithProviders(
      <TxCoreFields
        {...defaultProps}
        value={{ ...defaultValue, description: 'Courses Leclerc', subcategory_id: '1' }}
      />,
    );
    // Attendre que le hook soit résolu puis vérifier que le badge n'est pas affiché
    await waitFor(() =>
      expect(screen.queryByText('Alimentation › Supermarché')).not.toBeInTheDocument(),
    );
  });

  it('handleSourceChange en mode transfert met à jour account_id', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <TxCoreFields
        {...defaultProps}
        onChange={onChange}
        isTransfer
        value={{ ...defaultValue, account_id: '' }}
      />,
    );
    // Les deux AccountSelect affichent "— Choisir —"
    const triggers = screen.getAllByRole('button', { name: /choisir/i });
    // Premier = source
    await user.click(triggers[0]);
    await user.click(await screen.findByRole('option', { name: /Compte test/i }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ account_id: '1' }));
  });

  describe('nouveau solde', () => {
    // Compte test : solde 1 500 €.
    function Harness({
      onChange,
      initial = defaultValue,
      lockAccount = true,
    }: Readonly<{
      onChange: (patch: Partial<TxCoreState>) => void;
      initial?: TxCoreState;
      lockAccount?: boolean;
    }>) {
      const [value, setValue] = useState(initial);
      return (
        <TxCoreFields
          {...defaultProps}
          value={value}
          fixedAccountId={lockAccount ? 1 : undefined}
          showNewBalance
          onChange={(patch) => {
            setValue((v) => ({ ...v, ...patch }));
            onChange(patch);
          }}
        />
      );
    }

    it('masque le champ sans showNewBalance', () => {
      renderWithProviders(<TxCoreFields {...defaultProps} fixedAccountId={1} />);
      expect(screen.queryByLabelText(/nouveau solde/i)).not.toBeInTheDocument();
    });

    it('masque le champ en ventilation et en transfert', () => {
      const { rerender } = renderWithProviders(
        <TxCoreFields {...defaultProps} fixedAccountId={1} showNewBalance hideCategories />,
      );
      expect(screen.queryByLabelText(/nouveau solde/i)).not.toBeInTheDocument();
      rerender(<TxCoreFields {...defaultProps} fixedAccountId={1} showNewBalance isTransfer />);
      expect(screen.queryByLabelText(/nouveau solde/i)).not.toBeInTheDocument();
    });

    it('affiche le solde actuel du compte', () => {
      renderWithProviders(<Harness onChange={vi.fn()} />);
      expect(screen.getByText(/solde actuel : 1\s*500/i)).toBeInTheDocument();
    });

    it("un solde plus haut donne un revenu du montant de l'écart, une fois la frappe finie", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      renderWithProviders(<Harness onChange={onChange} />);

      await user.type(screen.getByLabelText(/nouveau solde/i), '1623,40');
      expect(screen.getByPlaceholderText('0,00')).toHaveValue('123.40');
      expect(screen.getByDisplayValue('Dépense')).toBeInTheDocument();
      await waitFor(() => expect(screen.getByDisplayValue('Revenu')).toBeInTheDocument());
      // Les soldes intermédiaires (1, 16, 162…) ne font jamais basculer le type.
      expect(onChange).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'expense' }));
    });

    it("un solde plus bas donne une dépense du montant de l'écart", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      renderWithProviders(<Harness onChange={onChange} />);

      await user.type(screen.getByLabelText(/nouveau solde/i), '1450');
      expect(screen.getByPlaceholderText('0,00')).toHaveValue('50.00');
      await waitFor(() =>
        expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ type: 'expense' })),
      );
      expect(screen.getByDisplayValue('Dépense')).toBeInTheDocument();
    });

    it('applique le type sans attendre sur Entrée', async () => {
      const user = userEvent.setup();
      renderWithProviders(<Harness onChange={vi.fn()} />);

      await user.type(screen.getByLabelText(/nouveau solde/i), '1623{Enter}');
      expect(screen.getByDisplayValue('Revenu')).toBeInTheDocument();
    });

    it('applique le type sans attendre en quittant le champ', async () => {
      const user = userEvent.setup();
      renderWithProviders(<Harness onChange={vi.fn()} />);

      await user.type(screen.getByLabelText(/nouveau solde/i), '1623');
      await user.tab();
      expect(screen.getByDisplayValue('Revenu')).toBeInTheDocument();
    });

    it('le montant saisi met à jour le nouveau solde', async () => {
      const user = userEvent.setup();
      renderWithProviders(<Harness onChange={vi.fn()} />);

      await user.type(screen.getByPlaceholderText('0,00'), '200');
      expect(screen.getByLabelText(/nouveau solde/i)).toHaveValue('1300.00');
    });

    it('met le nouveau solde en forme en quittant le champ', async () => {
      const user = userEvent.setup();
      renderWithProviders(<Harness onChange={vi.fn()} />);

      await user.type(screen.getByLabelText(/nouveau solde/i), '1623,4');
      expect(screen.getByLabelText(/nouveau solde/i)).toHaveValue('1623.4');
      await user.tab();
      expect(screen.getByLabelText(/nouveau solde/i)).toHaveValue('1623.40');
    });

    it('un solde inchangé donne un montant nul sans changer le type', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      renderWithProviders(<Harness onChange={onChange} />);

      await user.type(screen.getByLabelText(/nouveau solde/i), '1500');
      await user.tab();
      expect(screen.getByPlaceholderText('0,00')).toHaveValue('0.00');
      expect(onChange).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: expect.anything() }),
      );
      expect(onChange).toHaveBeenLastCalledWith({ amount: '0.00' });
    });

    it('recalcule le nouveau solde au changement de compte', async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <Harness
          onChange={vi.fn()}
          lockAccount={false}
          initial={{ ...defaultValue, account_id: '1', amount: '100' }}
        />,
      );
      expect(screen.getByLabelText(/nouveau solde/i)).toHaveValue('1400.00');

      await user.click(document.getElementById('source-account-select') as HTMLElement);
      await user.click(await screen.findByRole('option', { name: /Livret A/i }));
      expect(screen.getByLabelText(/nouveau solde/i)).toHaveValue('400.00');
    });

    it.each([10, 3])('masque le champ sur un compte AV ou bourse (compte %i)', (id) => {
      const accounts = [...ACCOUNTS, INVESTMENT_ACCOUNT];
      renderWithProviders(
        <TxCoreFields {...defaultProps} accounts={accounts} fixedAccountId={id} showNewBalance />,
      );
      expect(screen.queryByLabelText(/nouveau solde/i)).not.toBeInTheDocument();
    });
  });
});
