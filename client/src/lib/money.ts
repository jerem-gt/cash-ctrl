/** Euros → centimes entiers (évite les écarts flottants). */
export const toCents = (euros: number): number => Math.round(euros * 100);

/** Centimes → euros. */
export const toEuros = (cents: number): number => cents / 100;

/** Somme de deux montants en euros, au centime près. */
export const addEuros = (a: number, b: number): number => toEuros(toCents(a) + toCents(b));

/** Montant saisi + décalage en euros, formaté à 2 décimales ; '' si la saisie n'est pas un nombre. */
export function offsetAmount(input: string, offset: number): string {
  const n = Number.parseFloat(input);
  if (Number.isNaN(n)) return '';
  return addEuros(n, offset).toFixed(2);
}
