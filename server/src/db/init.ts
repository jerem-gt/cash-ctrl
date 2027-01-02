import fs from 'node:fs';
import path from 'node:path';

import { type Migration, runMigrations } from '@jerem-gt/ctrl-shared/server/migrations';
import Database, { type Database as DatabaseType } from 'better-sqlite3';

import { createLoanInterestTriggers, migrateLoanInterest } from '../modules/loans/loanInterest.js';
import { initSchema } from './schema.js';
import { seedDatabase, seedUserData } from './seed.js';

export const DATA_DIR = process.env.DATA_DIR ?? path.join(import.meta.dirname, '../../data');

/**
 * E-mail unique entre comptes (plusieurs NULL permis) : le « mot de passe oublié » cherche un compte
 * par e-mail. Base neuve et migration 10 ; hors de `schema.ts`, qui s'exécute aussi sur une base
 * antérieure à la colonne.
 */
function createUsersEmailIndex(db: DatabaseType) {
  const duplicates = db
    .prepare('SELECT email FROM users WHERE email IS NOT NULL GROUP BY email HAVING COUNT(*) > 1')
    .all() as Array<{ email: string }>;
  if (duplicates.length > 0) {
    throw new Error(
      `E-mails en double entre comptes, à corriger avant de démarrer : ${duplicates.map((d) => d.email).join(', ')}`,
    );
  }
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users (email) WHERE email IS NOT NULL;',
  );
}

// Each entry converts the DB from version N to N+1.
const MIGRATIONS: readonly Migration[] = [
  (db) =>
    db.exec(`
      UPDATE transactions
      SET
        subcategory_id    = COALESCE(subcategory_id,    (SELECT us.transfer_subcategory_id    FROM user_settings us WHERE us.user_id = transactions.user_id)),
        payment_method_id = COALESCE(payment_method_id, (SELECT us.transfer_payment_method_id FROM user_settings us WHERE us.user_id = transactions.user_id))
      WHERE id IN (SELECT transaction_id FROM insurance_operations WHERE transaction_id IS NOT NULL)
        AND (subcategory_id IS NULL OR payment_method_id IS NULL);
    `),
  (db) =>
    db.exec(`
      ALTER TABLE users ADD COLUMN totp_secret TEXT;
      ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0;
    `),
  (db) =>
    db.exec(`
      CREATE TABLE IF NOT EXISTS categorization_rules
      (
          id             INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id        INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
          pattern        TEXT    NOT NULL,
          subcategory_id INTEGER NOT NULL REFERENCES subcategories (id) ON DELETE CASCADE,
          sort_order     INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_cat_rules_user ON categorization_rules(user_id, sort_order);
    `),
  (db) =>
    db.exec(`
      ALTER TABLE banks RENAME COLUMN domain TO login_url;
    `),
  (db) => db.exec('ALTER TABLE accounts ADD COLUMN favorite_order INTEGER;'),
  (db) =>
    db.exec(`
      ALTER TABLE user_settings ADD COLUMN interest_subcategory_id INTEGER;
      ALTER TABLE user_settings ADD COLUMN wire_payment_method_id INTEGER;
      UPDATE user_settings
      SET
        interest_subcategory_id = (
          SELECT s.id FROM subcategories s
          WHERE s.user_id = user_settings.user_id
            AND s.category_id = user_settings.financial_income_category_id
            AND s.name IN ('Intérêts', 'Interest')
          ORDER BY s.id LIMIT 1
        ),
        wire_payment_method_id = (
          SELECT p.id FROM payment_methods p
          WHERE p.user_id = user_settings.user_id
            AND p.name IN ('Virement', 'Wire transfer')
          ORDER BY p.id LIMIT 1
        );
    `),
  // Historique annuel mal daté (bougie de janvier rangée en N-1) : purge, re-récupéré depuis Yahoo
  (db) => db.exec('DELETE FROM stock_price_history;'),
  // Admin = rôle sur un compte classique : l'ancien admin de gestion reçoit les données de départ
  (db) => {
    db.exec('ALTER TABLE users ADD COLUMN email TEXT;');
    const admins = db
      .prepare(
        'SELECT id FROM users WHERE is_admin = 1 AND id NOT IN (SELECT user_id FROM user_settings)',
      )
      .all() as Array<{ id: number }>;
    db.transaction(() => {
      for (const { id } of admins) seedUserData(db, id);
    })();
  },
  // 2FA : dernier pas TOTP accepté (anti-rejeu, un code ne sert qu'une fois)
  (db) => db.exec('ALTER TABLE users ADD COLUMN totp_last_step INTEGER;'),
  createUsersEmailIndex,
  // Origine du logo de banque : 'upload' (envoyé à la main, jamais remplacé auto) ou 'auto' (favicon)
  (db) =>
    db.exec(`
      ALTER TABLE banks ADD COLUMN logo_source TEXT;
      UPDATE banks
      SET logo_source = CASE
        WHEN logo GLOB '/logos/bank-[0-9]*-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9].png' THEN 'upload'
        ELSE 'auto'
      END
      WHERE logo IS NOT NULL;
    `),
  // Disponibilité de l'épargne par type de compte ; NULL = à renseigner par l'utilisateur
  (db) => db.exec('ALTER TABLE account_types ADD COLUMN availability TEXT;'),
  // Barème provisoire ; colonne déjà là si initSchema vient de créer la table (base d'avant les barèmes)
  (db) => {
    const columns = db.pragma('table_info(tax_year_params)') as Array<{ name: string }>;
    if (columns.some((c) => c.name === 'is_provisional')) return;
    db.exec('ALTER TABLE tax_year_params ADD COLUMN is_provisional INTEGER NOT NULL DEFAULT 0;');
  },
  // Intérêts de prêt inscrits à chaque mensualité, au lieu d'une dépense globale à l'ouverture
  migrateLoanInterest,
];

