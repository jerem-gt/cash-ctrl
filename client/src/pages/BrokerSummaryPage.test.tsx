import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Toast } from '@/components/ui';
import { loadSaves, storeSave } from '@/features/broker-summary/lib/saves';
import { DEFAULT_SETTINGS, saveSettings } from '@/features/broker-summary/lib/settings';
import { fmt as formatWhole, fmtCurrency as formatCurrency } from '@/lib/format';
import { ACCOUNTS, BROKER_SUMMARY, INVESTMENT_ACCOUNT, ME } from '@/tests/fixtures';
import { renderWithProviders } from '@/tests/helpers/renderWithProviders';
import { server } from '@/tests/msw/server';

import BrokerSummaryPage from './BrokerSummaryPage';

// Testing Library normalise les espaces insécables du DOM.
const fmtCurrency = (n: number) => formatCurrency(n).replaceAll(/\s/g, ' ');
const fmt = (n: number) => formatWhole(n).replaceAll(/\s/g, ' ');

const STORAGE_KEY = `cashctrl.brokerSummary.${ME.id}`;

// Les rubriques fermées restent montées : leurs cases se ciblent avec `hidden: true`.
async function renderPage() {
  const view = renderWithProviders(
    <>
      <Routes>
        <Route path="/reports/summary" element={<BrokerSummaryPage />} />
        <Route path="/reports" element={<p>Page des rapports</p>} />
      </Routes>
      <Toast />
    </>,
    { initialEntries: ['/reports/summary'] },
  );
  const doc = await screen.findByRole('article', { name: 'Synthèse financière' });
  await screen.findByRole('checkbox', { name: 'Retenir Salaire', hidden: true });
  return { ...view, doc: within(doc) };
}

/** Ouvre la rubrique du champ : un champ replié ne reçoit pas le focus. */
async function openField(user: UserEvent, label: string) {
  const field = screen.getByLabelText(label);
  const panel = field.closest('[hidden]');
  if (panel !== null) {
    const header = document.querySelector(`[aria-controls="${panel.id}"]`);
    await user.click(header as HTMLElement);
  }
  return field;
}

/** Cellules « Aujourd'hui » puis « Après l'achat » d'une ligne du tableau. */
function cells(doc: ReturnType<typeof within>, label: string) {
  const row = doc.getByRole('rowheader', { name: label }).closest('tr');
  return within(row as HTMLElement)
    .getAllByRole('cell')
    .map((cell) => cell.textContent.replaceAll(/\s/g, ' '));
}

/** Colle la valeur d'un coup : la taper redessinerait le document à chaque lettre. */
async function fill(user: UserEvent, label: string, value: string) {
  await user.click(await openField(user, label));
  await user.paste(value);
}

