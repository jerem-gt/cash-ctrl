import type { Database } from 'better-sqlite3';
import { describe, expect, it } from 'vitest';

import { createDb, initDatabase } from './init.js';

interface RefsRow {
  interest_subcategory_id: number | null;
  wire_payment_method_id: number | null;
}

function insertUser(db: Database, username = 'alice', isAdmin = 0): number {
  return Number(
    db
      .prepare("INSERT INTO users (username, password_hash, is_admin) VALUES (?, 'x', ?)")
      .run(username, isAdmin).lastInsertRowid,
  );
}

// Retire les colonnes ajoutées par les migrations ≥ version, pour simuler une base plus ancienne.
function rollbackTo(db: Database, version: number) {
  if (version <= 5) {
    db.exec('ALTER TABLE user_settings DROP COLUMN interest_subcategory_id');
    db.exec('ALTER TABLE user_settings DROP COLUMN wire_payment_method_id');
  }
  if (version <= 12) db.exec('ALTER TABLE tax_year_params DROP COLUMN is_provisional');
  if (version <= 11) db.exec('ALTER TABLE account_types DROP COLUMN availability');
  if (version <= 10) db.exec('ALTER TABLE banks DROP COLUMN logo_source');
  if (version <= 9) db.exec('DROP INDEX idx_users_email');
  if (version <= 7) db.exec('ALTER TABLE users DROP COLUMN email');
  if (version <= 8) db.exec('ALTER TABLE users DROP COLUMN totp_last_step');
  db.pragma(`user_version = ${version}`);
}

