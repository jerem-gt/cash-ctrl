const roundCents = (n: number) => Math.round(n * 100) / 100;

/** Mensualité hors assurance d'un prêt à taux fixe ; `annualRate` en fraction (0.035). */
export function calcMonthlyPayment(principal: number, annualRate: number, months: number): number {
  if (!principal || !months) return 0;
  if (annualRate === 0) return roundCents(principal / months);
  const r = annualRate / 12;
  return roundCents((principal * r * (1 + r) ** months) / ((1 + r) ** months - 1));
}

/** Capital finançable avec une mensualité, assurance sur capital initial comprise. */
export function calcBorrowable(
  payment: number,
  annualRate: number,
  annualInsuranceRate: number,
  months: number,
): number {
  if (payment <= 0 || months <= 0) return 0;
  const r = annualRate / 12;
  const perEuro = r === 0 ? 1 / months : r / (1 - (1 + r) ** -months);
  return payment / (perEuro + annualInsuranceRate / 12);
}

/** TAEG estimé : taux qui égalise le capital reçu, frais déduits, et les mensualités ; null hors bornes. */
export function estimateApr(received: number, payment: number, months: number): number | null {
  if (received <= 0 || months <= 0) return null;
  const missing = received - payment * months;
  // Un prêt gratuit peut manquer de quelques centimes : la mensualité est arrondie.
  if (missing > months * 0.005) return null;
  if (missing >= 0) return 0;
  const presentValue = (i: number) => (payment * (1 - (1 + i) ** -months)) / i;
  let low = 0;
  let high = 0.1;
  if (presentValue(high) > received) return null;
  for (let step = 0; step < 40; step++) {
    const mid = (low + high) / 2;
    if (presentValue(mid) > received) low = mid;
    else high = mid;
  }
  return (1 + low) ** 12 - 1;
}
