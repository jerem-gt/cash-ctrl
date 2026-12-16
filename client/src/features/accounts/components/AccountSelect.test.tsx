import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { ACCOUNTS, BANKS } from '@/tests/fixtures';
import { loadI18nForTests } from '@/tests/helpers/i18nTestUtils';

let AccountSelect: typeof import('./AccountSelect').AccountSelect;

beforeAll(async () => {
  vi.doMock('@/hooks/useBanks', () => ({
    // Mock du hook : doit garder le nom `useBanks` pour que vi.doMock intercepte le module.
    // eslint-disable-next-line @eslint-react/no-unnecessary-use-prefix
    useBanks: () => ({ data: BANKS }),
  }));
  vi.resetModules();
  ({ AccountSelect } = await import('./AccountSelect'));
  await loadI18nForTests();
});

afterAll(() => {
  vi.doUnmock('@/hooks/useBanks');
  vi.resetModules();
});

const logoMap: Record<string, string | null> = { BNP: null };

// rAF synchrone : en CI chargée, le rAF jsdom du focus de la recherche ne se déclenchait pas toujours.
function syncAnimationFrame() {
  vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((cb) => {
    cb(0);
    return 0;
  });
}

describe('AccountSelect', () => {
  it('affiche le placeholder par défaut', () => {
    render(
      <AccountSelect
        id="account-select"
        value=""
        onChange={vi.fn()}
        accounts={ACCOUNTS}
        logoMap={logoMap}
      />,
    );
    expect(screen.getByText('— Choisir —')).toBeInTheDocument();
  });

  it('affiche le placeholder personnalisé', () => {
    render(
      <AccountSelect
        id="account-select"
        value=""
        onChange={vi.fn()}
        accounts={ACCOUNTS}
        logoMap={logoMap}
        placeholder="Tous les comptes"
      />,
    );
    expect(screen.getByText('Tous les comptes')).toBeInTheDocument();
  });

  it('affiche le compte sélectionné', () => {
    render(
      <AccountSelect
        id="account-select"
        value="1"
        onChange={vi.fn()}
        accounts={ACCOUNTS}
        logoMap={logoMap}
      />,
    );
    expect(screen.getByText('Compte test')).toBeInTheDocument();
  });

  it('ouvre la liste au clic', async () => {
    const user = userEvent.setup();
    render(
      <AccountSelect
        id="account-select"
        value=""
        onChange={vi.fn()}
        accounts={ACCOUNTS}
        logoMap={logoMap}
      />,
    );
    await user.click(document.getElementById('account-select')!);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('appelle onChange lors de la sélection', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      <AccountSelect
        id="account-select"
        value=""
        onChange={onChange}
        accounts={ACCOUNTS}
        logoMap={logoMap}
      />,
    );
    await user.click(document.getElementById('account-select')!);
    const options = screen.getAllByRole('option');
    await user.click(options[1]); // premier vrai compte
    expect(onChange).toHaveBeenCalledWith('1');
  });

  it("n'affiche pas la recherche pour ≤ 5 comptes", async () => {
    const user = userEvent.setup();
    render(
      <AccountSelect
        id="account-select"
        value=""
        onChange={vi.fn()}
        accounts={ACCOUNTS}
        logoMap={logoMap}
      />,
    );
    await user.click(document.getElementById('account-select')!);
    expect(screen.queryByPlaceholderText('Rechercher…')).not.toBeInTheDocument();
  });

  it('affiche la recherche pour > 5 comptes', async () => {
    const manyAccounts = Array.from({ length: 6 }, (_, i) => ({
      ...ACCOUNTS[0],
      id: i + 1,
      name: `Compte ${i + 1}`,
    }));
    const user = userEvent.setup();
    render(
      <AccountSelect
        id="account-select"
        value=""
        onChange={vi.fn()}
        accounts={manyAccounts}
        logoMap={logoMap}
      />,
    );
    await user.click(document.getElementById('account-select')!);
    expect(screen.getByPlaceholderText('Rechercher…')).toBeInTheDocument();
  });

  it('filtre les comptes par recherche', async () => {
    const manyAccounts = [
      ...ACCOUNTS,
      { ...ACCOUNTS[0], id: 2, name: 'Épargne' },
      { ...ACCOUNTS[0], id: 3, name: 'PEA' },
      { ...ACCOUNTS[0], id: 4, name: 'Livret' },
      { ...ACCOUNTS[0], id: 5, name: 'Pro' },
      { ...ACCOUNTS[0], id: 6, name: 'Joint' },
    ];
    const user = userEvent.setup();
    render(
      <AccountSelect
        id="account-select"
        value=""
        onChange={vi.fn()}
        accounts={manyAccounts}
        logoMap={logoMap}
      />,
    );
    await user.click(document.getElementById('account-select')!);
    await user.type(screen.getByPlaceholderText('Rechercher…'), 'épargne');
    expect(screen.getByRole('option', { name: /épargne/i })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /PEA/i })).not.toBeInTheDocument();
  });

  it(`affiche "Aucun résultat" si la recherche ne correspond à rien`, async () => {
    const manyAccounts = Array.from({ length: 6 }, (_, i) => ({
      ...ACCOUNTS[0],
      id: i + 1,
      name: `Compte ${i + 1}`,
    }));
    const user = userEvent.setup();
    render(
      <AccountSelect
        id="account-select"
        value=""
        onChange={vi.fn()}
        accounts={manyAccounts}
        logoMap={logoMap}
      />,
    );
    await user.click(document.getElementById('account-select')!);
    await user.type(screen.getByPlaceholderText('Rechercher…'), 'zzz_introuvable');
    expect(screen.getByText('Aucun résultat')).toBeInTheDocument();
  });

  it('gère la navigation au clavier (Flèches et Entrée)', async () => {
    syncAnimationFrame();
    const onChange = vi.fn();
    const user = userEvent.setup();

    // 6 comptes pour activer le champ recherche (showSearch = true)
    const manyAccounts = Array.from({ length: 6 }, (_, i) => ({
      ...ACCOUNTS[0],
      id: i + 1,
      name: `Compte ${i + 1}`,
    }));

    render(
      <AccountSelect
        id="keyboard-test"
        value=""
        onChange={onChange}
        accounts={manyAccounts}
        logoMap={logoMap}
      />,
    );

    const trigger = document.getElementById('keyboard-test')!;

    // 1. Ouvrir le menu
    await user.click(trigger);

    // 2. Vérifier que l'input a le focus automatiquement (Ligne 116 du composant)
    const searchInput = screen.getByPlaceholderText('Rechercher…');
    await waitFor(() => expect(searchInput).toHaveFocus());

    // 3. Appuyer sur ArrowDown pour quitter l'input et aller sur "— Choisir —"
    await user.keyboard('{ArrowDown}');

    const options = screen.getAllByRole('option');
    // L'option "— Choisir —" est à l'index 0
    expect(options[0]).toHaveFocus();

    // 4. Descendre sur le premier vrai compte
    await user.keyboard('{ArrowDown}');
    expect(options[1]).toHaveFocus();

    // 5. Remonter sur "— Choisir —" (Ligne 124)
    await user.keyboard('{ArrowUp}');
    expect(options[0]).toHaveFocus();

    // 6. Sélectionner
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('gère les touches spécifiques (Espace, Tab, Escape)', async () => {
    const user = userEvent.setup();
    render(
      <AccountSelect id="test" value="" onChange={vi.fn()} accounts={ACCOUNTS} logoMap={logoMap} />,
    );
    const trigger = document.getElementById('test')!;

    // Test Escape pour fermer
    await user.click(trigger);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    // Test Espace pour ouvrir
    trigger.focus();
    await user.keyboard(' ');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('ArrowDown sur le trigger fermé ouvre le menu', async () => {
    const user = userEvent.setup();
    render(
      <AccountSelect
        id="arrow-test"
        value=""
        onChange={vi.fn()}
        accounts={ACCOUNTS}
        logoMap={logoMap}
      />,
    );
    const trigger = document.getElementById('arrow-test')!;
    trigger.focus();

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('ArrowUp depuis la première option ramène au champ de recherche', async () => {
    syncAnimationFrame();
    const manyAccounts = Array.from({ length: 6 }, (_, i) => ({
      ...ACCOUNTS[0],
      id: i + 1,
      name: `Compte ${i + 1}`,
    }));
    const user = userEvent.setup();
    render(
      <AccountSelect
        id="arrowup-test"
        value=""
        onChange={vi.fn()}
        accounts={manyAccounts}
        logoMap={logoMap}
      />,
    );

    await user.click(document.getElementById('arrowup-test')!);
    const searchInput = screen.getByPlaceholderText('Rechercher…');
    await waitFor(() => expect(searchInput).toHaveFocus());

    // ArrowDown → première option (index 0 = "— Choisir —")
    await user.keyboard('{ArrowDown}');
    const options = screen.getAllByRole('option');
    expect(options[0]).toHaveFocus();

    // ArrowUp depuis la première option → retour au champ de recherche
    await user.keyboard('{ArrowUp}');
    expect(searchInput).toHaveFocus();
  });

  const mockTriggerRect = (trigger: HTMLElement, top: number, bottom: number) => {
    trigger.getBoundingClientRect = () =>
      ({ top, bottom, left: 10, right: 210, width: 200, height: bottom - top }) as DOMRect;
  };

  it('ouvre la liste vers le bas par défaut', async () => {
    const user = userEvent.setup();
    render(
      <AccountSelect id="down" value="" onChange={vi.fn()} accounts={ACCOUNTS} logoMap={logoMap} />,
    );
    const trigger = document.getElementById('down')!;
    mockTriggerRect(trigger, 20, 56);
    await user.click(trigger);
    const style = screen.getByRole('listbox').style;
    expect(style.top).toBe('60px');
    expect(style.bottom).toBe('');
    expect(style.left).toBe('10px');
    expect(style.width).toBe('200px');
  });

  it('ouvre la liste vers le haut quand le trigger est près du bas', async () => {
    const user = userEvent.setup();
    render(
      <AccountSelect id="up" value="" onChange={vi.fn()} accounts={ACCOUNTS} logoMap={logoMap} />,
    );
    const trigger = document.getElementById('up')!;
    mockTriggerRect(trigger, window.innerHeight - 50, window.innerHeight - 14);
    await user.click(trigger);
    const style = screen.getByRole('listbox').style;
    expect(style.bottom).toBe('54px');
    expect(style.top).toBe('');
  });

  it('suit le trigger sur un scroll extérieur ou un resize, sans se fermer', async () => {
    const user = userEvent.setup();
    render(
      <AccountSelect
        id="scroll"
        value=""
        onChange={vi.fn()}
        accounts={ACCOUNTS}
        logoMap={logoMap}
      />,
    );
    const trigger = document.getElementById('scroll')!;
    mockTriggerRect(trigger, 20, 56);
    await user.click(trigger);
    mockTriggerRect(trigger, 120, 156);
    fireEvent.scroll(screen.getByRole('listbox'));
    expect(screen.getByRole('listbox').style.top).toBe('60px');
    fireEvent.scroll(document);
    expect(screen.getByRole('listbox').style.top).toBe('160px');
    mockTriggerRect(trigger, 220, 256);
    fireEvent(globalThis as unknown as Window, new Event('resize'));
    expect(screen.getByRole('listbox').style.top).toBe('260px');
  });

  it('désactivé : ne s’ouvre pas au clic', async () => {
    const user = userEvent.setup();
    render(
      <AccountSelect
        id="disabled-test"
        value={String(ACCOUNTS[0].id)}
        onChange={vi.fn()}
        accounts={ACCOUNTS}
        logoMap={logoMap}
        disabled
      />,
    );
    const trigger = document.getElementById('disabled-test')!;
    expect(trigger).toBeDisabled();
    await user.click(trigger);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByText(ACCOUNTS[0].name)).toBeInTheDocument();
  });
});