describe('initDatabase', () => {
  it('une base neuve passe sans migration et expose les colonnes de références', () => {
    const db = createDb(':memory:');
    expect(() => initDatabase(db)).not.toThrow();

    const cols = db.prepare('PRAGMA table_info(user_settings)').all() as Array<{ name: string }>;
    const names = cols.map((c) => c.name);
    expect(names).toContain('interest_subcategory_id');
    expect(names).toContain('wire_payment_method_id');
    expect(db.pragma('user_version', { simple: true })).toBeGreaterThanOrEqual(6);
  });

  it('migre une base v5 : remplit intérêts et virement par nom', () => {
    const db = createDb(':memory:');
    initDatabase(db);

    const userId = insertUser(db);
    const catId = Number(
      db
        .prepare('INSERT INTO categories (user_id, name, icon) VALUES (?, ?, ?)')
        .run(userId, 'Revenus financiers', '📈').lastInsertRowid,
    );
    const otherCatId = Number(
      db
        .prepare('INSERT INTO categories (user_id, name, icon) VALUES (?, ?, ?)')
        .run(userId, 'Autre cat', '❓').lastInsertRowid,
    );
    db.prepare('INSERT INTO subcategories (user_id, name, category_id) VALUES (?, ?, ?)').run(
      userId,
      'Intérêts',
      otherCatId,
    );
    const subId = Number(
      db
        .prepare('INSERT INTO subcategories (user_id, name, category_id) VALUES (?, ?, ?)')
        .run(userId, 'Intérêts', catId).lastInsertRowid,
    );
    const pmId = Number(
      db
        .prepare('INSERT INTO payment_methods (user_id, name) VALUES (?, ?)')
        .run(userId, 'Virement').lastInsertRowid,
    );
    db.prepare(
      'INSERT INTO user_settings (user_id, financial_income_category_id) VALUES (?, ?)',
    ).run(userId, catId);

    rollbackTo(db, 5);

    initDatabase(db);

    const row = db
      .prepare(
        'SELECT interest_subcategory_id, wire_payment_method_id FROM user_settings WHERE user_id = ?',
      )
      .get(userId) as RefsRow;
    expect(row.interest_subcategory_id).toBe(subId);
    expect(row.wire_payment_method_id).toBe(pmId);
    expect(db.pragma('user_version', { simple: true })).toBeGreaterThanOrEqual(6);
  });

  it("migre une base v6 : vide l'historique des cours Yahoo", () => {
    const db = createDb(':memory:');
    initDatabase(db);
    db.prepare(
      "INSERT INTO stock_price_history (ticker, date, price, currency) VALUES ('CW8.PA', '2023-12-31', 10, 'EUR')",
    ).run();
    rollbackTo(db, 6);

    initDatabase(db);

    const cnt = db.prepare('SELECT COUNT(*) AS cnt FROM stock_price_history').get() as {
      cnt: number;
    };
    expect(cnt.cnt).toBe(0);
    expect(db.pragma('user_version', { simple: true })).toBeGreaterThanOrEqual(7);
  });

  it("migre une base v7 : ajoute l'e-mail et donne les données de départ aux admins sans réglages", () => {
    const db = createDb(':memory:');
    initDatabase(db);
    const adminId = insertUser(db, 'root', 1);
    const seededAdminId = insertUser(db, 'root2', 1);
    db.prepare('INSERT INTO user_settings (user_id) VALUES (?)').run(seededAdminId);
    const userId = insertUser(db, 'bob');

    rollbackTo(db, 7);

    initDatabase(db);

    const cols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
    expect(cols.map((c) => c.name)).toContain('email');
    const countFor = (table: string, id: number) =>
      (
        db.prepare(`SELECT COUNT(*) AS cnt FROM ${table} WHERE user_id = ?`).get(id) as {
          cnt: number;
        }
      ).cnt;
    expect(countFor('user_settings', adminId)).toBe(1);
    expect(countFor('categories', adminId)).toBeGreaterThan(0);
    expect(countFor('categories', seededAdminId)).toBe(0);
    expect(countFor('categories', userId)).toBe(0);
    expect(db.pragma('user_version', { simple: true })).toBe(13);
  });

  it('migre une base v8 : ajoute le dernier pas TOTP, nul pour les comptes existants', () => {
    const db = createDb(':memory:');
    initDatabase(db);
    const userId = insertUser(db);
    rollbackTo(db, 8);

    initDatabase(db);

    expect(db.prepare('SELECT totp_last_step FROM users WHERE id = ?').get(userId)).toEqual({
      totp_last_step: null,
    });
    expect(db.pragma('user_version', { simple: true })).toBe(13);
  });

  it("migre une base v10 : classe les logos existants en 'upload' (envoyés à la main) ou 'auto'", () => {
    const db = createDb(':memory:');
    initDatabase(db);
    const insert = db.prepare('INSERT INTO banks (name, logo) VALUES (?, ?)');
    insert.run('Manuel', '/logos/bank-3-1700000000000.png');
    insert.run('Favicon', '/logos/boursobank-2.png');
    insert.run('Sans', null);
    rollbackTo(db, 10);

    initDatabase(db);

    const source = (name: string) =>
      (
        db.prepare('SELECT logo_source FROM banks WHERE name = ?').get(name) as {
          logo_source: string | null;
        }
      ).logo_source;
    expect(source('Manuel')).toBe('upload');
    expect(source('Favicon')).toBe('auto');
    expect(source('Sans')).toBeNull();
    expect(db.pragma('user_version', { simple: true })).toBe(13);
  });

  it('une base neuve refuse deux comptes avec le même e-mail, pas deux sans e-mail', () => {
    const db = createDb(':memory:');
    initDatabase(db);
    const insert = db.prepare(
      "INSERT INTO users (username, password_hash, email) VALUES (?, 'x', ?)",
    );
    insert.run('a', 'same@test.fr');
    insert.run('b', null);
    insert.run('c', null);

    expect(() => insert.run('d', 'same@test.fr')).toThrow(/UNIQUE/);
  });

  it("migre une base v9 : rend l'e-mail unique", () => {
    const db = createDb(':memory:');
    initDatabase(db);
    const insert = db.prepare(
      "INSERT INTO users (username, password_hash, email) VALUES (?, 'x', ?)",
    );
    insert.run('a', 'same@test.fr');
    rollbackTo(db, 9);

    initDatabase(db);

    expect(db.pragma('user_version', { simple: true })).toBe(13);
    expect(() => insert.run('b', 'same@test.fr')).toThrow(/UNIQUE/);
  });

  it('refuse de migrer une base v9 avec des e-mails en double, en les nommant', () => {
    const db = createDb(':memory:');
    initDatabase(db);
    rollbackTo(db, 9);
    const insert = db.prepare(
      "INSERT INTO users (username, password_hash, email) VALUES (?, 'x', ?)",
    );
    insert.run('a', 'same@test.fr');
    insert.run('b', 'same@test.fr');

    expect(() => initDatabase(db)).toThrow(/same@test\.fr/);
    expect(db.pragma('user_version', { simple: true })).toBe(9);
  });

  it('migre une base v11 : disponibilité des types de compte à renseigner', () => {
    const db = createDb(':memory:');
    initDatabase(db);
    const userId = insertUser(db);
    db.prepare(
      "INSERT INTO account_types (user_id, name, envelope_type) VALUES (?, 'PER', 'per')",
    ).run(userId);
    rollbackTo(db, 11);

    initDatabase(db);

    const row = db
      .prepare("SELECT availability FROM account_types WHERE user_id = ? AND name = 'PER'")
      .get(userId);
    expect(row).toEqual({ availability: null });
  });

  it('migre une base v12 : barèmes fiscaux corrigés et 2027 provisoire', () => {
    const db = createDb(':memory:');
    initDatabase(db);
    rollbackTo(db, 12);
    db.exec(`
      DELETE FROM tax_year_params WHERE year = 2027;
      DELETE FROM tax_brackets WHERE year = 2027;
      UPDATE tax_year_params SET pass_cents = 4806000 WHERE year = 2026;
      UPDATE tax_brackets SET max_income_cents = 1160000 WHERE year = 2026 AND rate = 0;
    `);

    initDatabase(db);

    const rows = db
      .prepare(
        `SELECT p.year, p.pass_cents, p.is_provisional, b.max_income_cents
         FROM tax_year_params p JOIN tax_brackets b ON b.year = p.year AND b.rate = 0
         WHERE p.year >= 2026 ORDER BY p.year`,
      )
      .all();
    expect(rows).toEqual([
      { year: 2026, pass_cents: 4710000, is_provisional: 0, max_income_cents: 1185500 },
      { year: 2027, pass_cents: 4806000, is_provisional: 1, max_income_cents: 1185500 },
    ]);
  });

  it('migre une base antérieure aux barèmes fiscaux', () => {
    const db = createDb(':memory:');
    initDatabase(db);
    rollbackTo(db, 12);
    db.exec('DROP TABLE tax_year_params; DROP TABLE tax_brackets;');

    initDatabase(db);

    expect(db.prepare('SELECT COUNT(*) AS n FROM tax_year_params').get()).toEqual({ n: 4 });
  });

  it('laisse les références à null quand les noms sont introuvables', () => {
    const db = createDb(':memory:');
    initDatabase(db);
    const userId = insertUser(db);
    db.prepare('INSERT INTO user_settings (user_id) VALUES (?)').run(userId);

    rollbackTo(db, 5);

    initDatabase(db);

    const row = db
      .prepare(
        'SELECT interest_subcategory_id, wire_payment_method_id FROM user_settings WHERE user_id = ?',
      )
      .get(userId) as RefsRow;
    expect(row.interest_subcategory_id).toBeNull();
    expect(row.wire_payment_method_id).toBeNull();
  });
});
