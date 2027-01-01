import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { InsuranceInteretsModal } from '@/features/insurance/components/InsuranceInteretsModal';
import { INSURANCE_OPERATIONS, INSURANCE_POSITIONS } from '@/tests/fixtures';
import { renderWithProviders } from '@/tests/helpers/renderWithProviders';
import { server } from '@/tests/msw/server';

const SUPPORT = INSURANCE_POSITIONS[0]; // Fonds Euro Sécurité, value: 5000
const ACCOUNT_ID = 10;

function renderModal(onClose = vi.fn()) {
  return renderWithProviders(
    <InsuranceInteretsModal accountId={ACCOUNT_ID} support={SUPPORT} onClose={onClose} />,
  );
}

describe('InsuranceInteretsModal', () => {
  it('affiche le titre avec le nom du support', () => {
    renderModal();
    expect(screen.getByText(`Intérêts — ${SUPPORT.name}`)).toBeInTheDocument();
  });

  it('affiche le solde actuel du support', () => {
    renderModal();
    expect(screen.getByText(/Solde actuel/i)).toBeInTheDocument();
  });

  it('affiche les champs montant et date', () => {
    renderModal();
    expect(screen.getByLabelText(/montant des intérêts/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/date/i)).toBeInTheDocument();
  });

  it.each([
    ['le 31/12 précédent en janvier', new Date(2027, 0, 1, 0, 30), '2026-12-31'],
    ["le 31/12 précédent jusqu'au 31 mars", new Date(2027, 2, 31, 23, 30), '2026-12-31'],
    ['la date du jour à partir du 1er avril', new Date(2027, 3, 1, 0, 30), '2027-04-01'],
  ])('propose %s', (_cas, now, expected) => {
    vi.useFakeTimers({ toFake: ['Date'], now });
    renderModal();
    expect(document.getElementById('interets-date')).toHaveValue(expected);
  });

  it('calcule les intérêts depuis la nouvelle valeur', async () => {
    const user = userEvent.setup();
    renderModal();

    await user.type(screen.getByLabelText(/nouvelle valeur/i), '5123,45');
    expect(screen.getByLabelText(/montant des intérêts/i)).toHaveValue('123.45');
  });

  it('calcule la nouvelle valeur depuis les intérêts', async () => {
    const user = userEvent.setup();
    renderModal();

    await user.type(screen.getByLabelText(/montant des intérêts/i), '80');
    expect(screen.getByLabelText(/nouvelle valeur/i)).toHaveValue('5080.00');
  });

  it('soumet les intérêts calculés depuis la nouvelle valeur', async () => {
    let body: unknown;
    server.use(
      http.post('/api/insurance/:accountId/interets', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ operation: INSURANCE_OPERATIONS[0] }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderModal();

    await user.type(screen.getByLabelText(/nouvelle valeur/i), '5123,45');
    await user.click(screen.getByRole('button', { name: /enregistrer/i }));

    await waitFor(() => expect(body).toMatchObject({ support_id: SUPPORT.id, amount: 123.45 }));
  });

  it('désactive le bouton Enregistrer si la nouvelle valeur est inférieure au solde', async () => {
    const user = userEvent.setup();
    renderModal();

    await user.type(screen.getByLabelText(/nouvelle valeur/i), '4900');
    expect(screen.getByLabelText(/montant des intérêts/i)).toHaveValue('-100.00');
    expect(screen.getByRole('button', { name: /enregistrer/i })).toBeDisabled();
  });

  it('désactive le bouton Enregistrer si le montant est vide', () => {
    renderModal();
    expect(screen.getByRole('button', { name: /enregistrer/i })).toBeDisabled();
  });

  it('soumet le formulaire et affiche le toast de succès', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderModal(onClose);

    await user.type(screen.getByLabelText(/montant des intérêts/i), '250');
    await user.click(screen.getByRole('button', { name: /enregistrer/i }));

    await waitFor(() =>
      expect(document.getElementById('toast')?.textContent).toContain('Intérêts enregistrés'),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('appelle onClose au clic sur Annuler', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderModal(onClose);

    await user.click(screen.getByRole('button', { name: /annuler/i }));
    expect(onClose).toHaveBeenCalled();
  });

  it("affiche un toast d'erreur si l'API échoue", async () => {
    server.use(
      http.post('/api/insurance/:accountId/interets', () =>
        HttpResponse.json(
          { error: { code: 'common.internal', message: 'Erreur serveur' } },
          { status: 500 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderModal();

    await user.type(screen.getByLabelText(/montant des intérêts/i), '100');
    await user.click(screen.getByRole('button', { name: /enregistrer/i }));

    await waitFor(() => expect(document.getElementById('toast')?.textContent).toBeTruthy());
  });
});
