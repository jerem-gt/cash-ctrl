import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { InsuranceRevalorisationModal } from '@/features/insurance/components/InsuranceRevalorisationModal';
import { INSURANCE_OPERATIONS, INSURANCE_POSITIONS } from '@/tests/fixtures';
import { renderWithProviders } from '@/tests/helpers/renderWithProviders';
import { server } from '@/tests/msw/server';

const SUPPORT = INSURANCE_POSITIONS[1]; // Amundi MSCI World (UC), value: 1073.55
const ACCOUNT_ID = 10;

function renderModal(onClose = vi.fn()) {
  return renderWithProviders(
    <InsuranceRevalorisationModal accountId={ACCOUNT_ID} support={SUPPORT} onClose={onClose} />,
  );
}

describe('InsuranceRevalorisationModal', () => {
  it('affiche le titre avec le nom du support', () => {
    renderModal();
    expect(screen.getByText(`Revalorisation — ${SUPPORT.name}`)).toBeInTheDocument();
  });

  it('affiche la valeur du support à la date choisie', async () => {
    renderModal();
    expect(await screen.findByText(/1\s*073/)).toBeInTheDocument();
  });

  it('affiche les champs plus/moins-value et date', () => {
    renderModal();
    expect(screen.getByLabelText(/plus\/moins-value/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/date/i)).toBeInTheDocument();
  });

  it(`affiche l'indice "Positif = gain, négatif = perte"`, () => {
    renderModal();
    expect(screen.getByText(/positif = gain, négatif = perte/i)).toBeInTheDocument();
  });

  it('soumet une revalorisation positive et affiche un toast', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderModal(onClose);

    await user.type(screen.getByLabelText(/plus\/moins-value/i), '150');
    await user.click(screen.getByRole('button', { name: /enregistrer/i }));

    await waitFor(() =>
      expect(document.getElementById('toast')?.textContent).toContain('Revalorisation enregistrée'),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('soumet une revalorisation négative (perte)', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderModal(onClose);

    await user.type(screen.getByLabelText(/plus\/moins-value/i), '-80');
    await user.click(screen.getByRole('button', { name: /enregistrer/i }));

    await waitFor(() =>
      expect(document.getElementById('toast')?.textContent).toContain('Revalorisation enregistrée'),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('calcule la plus/moins-value depuis la nouvelle valeur', async () => {
    const user = userEvent.setup();
    renderModal();
    await screen.findByText(/Valeur au/);

    await user.type(screen.getByLabelText(/nouvelle valeur/i), '1100,05');
    expect(screen.getByLabelText(/plus\/moins-value/i)).toHaveValue('26.50');

    await user.clear(screen.getByLabelText(/nouvelle valeur/i));
    await user.type(screen.getByLabelText(/nouvelle valeur/i), '1000');
    expect(screen.getByLabelText(/plus\/moins-value/i)).toHaveValue('-73.55');
  });

  it('recalcule la nouvelle valeur quand la date passe avant une opération', async () => {
    server.use(
      http.get('/api/insurance/:accountId/operations', () =>
        HttpResponse.json([
          { ...INSURANCE_OPERATIONS[0], support_id: SUPPORT.id, amount: 73.55, date: '2026-01-15' },
        ]),
      ),
    );
    const user = userEvent.setup();
    renderModal();
    await screen.findByText(/Valeur au .* : 1\s*073/);
    await user.type(screen.getByLabelText(/plus\/moins-value/i), '50');
    fireEvent.change(document.getElementById('reval-date')!, { target: { value: '2025-12-31' } });
    expect(screen.getByLabelText(/nouvelle valeur/i)).toHaveValue('1050.00');
  });

  it('calcule la nouvelle valeur depuis la plus/moins-value', async () => {
    const user = userEvent.setup();
    renderModal();
    await screen.findByText(/Valeur au/);

    await user.type(screen.getByLabelText(/plus\/moins-value/i), '26.45');
    expect(screen.getByLabelText(/nouvelle valeur/i)).toHaveValue('1100.00');
  });

  it('soumet la plus/moins-value calculée depuis la nouvelle valeur', async () => {
    let body: unknown;
    server.use(
      http.post('/api/insurance/:accountId/revalorisation', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ operation: INSURANCE_OPERATIONS[0] }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderModal();
    await screen.findByText(/Valeur au/);

    await user.type(screen.getByLabelText(/nouvelle valeur/i), '1200');
    await user.click(screen.getByRole('button', { name: /enregistrer/i }));

    await waitFor(() => expect(body).toMatchObject({ support_id: SUPPORT.id, amount: 126.45 }));
  });

  it('désactive le bouton Enregistrer si le montant est vide', () => {
    renderModal();
    expect(screen.getByRole('button', { name: /enregistrer/i })).toBeDisabled();
  });

  it('ferme le modal au clic sur Annuler', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderModal(onClose);

    await user.click(screen.getByRole('button', { name: /annuler/i }));
    expect(onClose).toHaveBeenCalled();
  });

  it("affiche un toast si l'API retourne une erreur", async () => {
    server.use(
      http.post('/api/insurance/:accountId/revalorisation', () =>
        HttpResponse.json({ error: 'Support introuvable' }, { status: 404 }),
      ),
    );
    const user = userEvent.setup();
    renderModal();

    await user.type(screen.getByLabelText(/plus\/moins-value/i), '100');
    await user.click(screen.getByRole('button', { name: /enregistrer/i }));

    await waitFor(() =>
      expect(document.getElementById('toast')?.textContent).toContain('Support introuvable'),
    );
  });
});
