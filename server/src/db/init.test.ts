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
  if (version <= 13) {
    db.exec('DROP TRIGGER loan_interest_sync');
    db.exec('DROP TRIGGER loan_interest_cleanup');
    db.exec('DROP INDEX idx_loan_installments_interest_txid');
    db.exec('ALTER TABLE loan_installments DROP COLUMN interest_transaction_id');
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
    expect(db.pragma('user_version', { simple: true })).toBe(14);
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
    expect(db.pragma('user_version', { simple: true })).toBe(14);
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
    expect(db.pragma('user_version', { simple: true })).toBe(14);
  });

  describe('migration v13 : intérêts de prêt par mensualité', () => {
    // Prêt de 100 000 c. en 2 mensualités (1 000 puis 500 c. d'intérêts), dépense globale de 1 500 c.
    interface OldLoan {
      closing?: { date: string; amount: number };
      label?: string;
      alter?: (db: Database, ids: { userId: number; lumpId: number; loanId: number }) => void;
    }

    function oldLoan(paid: number, { closing, label = 'Intérêts — Prêt', alter }: OldLoan = {}) {
      const db = createDb(':memory:');
      initDatabase(db);
      const userId = insertUser(db);
      const bankId = Number(
        db.prepare("INSERT INTO banks (name) VALUES ('Banque prêt')").run().lastInsertRowid,
      );
      const typeId = Number(
        db.prepare("INSERT INTO account_types (user_id, name) VALUES (?, 'Courant')").run(userId)
          .lastInsertRowid,
      );
      const account = (name: string) =>
        Number(
          db
            .prepare(
              `INSERT INTO accounts (user_id, name, bank_id, account_type_id, initial_balance)
               VALUES (?, ?, ?, ?, 0)`,
            )
            .run(userId, name, bankId, typeId).lastInsertRowid,
        );
      const courant = account('Courant');
      const pret = account('Prêt');
      const tx = (type: string, amount: number, description: string, date: string) =>
        Number(
          db
            .prepare(
              `INSERT INTO transactions (user_id, account_id, type, amount, description, date, validated)
               VALUES (?, ?, ?, ?, ?, ?, 1)`,
            )
            .run(userId, pret, type, amount, description, date).lastInsertRowid,
        );
      tx('expense', 100000, 'Prêt', '2020-01-01');
      const lumpId = tx('expense', 1500, label, '2020-01-01');
      const loanId = Number(
        db
          .prepare(
            `INSERT INTO loans (account_id, user_id, principal_amount, interest_rate, duration_months,
               start_date, monthly_payment, source_account_id, deposit_account_id)
             VALUES (?, ?, 100000, 0.1, 2, '2020-12-01', 50750, ?, ?)`,
          )
          .run(pret, userId, courant, courant).lastInsertRowid,
      );
      const installments = [
        { date: '2020-12-01', principal: 49750, interest: 1000 },
        { date: '2021-01-01', principal: 50250, interest: 500 },
      ];
      installments.forEach(({ date, principal, interest }, i) => {
        const total = principal + interest;
        const txId = i < paid ? tx('income', total, `Mensualité n°${i + 1}`, date) : null;
        db.prepare(
          `INSERT INTO loan_installments (user_id, loan_id, installment_number, due_date,
             total_amount, principal_amount, interest_amount, transaction_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(userId, loanId, i + 1, date, total, principal, interest, txId);
      });
      if (closing) {
        tx('income', closing.amount, 'Virement de clôture — Prêt', closing.date);
        db.prepare('UPDATE accounts SET closed_at = ? WHERE id = ?').run(closing.date, pret);
      }
      alter?.(db, { userId, lumpId, loanId });
      rollbackTo(db, 13);
      initDatabase(db);

      const balance = db
        .prepare(
          `SELECT SUM(CASE WHEN type = 'income' THEN amount ELSE -amount END)
           FROM transactions WHERE account_id = ?`,
        )
        .pluck()
        .get(pret);
      const interests = db
        .prepare(
          `SELECT date, amount FROM transactions
           WHERE account_id = ? AND description LIKE 'Intérêts%' ORDER BY date`,
        )
        .all(pret);
      return { db, balance, interests };
    }

    it('répartit la dépense globale sur les mensualités, sans changer le solde final', () => {
      const { db, balance, interests } = oldLoan(2);
      expect(interests).toEqual([
        { date: '2020-12-01', amount: 1000 },
        { date: '2021-01-01', amount: 500 },
      ]);
      expect(balance).toBe(0);
      expect(db.pragma('foreign_key_check')).toEqual([]);
      expect(db.pragma('user_version', { simple: true })).toBe(14);
    });

    it('prêt en cours : le solde devient le capital restant dû', () => {
      const { balance, interests } = oldLoan(1);
      expect(interests).toEqual([{ date: '2020-12-01', amount: 1000 }]);
      expect(balance).toBe(-50250);
    });

    it("prêt clôturé par anticipation : solde à zéro, reste d'intérêts daté de la clôture", () => {
      const { balance, interests } = oldLoan(1, {
        closing: { date: '2020-12-20', amount: 50750 },
      });
      expect(interests).toEqual([
        { date: '2020-12-01', amount: 1000 },
        { date: '2020-12-20', amount: 500 },
      ]);
      expect(balance).toBe(0);
    });

    it('accepte une dépense globale ventilée ou liée à un remboursement', () => {
      const { db, balance } = oldLoan(2, {
        alter: (db, { userId, lumpId }) => {
          const catId = db
            .prepare("INSERT INTO categories (user_id, name, icon) VALUES (?, 'Cat prêt', '❓')")
            .run(userId).lastInsertRowid;
          const subId = db
            .prepare(
              "INSERT INTO subcategories (user_id, category_id, name) VALUES (?, ?, 'Sous-cat')",
            )
            .run(userId, catId).lastInsertRowid;
          db.prepare(
            `INSERT INTO transaction_splits (user_id, transaction_id, subcategory_id, amount)
             VALUES (?, ?, ?, 1500)`,
          ).run(userId, lumpId, subId);
          db.prepare(
            `INSERT INTO reimbursements (user_id, transaction_id, linked_transaction_id)
             SELECT ?, ?, MAX(id) FROM transactions`,
          ).run(userId, lumpId);
        },
      });
      expect(balance).toBe(0);
      expect(db.pragma('foreign_key_check')).toEqual([]);
    });

    it('reconnaît la dépense globale à son montant et garde les autres dépenses', () => {
      const { balance, interests } = oldLoan(2, {
        label: 'Libellé modifié',
        alter: (db, { lumpId }) =>
          db
            .prepare(
              `INSERT INTO transactions (user_id, account_id, type, amount, description, date, validated)
               SELECT user_id, account_id, 'expense', 70, 'Intérêts — intercalaires', '2020-02-01', 1
               FROM transactions WHERE id = ?`,
            )
            .run(lumpId),
      });
      expect(interests).toEqual([
        { date: '2020-02-01', amount: 70 },
        { date: '2020-12-01', amount: 1000 },
        { date: '2021-01-01', amount: 500 },
      ]);
      expect(balance).toBe(-70);
    });

    it('prêt clôturé dont la dépense globale a été ajustée de quelques centimes', () => {
      const { balance, interests } = oldLoan(2, {
        closing: { date: '2021-01-02', amount: 8 },
        alter: (db, { lumpId }) => {
          db.prepare('UPDATE transactions SET amount = 1492 WHERE id = ?').run(lumpId);
          db.exec(
            "UPDATE transactions SET amount = amount - 8 WHERE description = 'Mensualité n°2'",
          );
          db.exec("DELETE FROM transactions WHERE description LIKE 'Virement de clôture%'");
        },
      });
      expect(interests).toEqual([
        { date: '2020-12-01', amount: 1000 },
        { date: '2021-01-01', amount: 492 },
      ]);
      expect(balance).toBe(0);
    });

    it("prêt clôturé aux mensualités majorées (assurance) : garde son solde, répartit l'échéancier", () => {
      const { balance, interests } = oldLoan(2, {
        closing: { date: '2021-01-02', amount: 1 },
        alter: (db) =>
          db.exec(
            "UPDATE transactions SET amount = amount + 300 WHERE description LIKE 'Mensualité%'",
          ),
      });
      expect(interests).toEqual([
        { date: '2020-12-01', amount: 1000 },
        { date: '2021-01-01', amount: 500 },
      ]);
      expect(balance).toBe(601);
    });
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

    expect(db.pragma('user_version', { simple: true })).toBe(14);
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
