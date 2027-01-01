import type { Database } from 'better-sqlite3';

import { toCents } from '../../lib/money.js';

interface BracketDef {
  min_income: number; // euros
  max_income: number | null; // euros, null = tranche haute
  rate: number; // %
}

interface YearDef {
  year: number; // année des revenus et des versements, pas celle de la déclaration
  is_provisional: boolean; // barème de l'année précédente, faute de loi de finances votée
  abattement_rate: number;
  abattement_min: number; // euros
  abattement_max: number; // euros
  pass: number; // euros, PASS de l'année précédente (base du plafond des versements)
  brackets: BracketDef[];
}

// Chaque année : ajouter la suivante en provisoire et figer la précédente (loi de finances de fin décembre).
const TAX_YEARS: YearDef[] = [
  {
    year: 2024,
    is_provisional: false,
    abattement_rate: 0.1,
    abattement_min: 504,
    abattement_max: 14426,
    pass: 43992,
    brackets: [
      { min_income: 0, max_income: 11497, rate: 0 },
      { min_income: 11497, max_income: 29315, rate: 11 },
      { min_income: 29315, max_income: 83823, rate: 30 },
      { min_income: 83823, max_income: 180294, rate: 41 },
      { min_income: 180294, max_income: null, rate: 45 },
    ],
  },
  {
    year: 2025,
    is_provisional: false,
    abattement_rate: 0.1,
    abattement_min: 509,
    abattement_max: 14555,
    pass: 46368,
    brackets: [
      { min_income: 0, max_income: 11600, rate: 0 },
      { min_income: 11600, max_income: 29579, rate: 11 },
      { min_income: 29579, max_income: 84577, rate: 30 },
      { min_income: 84577, max_income: 181917, rate: 41 },
      { min_income: 181917, max_income: null, rate: 45 },
    ],
  },
  {
    year: 2026,
    is_provisional: false,
    abattement_rate: 0.1,
    abattement_min: 520,
    abattement_max: 14875,
    pass: 47100,
    brackets: [
      { min_income: 0, max_income: 11855, rate: 0 },
      { min_income: 11855, max_income: 30230, rate: 11 },
      { min_income: 30230, max_income: 86438, rate: 30 },
      { min_income: 86438, max_income: 185919, rate: 41 },
      { min_income: 185919, max_income: null, rate: 45 },
    ],
  },
  {
    year: 2027,
    is_provisional: true,
    abattement_rate: 0.1,
    abattement_min: 520,
    abattement_max: 14875,
    pass: 48060,
    brackets: [
      { min_income: 0, max_income: 11855, rate: 0 },
      { min_income: 11855, max_income: 30230, rate: 11 },
      { min_income: 30230, max_income: 86438, rate: 30 },
      { min_income: 86438, max_income: 185919, rate: 41 },
      { min_income: 185919, max_income: null, rate: 45 },
    ],
  },
];

/** Les barèmes ne sont pas modifiables dans l'application : le seed fait foi et remplace l'existant. */
export function seedTaxData(db: Database) {
  const upsertParams = db.prepare(`
    INSERT INTO tax_year_params
      (year, abattement_rate, abattement_min_cents, abattement_max_cents, pass_cents, is_provisional)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(year) DO UPDATE SET
      abattement_rate      = excluded.abattement_rate,
      abattement_min_cents = excluded.abattement_min_cents,
      abattement_max_cents = excluded.abattement_max_cents,
      pass_cents           = excluded.pass_cents,
      is_provisional       = excluded.is_provisional
  `);
  const deleteBrackets = db.prepare('DELETE FROM tax_brackets WHERE year = ?');
  const insertBracket = db.prepare(
    'INSERT INTO tax_brackets (year, min_income_cents, max_income_cents, rate) VALUES (?, ?, ?, ?)',
  );

  db.transaction(() => {
    for (const y of TAX_YEARS) {
      upsertParams.run(
        y.year,
        y.abattement_rate,
        toCents(y.abattement_min),
        toCents(y.abattement_max),
        toCents(y.pass),
        y.is_provisional ? 1 : 0,
      );
      deleteBrackets.run(y.year);
      for (const b of y.brackets) {
        const maxCents = b.max_income === null ? null : toCents(b.max_income);
        insertBracket.run(y.year, toCents(b.min_income), maxCents, b.rate);
      }
    }
  })();
}
