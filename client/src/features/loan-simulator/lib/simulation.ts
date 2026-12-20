import { isAmountInput, isCountInput, isRecord, parseOptionalAmount } from '@/lib/amountInput';
import { calcBorrowable, calcMonthlyPayment, estimateApr } from '@/lib/loanMath';
import { safeStorage } from '@/lib/safeStorage';

export const MAX_OFFERS = 3;

/** Montants et taux conservés en texte, tels que saisis. */
export interface Offer {
  id: number;
  name: string;
  /** Taux annuel hors assurance, en %. */
  rate: string;
  /** Vide : durée du projet de la synthèse. */
  years: string;
  /** Taux annuel sur le capital initial, en %. */
  insuranceRate: string;
  bankFees: string;
  guaranteeFees: string;
}

export interface Simulation {
  /** Vide : montant à emprunter de la synthèse. */
  amount: string;
  offers: Offer[];
}

export type OfferField = Exclude<keyof Offer, 'id'>;

export const emptyOffer = (id: number): Offer => ({
  id,
  name: '',
  rate: '',
  years: '',
  insuranceRate: '',
  bankFees: '',
  guaranteeFees: '',
});

export const defaultSimulation = (): Simulation => ({ amount: '', offers: [emptyOffer(1)] });

/** Reprend la dernière offre, sans son nom : comparer deux durées ne change qu'un champ. */
export function addOffer(offers: Offer[]): Offer[] {
  const last = offers.at(-1);
  if (last === undefined) return [emptyOffer(1)];
  if (offers.length >= MAX_OFFERS) return offers;
  const id = Math.max(...offers.map((o) => o.id)) + 1;
  return [...offers, { ...last, id, name: '' }];
}

const storageKey = (userId: number) => `cashctrl.loanSimulator.${userId}`;

const amountStr = (v: unknown): string => (isAmountInput(v) ? v : '');

function sanitizeOffer(raw: Record<string, unknown>, id: number): Offer {
  return {
    id,
    name: typeof raw.name === 'string' ? raw.name : '',
    rate: amountStr(raw.rate),
    years: isCountInput(raw.years) ? raw.years : '',
    insuranceRate: amountStr(raw.insuranceRate),
    bankFees: amountStr(raw.bankFees),
    guaranteeFees: amountStr(raw.guaranteeFees),
  };
}

export function loadSimulation(userId: number): Simulation {
  const stored = safeStorage.getItem(storageKey(userId));
  if (stored === null) return defaultSimulation();
  try {
    const raw: unknown = JSON.parse(stored);
    if (!isRecord(raw)) return defaultSimulation();
    const list: unknown[] = Array.isArray(raw.offers) ? raw.offers : [];
    const offers = list
      .filter(isRecord)
      .slice(0, MAX_OFFERS)
      .map((o, i) => sanitizeOffer(o, i + 1));
    return {
      amount: amountStr(raw.amount),
      offers: offers.length > 0 ? offers : defaultSimulation().offers,
    };
  } catch {
    return defaultSimulation();
  }
}

/** Faux si le navigateur a refusé l'écriture. */
export const saveSimulation = (userId: number, simulation: Simulation): boolean =>
  safeStorage.setItem(storageKey(userId), JSON.stringify(simulation));

/** Situation issue de la synthèse courtier. */
export interface Finances {
  income: number;
  commitments: number;
  affordablePayment: number;
}

interface Budget {
  incomeTotal: number;
  monthlyCommitments: number;
  affordablePayment: number | null;
}

/** null sans revenus retenus dans la synthèse. */
export const toFinances = (b: Budget): Finances | null =>
  b.affordablePayment === null
    ? null
    : {
        income: b.incomeTotal,
        commitments: b.monthlyCommitments,
        affordablePayment: b.affordablePayment,
      };

export interface OfferResult {
  /** Mensualité, assurance comprise. */
  payment: number;
  monthlyInsurance: number;
  interest: number;
  insurance: number;
  fees: number;
  /** Intérêts, assurance et frais. */
  totalCost: number;
  apr: number | null;
  /** null sans revenus retenus, comme remainingIncome. */
  debtRatio: number | null;
  remainingIncome: number | null;
  isOverMax: boolean;
}

/** Écart toléré avec le plafond : la mensualité est arrondie au centime. */
const PAYMENT_TOLERANCE = 0.01;

interface Terms {
  rate: number;
  insuranceRate: number;
  months: number;
}

function parseTerms(offer: Offer, defaultYears: number | null): Terms | null {
  const rate = parseOptionalAmount(offer.rate);
  const years = parseOptionalAmount(offer.years) ?? defaultYears;
  if (rate === null || years === null || years === 0) return null;
  return {
    rate: rate / 100,
    insuranceRate: (parseOptionalAmount(offer.insuranceRate) ?? 0) / 100,
    months: years * 12,
  };
}

/** null tant que le montant, le taux ou la durée manque. */
export function computeOffer(
  offer: Offer,
  amount: number | null,
  defaultYears: number | null,
  finances: Finances | null,
): OfferResult | null {
  const terms = parseTerms(offer, defaultYears);
  if (terms === null || amount === null || amount === 0) return null;
  const { rate, insuranceRate, months } = terms;
  const loanPayment = calcMonthlyPayment(amount, rate, months);
  const monthlyInsurance = (amount * insuranceRate) / 12;
  const payment = loanPayment + monthlyInsurance;
  // À taux nul, l'arrondi de la mensualité laisserait quelques centimes d'intérêts.
  const interest = rate === 0 ? 0 : loanPayment * months - amount;
  const insurance = monthlyInsurance * months;
  const fees =
    (parseOptionalAmount(offer.bankFees) ?? 0) + (parseOptionalAmount(offer.guaranteeFees) ?? 0);
  return {
    payment,
    monthlyInsurance,
    interest,
    insurance,
    fees,
    totalCost: interest + insurance + fees,
    apr: estimateApr(amount - fees, payment, months),
    debtRatio: finances === null ? null : (finances.commitments + payment) / finances.income,
    remainingIncome: finances === null ? null : finances.income - finances.commitments - payment,
    isOverMax: finances !== null && payment > finances.affordablePayment + PAYMENT_TOLERANCE,
  };
}

/** Montant empruntable sous le plafond d'endettement, à l'euro inférieur ; ne dépend pas du montant saisi. */
export function computeBorrowable(
  offer: Offer,
  defaultYears: number | null,
  finances: Finances | null,
): number | null {
  const terms = parseTerms(offer, defaultYears);
  if (terms === null || finances === null) return null;
  return Math.floor(
    calcBorrowable(finances.affordablePayment, terms.rate, terms.insuranceRate, terms.months),
  );
}

/** Position de la plus basse valeur ; null s'il n'y a rien à comparer ou en cas d'égalité. */
export function lowestIndex(values: (number | null)[]): number | null {
  const known = values.filter((v) => v !== null);
  if (known.length < 2) return null;
  const min = Math.min(...known);
  const isMin = (v: number | null) => v !== null && v - min < 0.005;
  return values.filter(isMin).length === 1 ? values.findIndex(isMin) : null;
}