describe('BrokerSummaryPage', () => {
  it("affiche le nom d'utilisateur par défaut, les prêts en cours et les sections vides", async () => {
    const { doc } = await renderPage();
    expect(doc.getByRole('heading', { name: 'test' })).toBeInTheDocument();
    expect(doc.getByText(/arrêtée au/)).toBeInTheDocument();
    expect(doc.getByText('Aucun revenu retenu.')).toBeInTheDocument();
    expect(doc.getByText(/Prêt auto/)).toBeInTheDocument();
    expect(doc.getAllByText(fmtCurrency(5000)).length).toBeGreaterThan(0);
    expect(doc.getByText(/Ne remplace pas|ne remplace pas les justificatifs/)).toBeInTheDocument();
    expect(screen.getByText(/rien n'est envoyé au serveur/)).toBeInTheDocument();
  });

  it("affiche le nom saisi à la place du nom d'utilisateur", async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await fill(user, 'Nom affiché', 'Alex Martin');
    expect(doc.getByRole('heading', { name: 'Alex Martin' })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}').name).toBe('Alex Martin');
  });

  it("retient le loyer d'office, puis respecte le choix de l'utilisateur", async () => {
    const user = userEvent.setup();
    const { doc, unmount } = await renderPage();
    const rent = () => screen.getByRole('checkbox', { name: 'Retenir Loyer', hidden: true });
    expect(rent()).toBeChecked();
    expect(
      screen.getByRole('checkbox', { name: "Loyer s'arrête avec le projet", hidden: true }),
    ).toBeChecked();
    expect(
      screen.getByRole('checkbox', { name: 'Retenir Supermarché', hidden: true }),
    ).not.toBeChecked();

    await user.click(rent());
    expect(doc.getByText('Aucune charge retenue.')).toBeInTheDocument();

    unmount();
    await renderPage();
    expect(rent()).not.toBeChecked();
  });

  it('retient un revenu avec sa source « encaissé, moyenne sur N mois »', async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await user.click(screen.getByRole('checkbox', { name: 'Retenir Salaire', hidden: true }));
    expect(doc.getByText('encaissé après impôt, moyenne sur 12 mois')).toBeInTheDocument();
    expect(doc.getAllByText(fmtCurrency(3000)).length).toBeGreaterThan(0);
  });

  it('le bulletin de paie remplace les sous-catégories marquées salaire', async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await user.click(screen.getByRole('checkbox', { name: 'Retenir Salaire', hidden: true }));
    await fill(user, 'Net mensuel avant impôt', '2500');

    expect(doc.getByText('bulletin de paie')).toBeInTheDocument();
    expect(doc.queryByText(/encaissé après impôt/)).not.toBeInTheDocument();
    expect(doc.getAllByText(fmtCurrency(2500)).length).toBeGreaterThan(0);
    expect(doc.queryByText(fmtCurrency(3000))).not.toBeInTheDocument();
  });

  it("ne propose le remplacement que si un bulletin est saisi, coché d'office pour le salaire", async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    const replaced = () =>
      screen.queryByRole('checkbox', { name: /est remplacé par la saisie/, hidden: true });
    await user.click(screen.getByRole('checkbox', { name: 'Retenir Salaire', hidden: true }));
    expect(replaced()).not.toBeInTheDocument();

    await fill(user, 'Net mensuel avant impôt', '2500');
    expect(replaced()).toBeChecked();
    expect(screen.getByText('Remplacé par le bulletin')).toBeInTheDocument();

    await user.click(replaced()!);
    expect(doc.getAllByText(fmtCurrency(5500)).length).toBeGreaterThan(0);
  });

  it('ajoute le variable annuel sur sa propre ligne', async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await fill(user, 'Net mensuel avant impôt', '2500');
    await fill(user, 'Variable annuel brut', '7500');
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
    await user.click(screen.getByRole('checkbox', { name: 'Retenir Salaire', hidden: true }));
    await fill(user, 'Salaires déclarés', '30000');
    expect(screen.getByText("Remplacé par l'avis")).toBeInTheDocument();

    await fill(user, 'Variable annuel brut', '7500');
    expect(screen.getByText(/Variable non compté/)).toBeInTheDocument();
    await fill(user, 'Net mensuel avant impôt', '2500');
    expect(screen.queryByText(/Variable non compté/)).not.toBeInTheDocument();
  });

  it("montre à part un revenu versé sur l'épargne salariale", async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await user.click(screen.getByRole('checkbox', { name: 'Retenir Intérêts', hidden: true }));
    await user.click(
      screen.getByRole('checkbox', {
        name: "Intérêts est versé sur l'épargne salariale",
        hidden: true,
      }),
    );
    expect(doc.getByText(/Non compté dans les revenus : Intérêts, 120,00 € par an/)).toBeVisible();
    expect(doc.getByText('Aucun revenu retenu.')).toBeInTheDocument();
  });

  it("avertit d'un double compte possible", async () => {
    const user = userEvent.setup();
    await renderPage();
    await fill(user, 'Net mensuel avant impôt', '2500');
    await user.click(screen.getByRole('checkbox', { name: 'Retenir Intérêts', hidden: true }));
    expect(screen.getByText(/Votre salaire risque d'être compté deux fois/)).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Retenir Salaire', hidden: true }));
    expect(screen.queryByText(/compté deux fois/)).not.toBeInTheDocument();
  });

  it("n'inclut pas dans le taux une charge marquée « s'arrête avec le projet »", async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await user.click(screen.getByRole('checkbox', { name: 'Retenir Salaire', hidden: true }));
    expect(doc.getByText(/s'arrête avec le projet/)).toBeInTheDocument();
    // 250 / 3000
    expect(doc.getByText('8,33 %')).toBeInTheDocument();

    await user.click(
      screen.getByRole('checkbox', { name: "Loyer s'arrête avec le projet", hidden: true }),
    );
    // (250 + 1000) / 3000
    expect(doc.getByText('41,67 %')).toBeInTheDocument();
  });

  it('affiche « — » pour le taux quand les revenus sont nuls', async () => {
    const { doc } = await renderPage();
    expect(cells(doc, "Taux d'endettement")).toEqual(['—']);
  });

  it("exclut un compte d'épargne du document et mémorise l'exclusion", async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    expect(doc.getByText('Livret A')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Inclure Livret A', hidden: true }));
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
    await screen.findByRole('checkbox', { name: 'Inclure PEE', hidden: true });
    expect(doc.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual([
      'Disponible',
      "Débloquable pour l'achat",
      'Bloquée',
    ]);
    expect(screen.getByLabelText('Disponibilité de PEE')).toHaveDisplayValue(
      "Débloquable pour l'achat (type)",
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
    await user.selectOptions(select, 'Disponible (type)');
    expect(stored()).toEqual({});
    expect(select).toHaveValue('');
  });

  it('calcule le patrimoine net : épargne moins capital restant dû', async () => {
    const { doc } = await renderPage();
    // 1500 + 500 + 6073,55 − 5000
    expect(doc.getByText('Patrimoine net').nextSibling).toHaveTextContent(fmt(3073.55));
  });

  it('rend le texte libre comme du texte, sans HTML', async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await fill(user, 'Texte libre', '<b>gras</b>');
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
    await fill(user, 'Nom affiché', 'Alex');
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Effacer les réglages' }));
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Confirmer' }));

    await waitFor(() => expect(localStorage.getItem(STORAGE_KEY)).toBeNull());
    expect(screen.getByLabelText('Nom affiché')).toHaveValue('');
    expect(doc.getByRole('heading', { name: 'test' })).toBeInTheDocument();
  });

  it("n'efface rien si la confirmation est annulée", async () => {
    const user = userEvent.setup();
    await renderPage();
    await fill(user, 'Nom affiché', 'Alex');
    await user.click(screen.getByRole('button', { name: 'Effacer les réglages' }));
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
      'Situation actuelle',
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
    await fill(user, 'Assurance mensuelle de Prêt auto', '20');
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

    await fill(user, 'Revenu fiscal de référence', '31000');
    // En phrase sur la page 1, puis avec le détail des revenus.
    expect(doc.getAllByText(/^Revenu fiscal de référence :/)).toHaveLength(2);
    await fill(user, 'Année des revenus', '2025');
    expect(doc.getAllByText(/^Revenu fiscal de référence \(revenus 2025\) :/)).toHaveLength(2);
  });

  it('ouvre une seule rubrique à la fois et résume les autres', async () => {
    const user = userEvent.setup();
    await renderPage();
    const header = (name: RegExp) => screen.getByRole('button', { name });
    expect(header(/^Situation/)).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Profession')).toBeVisible();
    expect(screen.getByLabelText('Prix du bien')).not.toBeVisible();

    await user.click(header(/^Projet/));
    expect(header(/^Situation/)).toHaveAttribute('aria-expanded', 'false');
    await user.selectOptions(screen.getByLabelText("Type d'achat"), 'Résidence principale');
    await fill(user, 'Prix du bien', '200000');
    expect(header(/^Projet/)).toHaveTextContent(
      `Projet Résidence principale · ${fmtCurrency(200000)}`,
    );

    await user.click(header(/^Projet/));
    expect(screen.getByLabelText('Prix du bien')).not.toBeVisible();
  });

  it("résume la situation dans l'en-tête, sans date de naissance ni séparateur orphelin", async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    expect(doc.queryByText(/enfant/)).not.toBeInTheDocument();

    await fill(user, 'Date de naissance', '1990-01-15');
    await fill(user, 'Téléphone', '0600000000');
    await fill(user, 'E-mail', 'alex@example.org');
    await user.selectOptions(screen.getByLabelText('Situation familiale'), 'Célibataire');
    await user.type(await openField(user, 'Enfants à charge'), '0x');
    await fill(user, 'Profession', 'Comptable');
    await fill(user, 'Employeur', 'ACME');
    await user.selectOptions(screen.getByLabelText('Contrat'), 'CDI');
    await fill(user, 'En poste depuis le', '2021-03-01');
    await user.click(screen.getByRole('checkbox', { name: 'Primo-accédant' }));

    expect(
      doc.getByText(
        /^\d{2} ans · Célibataire · primo-accédant · Comptable · CDI depuis mars 2021$/,
      ),
    ).toBeInTheDocument();
    expect(doc.getByText('ACME')).toBeInTheDocument();
    expect(doc.queryByText(/1990/)).not.toBeInTheDocument();
    expect(doc.getByText('06 00 00 00 00')).toBeInTheDocument();
    expect(doc.getByText('alex@example.org')).toBeInTheDocument();
  });

  it("n'imprime pas une date d'embauche future et la nomme sans contrat", async () => {
    const stored = (jobSince: string) =>
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ jobSince }));
    stored('2099-03-01');
    const first = await renderPage();
    expect(first.doc.queryByText(/2099/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Situation Rempli en partie/ })).toBeInTheDocument();
    first.unmount();

    stored('2021-03-01');
    const { doc } = await renderPage();
    expect(doc.getByText('En poste depuis mars 2021')).toBeInTheDocument();
  });

  it("affiche le plan de financement et ses totaux, et alerte si l'apport dépasse l'épargne", async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    const plan = () => doc.queryByRole('heading', { name: 'Plan de financement' });
    await fill(user, 'Prix du bien', '200000');
    await fill(user, 'Frais de notaire', '15000');
    // Sans apport : le coût seul, sans financement ni colonne « après l'achat ».
    expect(plan()).toBeInTheDocument();
    expect(doc.getByRole('heading', { name: 'Coût du projet' })).toBeInTheDocument();
    expect(doc.queryByRole('heading', { name: 'Financé par' })).not.toBeInTheDocument();
    expect(doc.queryByText(/^Prêt \d/)).not.toBeInTheDocument();
    expect(doc.queryByRole('columnheader', { name: "Après l'achat" })).not.toBeInTheDocument();
    await fill(user, 'Apport', '5000');
    await fill(user, "Origine de l'apport", 'PEL');
    await fill(user, 'Durée souhaitée (années)', '25');
    expect(plan()).toBeInTheDocument();
    expect(doc.getByText('Apport · PEL').nextSibling).toHaveTextContent(fmt(5000));
    expect(doc.getByText('Prêt · 25 ans').nextSibling).toHaveTextContent(fmt(210000));
    // Coût du projet, puis apport et prêt.
    expect(doc.getAllByText(fmt(215000))).toHaveLength(2);
    expect(doc.getByText('Apport 2 %')).toBeInTheDocument();
    expect(doc.getByText('Prêt 98 %')).toBeInTheDocument();
    // Sans taux : ni mensualité, ni endettement, ni reste à vivre après ; 8073,55 − 5000 reste.
    expect(cells(doc, "Taux d'endettement")).toEqual(['—', '—']);
    expect(cells(doc, 'Mensualités, assurances et charges retenues')[1]).toBe('—');
    expect(cells(doc, 'Reste à vivre')[1]).toBe('—');
    expect(cells(doc, 'Épargne totale')).toEqual([fmt(8073.55), fmt(3073.55)]);
    expect(screen.queryByText(/L'apport dépasse/)).not.toBeInTheDocument();

    await fill(user, 'Apport', '0');
    expect(screen.getByText(/L'apport dépasse de/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Projet.*À vérifier$/ })).toBeInTheDocument();
  });

  it('plafonne au coût du projet un apport qui le dépasse', async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await fill(user, 'Prix du bien', '5000');
    await fill(user, 'Apport', '8000');
    expect(doc.getByText('Apport').nextSibling).toHaveTextContent(fmt(5000));
    // Coût et ligne « Prix », apport retenu et « Financé par » : jamais 8000.
    expect(doc.getAllByText(fmt(5000))).toHaveLength(4);
    expect(doc.queryByText(fmt(8000))).not.toBeInTheDocument();
    expect(doc.getByText('Apport 100 %')).toBeInTheDocument();
    expect(cells(doc, 'Épargne totale')).toEqual([fmt(8073.55), fmt(3073.55)]);
  });

  it('garde le descriptif du projet quand le prix manque', async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    const plan = () => doc.queryByRole('heading', { name: 'Plan de financement' });
    await fill(user, 'Apport', '8000');
    expect(plan()).not.toBeInTheDocument();
    await fill(user, 'Secteur', 'Lyon 3e');
    expect(plan()).toBeInTheDocument();
    expect(doc.getByText('Lyon 3e')).toBeInTheDocument();
    expect(doc.queryByRole('heading', { name: 'Coût du projet' })).not.toBeInTheDocument();
  });

  it('ne retire la prime de la phrase mensuelle que si le variable est cité par année', async () => {
    const bonus = { ...BROKER_SUMMARY.income[1], subcategory: 'Prime', total: 2400 };
    server.use(
      http.get('/api/stats/broker-summary', () =>
        HttpResponse.json({ ...BROKER_SUMMARY, income: [BROKER_SUMMARY.income[0], bonus] }),
      ),
    );
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await user.click(screen.getByRole('checkbox', { name: 'Retenir Prime', hidden: true }));
    const sentence = () => doc.getByText(/^Revenus mensuels retenus/);
    expect(sentence()).toHaveTextContent(`Prime ${fmt(200)}`);

    await fill(user, `Variable brut ${new Date().getFullYear()}`, '3000');
    expect(doc.queryByText(/^Revenus mensuels retenus.*Prime/)).not.toBeInTheDocument();
    expect(doc.getByText(/Variable brut, par année de versement/)).toBeInTheDocument();
  });

  it("affiche les charges qui s'arrêtent, le reste à vivre et la mensualité possible", async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    expect(cells(doc, 'Reste à vivre')).toEqual(['—']);
    await fill(user, 'Net mensuel avant impôt', '2500');
    expect(cells(doc, "Loyer et charges qui s'arrêtent avec l'achat")).toEqual([fmt(1000)]);
    expect(cells(doc, 'Reste à vivre')).toEqual([fmt(1250)]);
    // 2500 × 35 % − 250
    expect(
      doc.getByText("Mensualité possible à 35 % d'endettement, assurance comprise").nextSibling,
    ).toHaveTextContent(fmt(625));

    await user.click(screen.getByRole('checkbox', { name: 'Retenir Supermarché', hidden: true }));
    await user.click(
      screen.getByRole('checkbox', { name: "Supermarché s'arrête avec le projet", hidden: true }),
    );
    await user.click(
      screen.getByRole('checkbox', { name: "Loyer s'arrête avec le projet", hidden: true }),
    );
    // Le loyer conservé rejoint les charges et n'est plus nommé.
    expect(cells(doc, "Charges qui s'arrêtent avec l'achat")).toEqual([fmt(500)]);
    expect(cells(doc, 'Mensualités, assurances et charges retenues')).toEqual([fmt(1250)]);
  });

  it('replie une longue liste de charges sans cacher une ligne retenue', async () => {
    const line = (n: number) => ({
      ...BROKER_SUMMARY.expense[1],
      subcategory_id: 100 + n,
      subcategory: `Poste ${n}`,
    });
    server.use(
      http.get('/api/stats/broker-summary', () =>
        HttpResponse.json({
          ...BROKER_SUMMARY,
          expense: Array.from({ length: 9 }, (_, i) => line(i + 1)),
        }),
      ),
    );
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ expenseLines: [108] }));
    const user = userEvent.setup();
    await renderPage();
    const item = (n: number) =>
      screen.queryByRole('checkbox', { name: `Retenir Poste ${n}`, hidden: true });
    expect(item(5)).toBeInTheDocument();
    expect(item(6)).not.toBeInTheDocument();
    expect(item(8)).toBeChecked();

    await user.click(screen.getByRole('button', { name: /^Charges et crédits/ }));
    await user.click(screen.getByRole('button', { name: 'Afficher les 3 autres lignes' }));
    expect(item(6)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Réduire la liste' }));
    expect(item(6)).not.toBeInTheDocument();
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

describe('BrokerSummaryPage — sauvegardes', () => {
  afterEach(() => vi.restoreAllMocks());

  const toast = () => document.getElementById('toast');
  const refuseWrites = () =>
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('plein', 'QuotaExceededError');
    });

  async function openSaves(user: UserEvent) {
    await user.click(screen.getByRole('button', { name: 'Sauvegardes' }));
    return within(await screen.findByRole('dialog', { name: 'Sauvegardes' }));
  }
  const storeMaison = () =>
    storeSave(ME.id, 'Maison', {
      ...DEFAULT_SETTINGS,
      name: 'Camille',
      projectPrice: '240000',
    });
  const saveNames = () => loadSaves(ME.id).map((s) => s.name);

  it('affiche les limites, propose le projet comme nom et enregistre la saisie', async () => {
    const user = userEvent.setup();
    await renderPage();
    await fill(user, 'Prix du bien', '280000');
    const dialog = await openSaves(user);
    expect(dialog.getByText(/uniquement dans ce navigateur/)).toBeInTheDocument();
    expect(dialog.getByText('Aucune sauvegarde.')).toBeInTheDocument();
    const nameField = dialog.getByLabelText('Nom de la sauvegarde');
    expect((nameField as HTMLInputElement).value).toContain('280');
    await user.clear(nameField);
    expect(dialog.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    await user.type(nameField, 'Appartement');
    await user.click(dialog.getByRole('button', { name: 'Enregistrer' }));
    expect(dialog.getByRole('button', { name: 'Charger Appartement' })).toBeInTheDocument();
    expect(toast()).toHaveTextContent('« Appartement » enregistrée');
    expect(loadSaves(ME.id)[0]).toMatchObject({
      name: 'Appartement',
      settings: { projectPrice: '280000' },
    });
  });

  it('demande confirmation avant de remplacer une sauvegarde du même nom', async () => {
    storeMaison();
    const user = userEvent.setup();
    await renderPage();
    await fill(user, 'Prix du bien', '300000');
    const dialog = await openSaves(user);
    const nameField = dialog.getByLabelText('Nom de la sauvegarde');
    await user.clear(nameField);
    await user.type(nameField, 'maison');
    await user.click(dialog.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Remplacer la sauvegarde ?')).toBeInTheDocument();
    expect(loadSaves(ME.id)[0].settings.projectPrice).toBe('240000');
    await user.click(screen.getByRole('button', { name: 'Confirmer' }));
    expect(saveNames()).toEqual(['maison']);
    expect(loadSaves(ME.id)[0].settings.projectPrice).toBe('300000');
  });

  it('charge directement quand rien ne serait perdu, et propose ensuite le même nom', async () => {
    storeMaison();
    const user = userEvent.setup();
    const { doc, ...view } = await renderPage();
    const dialog = await openSaves(user);
    await user.click(dialog.getByRole('button', { name: 'Charger Maison' }));
    expect(await doc.findByRole('heading', { name: 'Camille' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(toast()).toHaveTextContent('« Maison » chargée');
    expect(localStorage.getItem(STORAGE_KEY)).toContain('240000');
    view.unmount();
    await renderPage();
    const reopened = await openSaves(user);
    expect(reopened.getByLabelText('Nom de la sauvegarde')).toHaveValue('Maison');
  });

  it('demande confirmation avant de charger par-dessus une saisie non sauvegardée', async () => {
    storeMaison();
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await fill(user, 'Nom affiché', 'Alex');
    const dialog = await openSaves(user);
    await user.click(dialog.getByRole('button', { name: 'Charger Maison' }));
    expect(await screen.findByText('Charger sans enregistrer ?')).toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toContain('Alex');
    await user.click(screen.getByRole('button', { name: 'Confirmer' }));
    expect(await doc.findByRole('heading', { name: 'Camille' })).toBeInTheDocument();
  });

  it('supprime une sauvegarde après confirmation, sans toucher à la saisie', async () => {
    storeMaison();
    const user = userEvent.setup();
    await renderPage();
    await fill(user, 'Nom affiché', 'Alex');
    const dialog = await openSaves(user);
    await user.click(dialog.getByRole('button', { name: 'Supprimer Maison' }));
    expect(saveNames()).toEqual(['Maison']);
    await user.click(await screen.findByRole('button', { name: 'Confirmer' }));
    expect(saveNames()).toEqual([]);
    expect(screen.getByLabelText('Nom affiché')).toHaveValue('Alex');
  });

  it('voit une sauvegarde du même nom créée entre-temps dans un autre onglet', async () => {
    const user = userEvent.setup();
    await renderPage();
    const dialog = await openSaves(user);
    storeMaison();
    await user.type(dialog.getByLabelText('Nom de la sauvegarde'), 'Maison');
    await user.click(dialog.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Remplacer la sauvegarde ?')).toBeInTheDocument();
    expect(loadSaves(ME.id)[0].settings.name).toBe('Camille');
  });

  it("signale l'échec d'un enregistrement puis d'une suppression", async () => {
    storeMaison();
    const user = userEvent.setup();
    await renderPage();
    const dialog = await openSaves(user);
    refuseWrites();
    await user.type(dialog.getByLabelText('Nom de la sauvegarde'), 'Appartement');
    await user.click(dialog.getByRole('button', { name: 'Enregistrer' }));
    expect(toast()).toHaveTextContent(/stockage du navigateur est plein ou bloqué/);
    expect(dialog.queryByText('Appartement')).not.toBeInTheDocument();

    await user.click(dialog.getByRole('button', { name: 'Supprimer Maison' }));
    await user.click(await screen.findByRole('button', { name: 'Confirmer' }));
    expect(dialog.getByText('Maison')).toBeInTheDocument();
  });

  it("avertit tant que la saisie en cours n'est pas conservée", async () => {
    const user = userEvent.setup();
    await renderPage();
    const write = refuseWrites();
    await fill(user, 'Nom affiché', 'A');
    expect(screen.getByText(/ne peut pas être conservée/)).toBeInTheDocument();
    write.mockRestore();
    await fill(user, 'Nom affiché', 'l');
    expect(screen.queryByText(/ne peut pas être conservée/)).not.toBeInTheDocument();
  });

  it('garde les sauvegardes quand la saisie est effacée', async () => {
    storeMaison();
    const user = userEvent.setup();
    await renderPage();
    await fill(user, 'Nom affiché', 'Alex');
    await user.click(screen.getByRole('button', { name: 'Effacer les réglages' }));
    await user.click(await screen.findByRole('button', { name: 'Confirmer' }));
    await waitFor(() => expect(localStorage.getItem(STORAGE_KEY)).toBeNull());
    expect(saveNames()).toEqual(['Maison']);
  });
});

describe('dossier complété', () => {
  const PLAN = { ...BROKER_SUMMARY.income[1], subcategory_id: 9, subcategory: 'Participation' };
  const year = String(new Date().getFullYear());

  it("montre la description du projet, l'expérience et la banque principale", async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await fill(user, 'Dans le métier depuis', String(Number(year) - 18));
    await user.selectOptions(screen.getByLabelText('Banque principale'), ACCOUNTS[0].bank);
    await fill(user, 'Secteur', 'Lyon 3e');
    await fill(user, 'Surface (m²)', '65');
    await fill(user, 'Prix minimum', '250000');
    await fill(user, 'Prix du bien', '300000');
    await fill(user, "Origine de l'apport", 'PEL');
    await fill(user, 'Calendrier', 'début 2027');
    await fill(user, 'Apport', '30000');

    expect(doc.getByText('Lyon 3e · 65 m² · début 2027')).toBeInTheDocument();
    expect(
      doc.getByText(`18 ans d'expérience · banque principale : ${ACCOUNTS[0].bank}`),
    ).toBeInTheDocument();
    expect(doc.getByText('Prix du bien').nextSibling).toHaveTextContent(
      `${fmt(250000)} à ${fmt(300000)}`,
    );
  });

  it('avertit quand le prix minimum ne forme pas une fourchette', async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await fill(user, 'Prix du bien', '200000');
    await fill(user, 'Prix minimum', '250000');
    expect(screen.getByText(/prix minimum n'est pas imprimé/)).toBeInTheDocument();
    await fill(user, 'Apport', '1000');
    expect(doc.getByText('Prix du bien').nextSibling?.textContent).not.toContain('à');
  });

  it("explique l'absence de mensualité sans le variable avec un avis d'imposition", async () => {
    const user = userEvent.setup();
    await renderPage();
    await fill(user, 'Salaires déclarés', '36000');
    expect(screen.getByText(/si le variable est connu à part/)).toBeInTheDocument();
    await fill(user, 'Net mensuel avant impôt', '3000');
    await fill(user, 'Variable annuel brut', '6000');
    expect(screen.queryByText(/si le variable est connu à part/)).not.toBeInTheDocument();
  });

  it('ajoute la mensualité sans le variable et, sur demande, la capacité d’épargne', async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    await fill(user, 'Net mensuel avant impôt', '3000');
    expect(doc.queryByText('Même calcul sans le variable')).not.toBeInTheDocument();
    await fill(user, 'Variable annuel brut', '6000');
    expect(doc.getByText('Même calcul sans le variable').nextSibling).toHaveTextContent(fmt(800));

    expect(doc.queryByText(/Capacité d'épargne/)).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('checkbox', { name: /Montrer ma capacité d'épargne/, hidden: true }),
    );
    expect(doc.getByText(/Capacité d'épargne/).nextSibling).toHaveTextContent(fmt(1260));
  });

  it('reprend la participation des transactions et laisse la saisie la remplacer', async () => {
    server.use(
      http.get('/api/stats/broker-summary', () =>
        HttpResponse.json({
          ...BROKER_SUMMARY,
          income: [...BROKER_SUMMARY.income, PLAN],
          income_history: [
            { subcategory_id: 9, subcategory: 'Participation', year, total: 1500.1 },
            { subcategory_id: 9, subcategory: 'Participation', year, total: 0.2 },
          ],
        }),
      ),
    );
    const user = userEvent.setup();
    const { doc } = await renderPage();
    expect(
      doc.queryByText('Variable et épargne salariale par année de versement'),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Retenir Participation', hidden: true }));
    const table = () =>
      within(
        doc.getByRole('table', { name: 'Variable et épargne salariale par année de versement' }),
      );
    expect(table().getByText('1 500 €')).toBeInTheDocument();
    expect(screen.getByLabelText(`Participation et intéressement ${year}`)).toHaveAttribute(
      'placeholder',
      '1\u00A0500,30',
    );
    expect(table().queryByText('Variable brut')).not.toBeInTheDocument();

    await fill(user, `Participation et intéressement ${year}`, '1700');
    await fill(user, `Variable brut ${year}`, '7000');
    expect(table().getByText('1 700 €')).toBeInTheDocument();
    expect(table().getByText('7 000 €')).toBeInTheDocument();
  });

  it("compare la mensualité, l'endettement, le reste à vivre et l'épargne après l'achat", async () => {
    const user = userEvent.setup();
    const { doc } = await renderPage();
    const entries = {
      'Surface minimum (m²)': '50',
      'Surface (m²)': '70',
      'Prix du bien': '130000',
      'Frais de notaire': '10000',
      Apport: '20000',
      'Durée souhaitée (années)': '20',
      'Net mensuel avant impôt': '3000',
      'Taux envisagé (%)': '0',
    };
    for (const [label, value] of Object.entries(entries)) await fill(user, label, value);
    expect(doc.getByText('50 à 70 m²')).toBeInTheDocument();
    // 120 000 € sur 240 mois ; 250 € d'échéance en cours, loyer de 1 000 € qui s'arrête.
    expect(cells(doc, 'Mensualités, assurances et charges retenues')).toEqual([
      fmt(250),
      `${fmt(750)}dont nouveau prêt ${fmt(500)}, hors assurance`,
    ]);
    expect(cells(doc, "Taux d'endettement")).toEqual(['8,33 %', '25 %']);
    expect(cells(doc, 'Reste à vivre')).toEqual([fmt(1750), fmt(2250)]);
    expect(cells(doc, "Loyer et charges qui s'arrêtent avec l'achat")).toEqual([fmt(1000), '—']);
    // 8073,55 − 20 000
    expect(cells(doc, 'Épargne totale')[1]).toBe(fmt(-11926.45));

    await fill(user, "Taux d'assurance (%)", '0.3');
    expect(doc.getByText(/^Prêt · 20 ans à 0\s%, assurance 0,3\s%$/)).toBeInTheDocument();
    expect(cells(doc, 'Mensualités, assurances et charges retenues')[1]).toBe(
      `${fmt(780)}dont nouveau prêt ${fmt(530)}`,
    );
    expect(screen.getByLabelText("Taux d'assurance (%)")).toHaveAccessibleDescription(/^Taux/);
  });

  it('mentionne une année au prorata et sa raison', async () => {
    saveSettings(ME.id, { ...DEFAULT_SETTINGS, jobSince: `${year}-01-01` });
    const user = userEvent.setup();
    const { doc } = await renderPage();
    const name = `Année ${year} au prorata`;
    expect(screen.queryByRole('checkbox', { name })).not.toBeInTheDocument();
    await fill(user, `Variable brut ${year}`, '3250');
    await user.click(screen.getByRole('checkbox', { name }));
    expect(doc.getByText('(prorata)')).toBeInTheDocument();
    // Sous le tableau de la page 2 et dans la phrase de la page 1.
    expect(
      doc.getAllByText(`Prorata : période travaillée incomplète, arrivée en janvier ${year}.`),
    ).toHaveLength(2);
    expect(doc.getByText(/Variable brut, par année de versement/)).toHaveTextContent(
      `${fmt(3250)} en ${year} (prorata).`,
    );
    await user.click(screen.getByRole('checkbox', { name }));
    expect(doc.queryByText('(prorata)')).not.toBeInTheDocument();
    expect(doc.queryByText(/période travaillée/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name }));
    await fill(user, `Participation et intéressement ${year}`, '900');
    await user.clear(screen.getByLabelText(`Variable brut ${year}`));
    expect(screen.getByRole('checkbox', { name })).toBeChecked();
    expect(
      doc.getByRole('columnheader', { name: new RegExp(`^${year}\\s*\\(prorata\\)$`) }),
    ).toBeInTheDocument();

    await user.clear(screen.getByLabelText(`Participation et intéressement ${year}`));
    await fill(user, `Variable brut ${year}`, '3000');
    expect(screen.getByRole('checkbox', { name })).not.toBeChecked();
  });

  it("affiche l'ouverture et le taux d'un PEL, et garde pour soi la note sur le PER", async () => {
    server.use(
      http.get('/api/accounts', () =>
        HttpResponse.json([
          { ...ACCOUNTS[0], id: 41, name: 'PEL', opening_date: '2015-03-10' },
          { ...ACCOUNTS[0], id: 42, name: 'PER Linxea', availability: 'home_purchase' },
        ]),
      ),
    );
    const user = userEvent.setup();
    const { doc } = await renderPage();
    expect(doc.getByText(/ouvert en mars 2015$/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Taux de PER Linxea')).not.toBeInTheDocument();
    await fill(user, 'Taux de PEL', '2.5');
    expect(doc.getByText(/ouvert en mars 2015, taux de 2,5\s%$/)).toBeInTheDocument();
    expect(screen.getByText(/versements d'un PER déduits/)).toBeInTheDocument();
    expect(doc.queryByText(/versements d'un PER/)).not.toBeInTheDocument();
  });
});
