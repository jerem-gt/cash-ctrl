const AMOUNT_RE = /^\d*(?:\.\d*)?$/;

/** Montant positif en cours de saisie, conservé en texte. */
export const isAmountInput = (v: unknown): v is string =>
  typeof v === 'string' && AMOUNT_RE.test(v);

/** Petit entier : enfants à charge, durée en années. */
export const isCountInput = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{0,2}$/.test(v);

/** Montant facultatif : null si le champ est vide, 0 accepté (« aucun apport »). */
export function parseOptionalAmount(raw: string): number | null {
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Objet JSON relu du stockage, ni null ni tableau. */
export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