/** Retire les diacritiques (accents) d'une chaîne ; null-safe pour usage direct en fonction SQLite. */
export function unaccent(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return value.normalize('NFD').replaceAll(/[\u0300-\u036f]/g, '');
}

export function createDb(filePath?: string) {
  const isMemory = filePath === ':memory:';

  const DB_PATH = filePath ?? path.join(DATA_DIR, 'cashctrl.db');

  // 👉 création dossier seulement si DB fichier
  if (!isMemory) {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new Database(DB_PATH);

  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  // Réglages de robustesse/perf, surtout utiles sur stockage lent ou concurrent
  // (sur SSD local le gain est négligeable, mais ces réglages sont sûrs avec WAL) :
  db.pragma('synchronous = NORMAL'); // pas de fsync par commit (durabilité garantie au checkpoint)
  db.pragma('busy_timeout = 5000'); // attend au lieu de renvoyer SQLITE_BUSY
  db.pragma('cache_size = -16000'); // 16 Mo de cache pages
  db.pragma('temp_store = MEMORY'); // tables temporaires (GROUP BY/ORDER BY) en RAM
  db.pragma('mmap_size = 268435456'); // I/O mappée en mémoire (256 Mo)
  // Enregistrée ici (et non dans initSchema/initDatabase) pour être active aussi
  // dans les DB in-memory des tests, qui passent toutes par createDb(':memory:').
  db.function('unaccent', { deterministic: true }, unaccent);

  return db;
}

export function initDatabase(db: DatabaseType) {
  const isFresh = !db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'")
    .get();

  initSchema(db);

  if (isFresh) {
    // Fresh DB: schema already includes all columns — skip migrations
    createUsersEmailIndex(db);
    createLoanInterestTriggers(db);
    db.pragma(`user_version = ${MIGRATIONS.length}`);
  } else {
    // Une transaction par migration, clés étrangères coupées puis contrôlées (runner de ctrl-shared).
    runMigrations(db, MIGRATIONS);
  }

  seedDatabase(db);
}
