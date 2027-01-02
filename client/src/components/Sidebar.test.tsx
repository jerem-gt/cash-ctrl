import type { Account } from '@cashctrl/types';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  setRemainingRatio,
  startBudgetBreaker,
  stopBudgetBreaker,
} from '@/features/budget-breaker/store';
import { setGroupBy } from '@/hooks/useAccountsGroupBy';
import { accountDisplayBalance } from '@/lib/account';
import { fmt } from '@/lib/format';
import { ACCOUNTS, LOAN_ACCOUNT } from '@/tests/fixtures';
import { renderWithProviders } from '@/tests/helpers/renderWithProviders';
import { server } from '@/tests/msw/server';

import { Sidebar } from './Sidebar';

const normalize = (s: string) => s.replaceAll(/\s/g, ' ');

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation(() => ({
      matches,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderSidebar(onOpenSearch: () => void = vi.fn()) {
  return renderWithProviders(
    <Sidebar
      username="usertest"
      mobileOpen={false}
      onMobileClose={() => {}}
      onOpenSearch={onOpenSearch}
    />,
  );
}

describe('Sidebar', () => {
  it("affiche le nom de l'application", () => {
    renderSidebar();
    expect(screen.getAllByText(/cashctrl/i).length).toBeGreaterThan(0);
  });

  it('affiche les liens de navigation principaux', () => {
    renderSidebar();
    expect(screen.getByText('Comptes')).toBeInTheDocument();
  });

  it('garde l’entrée Rapports active sur la synthèse courtier', async () => {
    stubMatchMedia(true);
    renderWithProviders(
      <Sidebar
        username="usertest"
        mobileOpen={false}
        onMobileClose={() => {}}
        onOpenSearch={() => {}}
      />,
      { initialEntries: ['/reports/summary'] },
    );
    await userEvent.click(await screen.findByTitle(/Menu/i));
    expect(screen.getByRole('link', { name: /Rapports/ })).toHaveAttribute('aria-current', 'page');
  });

  it('affiche le bouton paramètres', async () => {
    renderSidebar();
    expect(await screen.findByTitle(/Menu/i)).toBeInTheDocument();
  });

  it("affiche le nom d'utilisateur", () => {
    renderWithProviders(
      <Sidebar
        username="jerem"
        mobileOpen={false}
        onMobileClose={() => {}}
        onOpenSearch={() => {}}
      />,
    );
    expect(screen.getByText('jerem')).toBeInTheDocument();
  });

  it('affiche le bouton Déconnexion', async () => {
    renderSidebar();
    expect(await screen.findByTitle(/Déconnexion/i)).toBeInTheDocument();
  });

  it('affiche le compte chargé dans la liste', async () => {
    renderSidebar();
    expect(await screen.findByText('Compte test')).toBeInTheDocument();
  });

  it('bascule le groupement au clic sur le bouton', async () => {
    const user = userEvent.setup();
    renderSidebar();
    await screen.findByText('Compte test');
    const groupBtn = screen.getByRole('button', { name: 'Banque' });
    await user.click(groupBtn);
    expect(groupBtn).toBeInTheDocument();
  });

  it('le bouton de recherche appelle onOpenSearch', async () => {
    const user = userEvent.setup();
    const onOpenSearch = vi.fn();
    renderSidebar(onOpenSearch);
    await user.click(screen.getByText(/rechercher/i));
    expect(onOpenSearch).toHaveBeenCalledTimes(1);
  });

  it('est inert quand fermé sous le breakpoint md', () => {
    stubMatchMedia(false);
    const { container } = renderSidebar();
    expect(container.querySelector('aside')).toHaveAttribute('inert');
  });

  it("n'est jamais inert en desktop", () => {
    stubMatchMedia(true);
    const { container } = renderSidebar();
    expect(container.querySelector('aside')).not.toHaveAttribute('inert');
  });

  it('Échap ferme le tiroir ouvert et le focus va au bouton de fermeture', async () => {
    stubMatchMedia(false);
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { container } = renderWithProviders(
      <Sidebar username="u" mobileOpen onMobileClose={onClose} onOpenSearch={() => {}} />,
    );
    expect(container.querySelector('aside')).not.toHaveAttribute('inert');
    expect(screen.getByRole('button', { name: 'Fermer le menu' })).toHaveFocus();
    onClose.mockClear();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('Sidebar - lien Utilisateurs', () => {
  it('affiche le lien /admin dans le menu pour un admin', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <Sidebar
        username="root"
        isAdmin
        mobileOpen={false}
        onMobileClose={() => {}}
        onOpenSearch={() => {}}
      />,
    );
    await user.click(screen.getByTitle('Menu'));
    expect(screen.getByRole('link', { name: /utilisateurs/i })).toHaveAttribute('href', '/admin');
  });

  it("n'affiche pas le lien pour un non-admin", async () => {
    const user = userEvent.setup();
    renderSidebar();
    await user.click(screen.getByTitle('Menu'));
    expect(screen.getByRole('link', { name: /configuration/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /utilisateurs/i })).toBeNull();
  });
});

describe('Sidebar - Casse-budget', () => {
  afterEach(() => {
    act(() => stopBudgetBreaker());
  });

  function patrimonyText() {
    return screen.getByText('Patrimoine Net').parentElement!.textContent ?? '';
  }

  it('multiplie le solde affiché par le ratio restant', async () => {
    renderSidebar();
    await screen.findByText('Compte test');
    const total = ACCOUNTS.filter((a) => !a.closed_at).reduce(
      (sum, a) => sum + accountDisplayBalance(a),
      0,
    );
    await waitFor(() => expect(normalize(patrimonyText())).toContain(normalize(fmt(total))));
    act(() => {
      startBudgetBreaker();
      setRemainingRatio(0.5);
    });
    expect(normalize(patrimonyText())).toContain(normalize(fmt(total * 0.5)));
  });

  it('protège le bloc solde du jeu', () => {
    renderSidebar();
    expect(screen.getByText('Patrimoine Net').parentElement).toHaveAttribute(
      'data-budget-breaker-ignore',
    );
  });

  it('ferme le tiroir mobile au démarrage du jeu', () => {
    const onMobileClose = vi.fn();
    renderWithProviders(
      <Sidebar username="u" mobileOpen onMobileClose={onMobileClose} onOpenSearch={() => {}} />,
    );
    onMobileClose.mockClear();
    act(() => startBudgetBreaker());
    expect(onMobileClose).toHaveBeenCalledTimes(1);
  });
});

describe('Sidebar - favoris', () => {
  const account = (id: number, bank: string, favorite_order: number | null) => ({
    ...ACCOUNTS[0],
    id,
    name: `Compte ${id}`,
    bank,
    favorite_order,
    closed_at: null,
  });

  const WITH_FAVORITES = [
    account(1, 'Alpha', null),
    account(2, 'Alpha', 1),
    account(3, 'Alpha', 0),
    account(4, 'Alpha', null),
    account(5, 'Beta', null),
    account(6, 'Gamma', 2),
    account(7, 'Beta', null),
    account(8, 'Delta', null),
  ];

  function renderAccounts(accounts: Account[], route = '/') {
    setGroupBy('bank');
    server.use(http.get('/api/accounts', () => HttpResponse.json(accounts)));
    return renderWithProviders(
      <Sidebar username="u" mobileOpen={false} onMobileClose={() => {}} onOpenSearch={() => {}} />,
      { initialEntries: [route] },
    );
  }

  const accountHrefs = () =>
    screen
      .getAllByRole('link')
      .map((l) => l.getAttribute('href') ?? '')
      .filter((href) => href.startsWith('/accounts/'));

  it('sans favori, affiche tous les comptes et garde le repli par groupe', async () => {
    const user = userEvent.setup();
    renderAccounts([account(1, 'Alpha', null), account(4, 'Alpha', null)]);
    await screen.findByText('Compte 1');
    expect(screen.queryByRole('button', { name: /^\+/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Réduire' }));
    expect(screen.queryByText('Compte 1')).not.toBeInTheDocument();
  });

  it("n'affiche que les favoris de chaque groupe, dans leur ordre", async () => {
    renderAccounts(WITH_FAVORITES);
    await screen.findByText('Compte 3');
    expect(accountHrefs()).toEqual(['/accounts/3', '/accounts/2', '/accounts/6', '/accounts/8']);
    expect(screen.getByRole('button', { name: '+ 2 autres (Alpha)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ 2 comptes (Beta)' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Gamma/ })).not.toBeInTheDocument();
  });

  it('déplie puis replie les autres comptes du groupe', async () => {
    const user = userEvent.setup();
    renderAccounts(WITH_FAVORITES);
    await user.click(await screen.findByRole('button', { name: '+ 2 autres (Alpha)' }));
    expect(accountHrefs()).toEqual([
      '/accounts/3',
      '/accounts/2',
      '/accounts/1',
      '/accounts/4',
      '/accounts/6',
      '/accounts/8',
    ]);
    await user.click(screen.getByRole('button', { name: 'Réduire (Alpha)' }));
    expect(screen.queryByText('Compte 1')).not.toBeInTheDocument();
  });

  it('garde visible le compte affiché même non favori', async () => {
    renderAccounts([...WITH_FAVORITES, account(9, 'Alpha', null)], '/accounts/4');
    expect(await screen.findByText('Compte 4')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ 2 autres (Alpha)' })).toBeInTheDocument();
  });

  it('affiche directement un compte seul à être masqué', async () => {
    renderAccounts(WITH_FAVORITES, '/accounts/4');
    expect(await screen.findByText('Compte 1')).toBeInTheDocument();
    expect(screen.getByText('Compte 8')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Alpha|Delta/ })).not.toBeInTheDocument();
  });

  it('compte un prêt en cours pour son capital restant dû, sans les intérêts à venir', async () => {
    renderAccounts([
      { ...ACCOUNTS[0], bank: 'BNP', balance: 20000, balance_stocks: 0 },
      { ...LOAN_ACCOUNT, balance: -11650 },
    ]);
    const header = (await screen.findByText('BNP')).parentElement!;
    expect(normalize(header.textContent)).toContain(normalize(fmt(8800)));
    const patrimony = screen.getByText('Patrimoine Net').parentElement!;
    expect(normalize(patrimony.textContent)).toContain(normalize(fmt(8800)));
  });

  it('garde le total complet du groupe', async () => {
    renderAccounts(WITH_FAVORITES);
    const header = (await screen.findByText('Alpha')).parentElement!;
    const total = WITH_FAVORITES.slice(0, 4).reduce((s, a) => s + accountDisplayBalance(a), 0);
    expect(normalize(header.textContent)).toContain(normalize(fmt(total)));
  });
});
