import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_SETTINGS, saveSettings } from '@/features/broker-summary/lib/settings';
import { safeStorage } from '@/lib/safeStorage';
import { BROKER_SUMMARY, ME } from '@/tests/fixtures';
import { renderWithProviders } from '@/tests/helpers/renderWithProviders';
import { server } from '@/tests/msw/server';

import LoanSimulatorPage from './LoanSimulatorPage';

const NO_LOANS = { ...BROKER_SUMMARY, loans: [] };

/** Salaire de 3 000 € par mois, projet de 200 000 € à emprunter sur 20 ans. */
const saveProject = () =>
  saveSettings(ME.id, {
    ...DEFAULT_SETTINGS,
    incomeLines: [2],
    projectPrice: '220000',
    projectDownPayment: '20000',
    projectYears: '20',
  });

async function renderPage() {
  server.use(http.get('/api/stats/broker-summary', () => HttpResponse.json(NO_LOANS)));
  const view = renderWithProviders(<LoanSimulatorPage />);
  await screen.findByRole('heading', { name: 'Simulateur de prêt' });
  return view;
}

const card = (name: string) => within(screen.getByRole('region', { name }));

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('LoanSimulatorPage', () => {
  it('reprend le projet et les revenus de la synthèse', async () => {
    saveProject();
    const user = userEvent.setup();
    await renderPage();
    const first = card('Offre 1');
    expect(first.getByText(/Renseignez le montant/)).toBeInTheDocument();
    expect(screen.getByText(/Laissé vide, il reprend celui de la synthèse/)).toHaveTextContent(
      /200 000,00/,
    );

    await user.type(first.getByLabelText('Taux hors assurance (%)'), '3,5');
    expect(first.getByText(/^1 159,92/)).toBeInTheDocument();
    expect(await first.findByText('Endettement avec le projet')).toBeInTheDocument();
    expect(first.getByText(/^38,66/)).toBeInTheDocument();
    expect(first.getByText(/dépasse 35 %/)).toBeInTheDocument();
    expect(first.getByText(/Empruntable à 35 %/)).toHaveTextContent(/181 047/);
  });

  it('affiche la mensualité possible, ou dit que les charges atteignent déjà le plafond', async () => {
    saveProject();
    const { unmount } = await renderPage();
    expect(await screen.findByText(/Mensualité possible à 35 %/)).toHaveTextContent(/1 050,00/);
    unmount();

    saveSettings(ME.id, {
      ...DEFAULT_SETTINGS,
      incomeLines: [2],
      expenseLines: [5, 3],
      expenseChosen: true,
    });
    await renderPage();
    expect(await screen.findByText(/Vos charges atteignent déjà 35 %/)).toBeInTheDocument();
  });

  it.each([
    ['', /L'apport n'est pas renseigné dans la synthèse/],
    ['250000', /l'apport couvre tout le projet/],
  ])("explique l'absence de montant pour un apport « %s »", async (projectDownPayment, message) => {
    saveSettings(ME.id, { ...DEFAULT_SETTINGS, projectPrice: '220000', projectDownPayment });
    await renderPage();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText('Montant à emprunter')).not.toHaveAttribute('placeholder');
  });

  it('calcule sans la synthèse, et invite à y retenir des revenus', async () => {
    const user = userEvent.setup();
    await renderPage();
    expect(await screen.findByText(/Retenez vos revenus dans la synthèse/)).toBeInTheDocument();
    const first = card('Offre 1');
    await user.type(screen.getByLabelText('Montant à emprunter'), '200000');
    await user.type(first.getByLabelText('Durée (années)'), '20');
    await user.type(first.getByLabelText('Taux hors assurance (%)'), '3.5');
    await user.type(first.getByLabelText("Taux d'assurance (%)"), '0.3');
    await user.type(first.getByLabelText('Frais de dossier'), '1000');
    expect(first.getByText(/^1 209,92/)).toBeInTheDocument();
    expect(first.getByText(/^91 381/)).toBeInTheDocument();
    expect(first.queryByText('Endettement avec le projet')).not.toBeInTheDocument();
    expect(first.queryByText(/Empruntable/)).not.toBeInTheDocument();
  });

  it('compare des offres et signale la mensualité et le coût les plus bas', async () => {
    saveProject();
    const user = userEvent.setup();
    const { unmount } = await renderPage();
    await user.type(card('Offre 1').getByLabelText('Taux hors assurance (%)'), '3.5');
    await user.type(card('Offre 1').getByLabelText("Nom de l'offre"), 'Banque A');
    expect(screen.queryByRole('button', { name: /^Retirer/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ajouter une offre' }));
    const second = card('Offre 2');
    expect(second.getByLabelText('Taux hors assurance (%)')).toHaveValue('3.5');
    await user.type(second.getByLabelText('Durée (années)'), '25');
    expect(second.getByText('Mensualité la plus basse')).toBeInTheDocument();
    expect(card('Banque A').getByText('Coût le plus bas')).toBeInTheDocument();

    unmount();
    await renderPage();
    expect(card('Offre 2').getByLabelText('Durée (années)')).toHaveValue('25');

    await user.click(screen.getByRole('button', { name: 'Ajouter une offre' }));
    expect(screen.queryByRole('button', { name: 'Ajouter une offre' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retirer Banque A' }));
    expect(screen.queryByRole('region', { name: 'Banque A' })).not.toBeInTheDocument();
  });

  it('efface la simulation après confirmation, sans toucher à la synthèse', async () => {
    saveProject();
    const user = userEvent.setup();
    await renderPage();
    await user.type(screen.getByLabelText('Montant à emprunter'), '150000');
    await user.click(screen.getByRole('button', { name: 'Effacer' }));
    const dialog = await screen.findByRole('dialog', { name: 'Effacer la simulation ?' });
    await user.click(within(dialog).getByRole('button', { name: /Confirmer|Supprimer/ }));
    expect(screen.getByLabelText('Montant à emprunter')).toHaveValue('');
    expect(screen.getByLabelText('Montant à emprunter')).toHaveAttribute(
      'placeholder',
      '200\u00A0000,00',
    );
  });

  it('prévient quand les revenus ne se chargent pas ou que la saisie ne peut pas être conservée', async () => {
    vi.spyOn(safeStorage, 'setItem').mockReturnValue(false);
    const user = userEvent.setup();
    server.use(http.get('/api/stats/broker-summary', () => HttpResponse.json({}, { status: 500 })));
    renderWithProviders(<LoanSimulatorPage />);
    expect(await screen.findByText(/l'endettement n'est pas calculé/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Montant à emprunter'), '1');
    expect(screen.getByText(/ne peut pas être conservée/)).toBeInTheDocument();
  });
});
