import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { fmtCurrency as formatCurrency } from '@/lib/format';
import { ACCOUNTS, BROKER_SUMMARY, INVESTMENT_ACCOUNT, ME } from '@/tests/fixtures';
import { renderWithProviders } from '@/tests/helpers/renderWithProviders';
import { server } from '@/tests/msw/server';

import BrokerSummaryPage from './BrokerSummaryPage';

// Testing Library normalise les espaces insécables du DOM.
const fmtCurrency = (n: number) => formatCurrency(n).replaceAll(/\s/g, ' ');

const STORAGE_KEY = `cashctrl.brokerSummary.${ME.id}`;

async function renderPage() {
  const view = renderWithProviders(
    <Routes>
      <Route path="/reports/summary" element={<BrokerSummaryPage />} />
      <Route path="/reports" element={<p>Page des rapports</p>} />
    </Routes>,
    { initialEntries: ['/reports/summary'] },
  );
  const doc = await screen.findByRole('article', { name: 'Synthèse financière' });
  await screen.findByRole('checkbox', { name: 'Retenir Salaire' });
  return { ...view, doc: within(doc) };
}

describe('BrokerSummaryPage', () => {
  it("affiche le nom d'utilisateur par défaut, les prêts en cours et les sections vides", async () => {
    const { doc } = await renderPage();
    expect(doc.getByRole('heading', { name: 'test' })).toBeInTheDocument();
    expect(doc.getByText(/Arrêté au/)).toBeInTheDocument();
    expect(doc.getByText('Aucun revenu retenu.')).toBeInTheDocument();
    expect(doc.getByText(/Prêt auto/)).toBeInTheDocument();
    expect(doc.getAllByText(fmtCurrency(5000)).length).toBeGreaterThan(0);
    expect(doc.getByText(/Ne remplace pas|ne remplace pas les justificatifs/)).toBeInTheDocument();
    expect(screen.getByText(/rien n'est envoyé au serveur/)).toBeInTheDocument();
  });

  it("affiche le nom saisi à la place du nom d'utilisateur", async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await user.type(screen.getByLabelText('Nom affiché'), 'Alex Martin');
    expect(doc.getByRole('heading', { name: 'Alex Martin' })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}').name).toBe('Alex Martin');
  });

  it("retient le loyer d'office, puis respecte le choix de l'utilisateur", async () => {
    const user = userEvent.setup();
    const { doc, unmount } = await renderPage();
    const rent = () => screen.getByRole('checkbox', { name: 'Retenir Loyer' });
    expect(rent()).toBeChecked();
    expect(screen.getByRole('checkbox', { name: "Loyer s'arrête avec le projet" })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Retenir Supermarché' })).not.toBeChecked();

    await user.click(rent());
    expect(doc.getByText('Aucune charge retenue.')).toBeInTheDocument();

    unmount();
    await renderPage();
    expect(rent()).not.toBeChecked();
  });

  it('retient un revenu avec sa source « encaissé, moyenne sur N mois »', async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await user.click(screen.getByRole('checkbox', { name: 'Retenir Salaire' }));
    expect(doc.getByText('encaissé, moyenne sur 12 mois')).toBeInTheDocument();
    expect(doc.getAllByText(fmtCurrency(3000)).length).toBeGreaterThan(0);
  });

  it('le bulletin de paie remplace les sous-catégories marquées salaire', async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await user.click(screen.getByRole('checkbox', { name: 'Retenir Salaire' }));
    await user.type(screen.getByLabelText('Net mensuel avant impôt'), '2500');

    expect(doc.getByText('bulletin de paie')).toBeInTheDocument();
    expect(doc.queryByText('encaissé, moyenne sur 12 mois')).not.toBeInTheDocument();
    expect(doc.getAllByText(fmtCurrency(2500)).length).toBeGreaterThan(0);
    expect(doc.queryByText(fmtCurrency(3000))).not.toBeInTheDocument();
  });

  it("ne propose le remplacement que si un bulletin est saisi, coché d'office pour le salaire", async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    const replaced = () => screen.queryByRole('checkbox', { name: /est remplacé par la saisie/ });
    await user.click(screen.getByRole('checkbox', { name: 'Retenir Salaire' }));
    expect(replaced()).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Net mensuel avant impôt'), '2500');
    expect(replaced()).toBeChecked();
    expect(screen.getByText('Remplacé par le bulletin')).toBeInTheDocument();

    await user.click(replaced()!);
    expect(doc.getAllByText(fmtCurrency(5500)).length).toBeGreaterThan(0);
  });

  it('ajoute le variable annuel sur sa propre ligne', async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await user.type(screen.getByLabelText('Net mensuel avant impôt'), '2500');
    await user.type(screen.getByLabelText('Variable annuel brut'), '7500');
    const row = within(doc.getByRole('row', { name: /^Variable/ }));
    expect(row.getByText(fmtCurrency(500))).toBeInTheDocument();
    expect(
      row.getByText(`${fmtCurrency(7500)} brut par an, net estimé à 80 %`),
    ).toBeInTheDocument();
    expect(doc.getAllByText(fmtCurrency(3000)).length).toBeGreaterThan(0);
  });

  it('nomme la case selon la saisie et signale un variable sans net mensuel', async () => {
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole('checkbox', { name: 'Retenir Salaire' }));
    await user.type(screen.getByLabelText('Salaires déclarés'), '30000');
    expect(screen.getByText("Remplacé par l'avis")).toBeInTheDocument();

    await user.type(screen.getByLabelText('Variable annuel brut'), '7500');
    expect(screen.getByText(/Variable non compté/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Net mensuel avant impôt'), '2500');
    expect(screen.queryByText(/Variable non compté/)).not.toBeInTheDocument();
  });

  it("montre à part un revenu versé sur l'épargne salariale", async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await user.click(screen.getByRole('checkbox', { name: 'Retenir Intérêts' }));
    await user.click(
      screen.getByRole('checkbox', { name: "Intérêts est versé sur l'épargne salariale" }),
    );
    expect(doc.getByText(/Non compté dans les revenus : Intérêts, 120,00 € par an/)).toBeVisible();
    expect(doc.getByText('Aucun revenu retenu.')).toBeInTheDocument();
  });

  it("avertit d'un double compte possible", async () => {
    const user = userEvent.setup();
    await renderPage();
    await user.type(screen.getByLabelText('Net mensuel avant impôt'), '2500');
    await user.click(screen.getByRole('checkbox', { name: 'Retenir Intérêts' }));
    expect(screen.getByText(/Votre salaire risque d'être compté deux fois/)).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Retenir Salaire' }));
    expect(screen.queryByText(/compté deux fois/)).not.toBeInTheDocument();
  });

  it("n'inclut pas dans le taux une charge marquée « s'arrête avec le projet »", async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await user.click(screen.getByRole('checkbox', { name: 'Retenir Salaire' }));
    expect(doc.getByText(/s'arrête avec le projet/)).toBeInTheDocument();
    // 250 / 3000
    expect(doc.getByText('8,33 %')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: "Loyer s'arrête avec le projet" }));
    // (250 + 1000) / 3000
    expect(doc.getByText('41,67 %')).toBeInTheDocument();
  });

  it('affiche « — » pour le taux quand les revenus sont nuls', async () => {
    const { doc } = await renderPage();
    const row = doc.getByText("Taux d'endettement").closest('div');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText('—')).toBeInTheDocument();
  });

  it("exclut un compte d'épargne du document et mémorise l'exclusion", async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    expect(doc.getByText('Livret A')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Inclure Livret A' }));
    expect(doc.queryByText('Livret A')).not.toBeInTheDocument();
    expect(doc.getByText('Compte test')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}').excludedAccounts).toEqual([2]);
  });

  it("range l'épargne en disponible, débloquable pour l'achat puis bloquée", async () => {
    server.use(
      http.get('/api/accounts', () =>
        HttpResponse.json([
          ...ACCOUNTS,
          { ...INVESTMENT_ACCOUNT, name: 'PEE', availability: 'home_purchase' },
          { ...INVESTMENT_ACCOUNT, id: 41, name: 'PERO', availability: 'locked' },
        ]),
      ),
    );
    const { doc } = await renderPage();
    await screen.findByRole('checkbox', { name: 'Inclure PEE' });
    expect(doc.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual([
      'Disponible',
      "Débloquable pour l'achat",
      'Bloquée',
    ]);
    expect(doc.getByText("Épargne débloquable pour l'achat")).toBeInTheDocument();
    expect(screen.getByLabelText('Disponibilité de PEE')).toHaveDisplayValue(
      "Selon le type (Débloquable pour l'achat)",
    );
  });

  it('attend que chaque compte inclus ait une disponibilité', async () => {
    server.use(
      http.get('/api/accounts', () =>
        HttpResponse.json([...ACCOUNTS, { ...INVESTMENT_ACCOUNT, availability: null }]),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<BrokerSummaryPage />);
    const warning = await screen.findByText(/n'ont pas de disponibilité/);
    expect(warning.closest(String.raw`.print\:hidden`)).toBeNull();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimer / PDF' })).toBeDisabled();

    await user.selectOptions(screen.getByLabelText('Disponibilité de PEA'), 'available');
    expect(screen.getByRole('article', { name: 'Synthèse financière' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimer / PDF' })).toBeEnabled();
  });

  it('un choix propre à la synthèse se retire pour suivre de nouveau le type', async () => {
    const user = userEvent.setup();
    await renderPage();
    const select = screen.getByLabelText('Disponibilité de Livret A');
    const stored = () =>
      (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as { savingsKinds?: unknown })
        .savingsKinds;

    await user.selectOptions(select, 'locked');
    expect(stored()).toEqual({ '2': 'locked' });
    await user.selectOptions(select, 'Selon le type (Disponible)');
    expect(stored()).toEqual({});
    expect(select).toHaveValue('');
  });

  it('calcule le patrimoine net : épargne moins capital restant dû', async () => {
    const { doc } = await renderPage();
    // 1500 + 500 + 6073,55 − 5000
    expect(doc.getByText(fmtCurrency(3073.55))).toBeInTheDocument();
  });

  it('rend le texte libre comme du texte, sans HTML', async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await user.type(screen.getByLabelText('Texte libre'), '<b>gras</b>');
    expect(doc.getByText('<b>gras</b>')).toBeInTheDocument();
    expect(doc.queryByText('gras', { selector: 'b' })).not.toBeInTheDocument();
  });

  it('restaure les réglages enregistrés au rechargement', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ name: 'Sauvé', payslipNet: '1800' }));
    const { doc } = await renderPage();
    expect(doc.getByRole('heading', { name: 'Sauvé' })).toBeInTheDocument();
    expect(screen.getByLabelText('Net mensuel avant impôt')).toHaveValue('1800');
  });

  it('ignore un stockage corrompu sans planter', async () => {
    localStorage.setItem(STORAGE_KEY, '{corrompu');
    const { doc } = await renderPage();
    expect(doc.getByRole('heading', { name: 'test' })).toBeInTheDocument();
  });

  it('efface les réglages après confirmation', async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await user.type(screen.getByLabelText('Nom affiché'), 'Alex');
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Effacer' }));
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Confirmer' }));

    await waitFor(() => expect(localStorage.getItem(STORAGE_KEY)).toBeNull());
    expect(screen.getByLabelText('Nom affiché')).toHaveValue('');
    expect(doc.getByRole('heading', { name: 'test' })).toBeInTheDocument();
  });

  it("n'efface rien si la confirmation est annulée", async () => {
    const user = userEvent.setup();
    await renderPage();
    await user.type(screen.getByLabelText('Nom affiché'), 'Alex');
    await user.click(screen.getByRole('button', { name: 'Effacer' }));
    await user.click(await screen.findByRole('button', { name: 'Annuler' }));
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
    expect(screen.getByLabelText('Nom affiché')).toHaveValue('Alex');
  });

  it('appelle window.print depuis le bouton Imprimer / PDF', async () => {
    const print = vi.spyOn(globalThis, 'print').mockImplementation(() => undefined);
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole('button', { name: /Imprimer \/ PDF/ }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('place la synthèse avant le détail, sans justificatifs ni nom de l’application', async () => {
    const { doc } = await renderPage();
    expect(doc.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Budget mensuel',
      'Patrimoine',
      'Revenus mensuels',
      'Charges fixes mensuelles',
      'Crédits en cours',
      'Comptes et épargne',
    ]);
    expect(doc.queryByText(/CashCtrl/i)).not.toBeInTheDocument();
  });

  it('liste les justificatifs dans un encadré séparé, adapté au contenu', async () => {
    await renderPage();
    const list = within(screen.getByRole('region', { name: 'Justificatifs à réunir' }));
    expect(list.getByText("2 derniers avis d'imposition")).toBeInTheDocument();
    expect(list.getByText(/Tableaux d'amortissement/)).toBeInTheDocument();
  });

  it("omet les justificatifs de crédit quand il n'y a aucun prêt", async () => {
    server.use(
      http.get('/api/stats/broker-summary', () =>
        HttpResponse.json({ ...BROKER_SUMMARY, loans: [] }),
      ),
    );
    await renderPage();
    const list = within(screen.getByRole('region', { name: 'Justificatifs à réunir' }));
    expect(list.getByText("2 derniers avis d'imposition")).toBeInTheDocument();
    expect(list.queryByText(/Tableaux d'amortissement/)).not.toBeInTheDocument();
  });

  it('imprime soit le document, soit la liste, et revient au document ensuite', async () => {
    const hidden: [boolean, boolean][] = [];
    const isHidden = (el: HTMLElement) => el.closest(String.raw`.print\:hidden`) !== null;
    const record = () =>
      hidden.push([
        isHidden(screen.getByRole('article')),
        isHidden(screen.getByRole('region', { name: 'Justificatifs à réunir' })),
      ]);
    vi.spyOn(globalThis, 'print').mockImplementation(record);
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole('button', { name: 'Imprimer la liste' }));
    expect(document.title).toBe('Justificatifs à réunir');
    act(() => {
      globalThis.dispatchEvent(new Event('afterprint'));
    });
    record();
    await user.click(screen.getByRole('button', { name: 'Imprimer / PDF' }));
    expect(hidden).toEqual([
      [true, false],
      [false, true],
      [false, true],
    ]);
  });

  it("donne à l'onglet le titre du document puis rétablit le précédent", async () => {
    document.title = 'CashCtrl';
    const { unmount } = await renderPage();
    expect(document.title).toBe('Synthèse financière - test');
    unmount();
    expect(document.title).toBe('CashCtrl');
  });

  it('propose un lien de retour vers les rapports', async () => {
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole('link', { name: /Retour aux rapports/ }));
    expect(await screen.findByText('Page des rapports')).toBeInTheDocument();
  });

  it("affiche l'assurance emprunteur saisie pour un prêt", async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await user.type(screen.getByLabelText('Assurance mensuelle de Prêt auto'), '20');
    expect(doc.getByText(fmtCurrency(20))).toBeInTheDocument();
  });

  it("n'affiche ni n'imprime rien si les comptes ne se chargent pas", async () => {
    server.use(
      http.get('/api/accounts', () =>
        HttpResponse.json({ error: { code: 'common.internal', message: 'x' } }, { status: 500 }),
      ),
    );
    renderWithProviders(<BrokerSummaryPage />);
    expect(await screen.findByText('Impossible de charger la synthèse.')).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimer / PDF' })).toBeDisabled();
  });

  it('signale un compte-prêt sans échéancier, hors du document', async () => {
    server.use(
      http.get('/api/accounts', () =>
        HttpResponse.json([
          ...ACCOUNTS,
          { ...ACCOUNTS[0], id: 99, name: 'Prêt travaux', envelope_type: 'loan' },
        ]),
      ),
    );
    const { doc } = await renderPage();
    expect(screen.getByText(/Échéancier manquant : Prêt travaux/)).toBeInTheDocument();
    expect(doc.queryByText(/Prêt travaux/)).not.toBeInTheDocument();
  });

  it('indique la source des charges et l’année du revenu fiscal de référence', async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    expect(doc.getByText('moyenne sur 12 mois')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Revenu fiscal de référence'), '31000');
    expect(doc.getByText(/^Revenu fiscal de référence :/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Année des revenus'), '2025');
    expect(doc.getByText(/^Revenu fiscal de référence \(revenus 2025\) :/)).toBeInTheDocument();
  });

  it("affiche un message d'erreur quand le chargement échoue", async () => {
    server.use(
      http.get('/api/stats/broker-summary', () =>
        HttpResponse.json({ error: { code: 'common.internal', message: 'x' } }, { status: 500 }),
      ),
    );
    renderWithProviders(<BrokerSummaryPage />);
    expect(await screen.findByText('Impossible de charger la synthèse.')).toBeInTheDocument();
  });
});
