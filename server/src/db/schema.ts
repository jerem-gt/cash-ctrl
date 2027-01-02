import type { Database } from 'better-sqlite3';

import {
  INSURANCE_OPERATION_TYPES,
  INSURANCE_SUPPORT_TYPES,
  RECURRENCE_UNITS,
  REIMBURSEMENT_STATUSES,
  STOCK_OPERATION_TYPES,
  TRANSACTION_TYPES,
  WEEKEND_HANDLING,
} from '../constants.js';

const sqlIn = (arr: readonly string[]) => arr.map((v) => `'${v}'`).join(', ');

export function initSchema(db: Database) {
  db.exec(`
        CREATE TABLE IF NOT EXISTS scheduled_transactions
        (
            id                   INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id              INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            account_id           INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
            type                 TEXT    NOT NULL CHECK (type IN (${sqlIn(TRANSACTION_TYPES)})),
            amount               INTEGER NOT NULL CHECK (amount > 0),
            description          TEXT    NOT NULL,
            subcategory_id       INTEGER REFERENCES subcategories (id),
            payment_method_id    INTEGER REFERENCES payment_methods (id),
            notes                TEXT,
            recurrence_unit      TEXT    NOT NULL CHECK (recurrence_unit IN (${sqlIn(RECURRENCE_UNITS)})),
            recurrence_interval  INTEGER NOT NULL DEFAULT 1 CHECK (recurrence_interval > 0),
            recurrence_day       INTEGER,
            recurrence_month     INTEGER,
            to_account_id        INTEGER REFERENCES accounts (id) ON DELETE SET NULL,
            weekend_handling     TEXT    NOT NULL DEFAULT 'allow' CHECK (weekend_handling IN (${sqlIn(WEEKEND_HANDLING)})),
            start_date           TEXT    NOT NULL,
            end_date             TEXT,
            active                INTEGER NOT NULL DEFAULT 1,
            last_generated_until  TEXT,
            insurance_support_id  INTEGER REFERENCES insurance_supports (id) ON DELETE SET NULL,
            insurance_fees        INTEGER NOT NULL DEFAULT 0,
            created_at            TEXT             DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS user_settings
        (
            user_id                       INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
            lead_days                     INTEGER NOT NULL DEFAULT 30,
            backup_enabled                INTEGER NOT NULL DEFAULT 0,
            backup_frequency_h            INTEGER NOT NULL DEFAULT 24,
            backup_max_files              INTEGER NOT NULL DEFAULT 7,
            backup_last_at                TEXT,
            backup_last_hash              TEXT,
            updated_at                    TEXT DEFAULT (datetime('now')),
            financial_income_category_id  INTEGER,
            transfer_subcategory_id       INTEGER,
            transfer_payment_method_id    INTEGER,
            bank_fees_subcategory_id      INTEGER,
            social_fees_subcategory_id    INTEGER,
            prelevement_payment_method_id INTEGER,
            interest_subcategory_id       INTEGER,
            wire_payment_method_id        INTEGER
        );

        CREATE TABLE IF NOT EXISTS users
        (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            username      TEXT    UNIQUE NOT NULL,
            password_hash TEXT           NOT NULL,
            is_admin      INTEGER NOT NULL DEFAULT 0,
            totp_secret   TEXT,
            totp_enabled  INTEGER NOT NULL DEFAULT 0,
            -- Dernier pas TOTP (période de 30 s) accepté : un code déjà utilisé est refusé.
            totp_last_step INTEGER,
            email         TEXT,
            created_at    TEXT           DEFAULT (datetime('now'))
        );

        -- Liens « mot de passe oublié » : seule l'empreinte SHA-256 du jeton est stockée.
        CREATE TABLE IF NOT EXISTS password_reset_tokens
        (
            token_hash TEXT PRIMARY KEY,
            user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            expires_at INTEGER NOT NULL
        );

        -- Appareils mémorisés (2FA sautée) : seule l'empreinte SHA-256 du jeton est stockée.
        CREATE TABLE IF NOT EXISTS trusted_devices
        (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id      INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            token_hash   TEXT    NOT NULL UNIQUE,
            label        TEXT    NOT NULL,
            created_at   INTEGER NOT NULL,
            last_used_at INTEGER NOT NULL,
            expires_at   INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_trusted_devices_user ON trusted_devices (user_id);

        CREATE TABLE IF NOT EXISTS accounts
        (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id         INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            name            TEXT    NOT NULL,
            bank_id         INTEGER NOT NULL REFERENCES banks (id),
            account_type_id INTEGER NOT NULL REFERENCES account_types (id),
            initial_balance INTEGER NOT NULL DEFAULT 0,
            opening_date    TEXT,
            closed_at       TEXT,
            favorite_order  INTEGER,
            created_at      TEXT             DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS categories
        (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            name       TEXT    NOT NULL,
            icon       TEXT    NOT NULL,
            created_at TEXT    DEFAULT (datetime('now')),
            UNIQUE (user_id, name)
        );

        CREATE TABLE IF NOT EXISTS subcategories
        (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            category_id INTEGER NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
            name        TEXT    NOT NULL,
            created_at  TEXT    DEFAULT (datetime('now')),
            UNIQUE (category_id, name)
        );

        CREATE TABLE IF NOT EXISTS account_types
        (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id       INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            name          TEXT    NOT NULL,
            envelope_type TEXT,
            availability  TEXT,
            created_at    TEXT             DEFAULT (datetime('now')),
            UNIQUE (user_id, name)
        );

        CREATE TABLE IF NOT EXISTS stock_positions
        (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
            ticker     TEXT    NOT NULL,
            quantity   REAL    NOT NULL DEFAULT 0,
            avg_price  REAL    NOT NULL DEFAULT 0,
            updated_at TEXT             DEFAULT (datetime('now')),
            created_at TEXT             DEFAULT (datetime('now')),
            UNIQUE (account_id, ticker)
        );

        CREATE TABLE IF NOT EXISTS stock_operations
        (
            id                   INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id              INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            account_id           INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
            transaction_id       INTEGER REFERENCES transactions (id) ON DELETE CASCADE,
            fees_transaction_id  INTEGER REFERENCES transactions (id) ON DELETE SET NULL,
            ticker               TEXT    NOT NULL,
            type                 TEXT    NOT NULL CHECK (type IN (${sqlIn(STOCK_OPERATION_TYPES)})),
            quantity             REAL    NOT NULL,
            price_per_share      REAL    NOT NULL,
            fees                 INTEGER NOT NULL DEFAULT 0,
            date                 TEXT    NOT NULL,
            transfer_peer_id     INTEGER REFERENCES stock_operations (id) ON DELETE SET NULL,
            created_at           TEXT             DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_stock_txid ON stock_operations(transaction_id);
        CREATE INDEX IF NOT EXISTS idx_stock_ops_account_ticker ON stock_operations (account_id, ticker);

        CREATE TRIGGER IF NOT EXISTS stock_op_fees_cleanup
        AFTER DELETE ON stock_operations
        WHEN OLD.fees_transaction_id IS NOT NULL
        BEGIN
            DELETE FROM transactions WHERE id = OLD.fees_transaction_id;
        END;

        CREATE TABLE IF NOT EXISTS insurance_supports
        (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            account_id INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
            name       TEXT    NOT NULL,
            type       TEXT    NOT NULL CHECK (type IN (${sqlIn(INSURANCE_SUPPORT_TYPES)})),
            ticker     TEXT,
            created_at TEXT             DEFAULT (datetime('now')),
            UNIQUE (account_id, name)
        );

        CREATE TABLE IF NOT EXISTS insurance_operations
        (
            id                   INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id              INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            account_id           INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
            support_id           INTEGER NOT NULL REFERENCES insurance_supports (id) ON DELETE CASCADE,
            transaction_id       INTEGER REFERENCES transactions (id) ON DELETE SET NULL,
            fees_transaction_id          INTEGER REFERENCES transactions (id) ON DELETE SET NULL,
            social_fees_transaction_id   INTEGER REFERENCES transactions (id) ON DELETE SET NULL,
            type                         TEXT    NOT NULL CHECK (type IN (${sqlIn(INSURANCE_OPERATION_TYPES)})),
            amount                       INTEGER NOT NULL,
            fees                         INTEGER NOT NULL DEFAULT 0,
            social_fees                  INTEGER NOT NULL DEFAULT 0,
            date                         TEXT    NOT NULL,
            arbitrage_peer_id            INTEGER REFERENCES insurance_operations (id) ON DELETE SET NULL,
            created_at                   TEXT             DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_ins_ops_account ON insurance_operations (account_id);
        CREATE INDEX IF NOT EXISTS idx_ins_ops_support ON insurance_operations (support_id);
        CREATE INDEX IF NOT EXISTS idx_ins_ops_txid ON insurance_operations (transaction_id);

        CREATE TRIGGER IF NOT EXISTS insurance_op_fees_cleanup
        AFTER DELETE ON insurance_operations
        WHEN OLD.fees_transaction_id IS NOT NULL
        BEGIN
            DELETE FROM transactions WHERE id = OLD.fees_transaction_id;
        END;

        CREATE TRIGGER IF NOT EXISTS insurance_op_social_fees_cleanup
        AFTER DELETE ON insurance_operations
        WHEN OLD.social_fees_transaction_id IS NOT NULL
        BEGIN
            DELETE FROM transactions WHERE id = OLD.social_fees_transaction_id;
        END;

        CREATE TABLE IF NOT EXISTS stock_prices
        (
            ticker     TEXT PRIMARY KEY,
            price      REAL    NOT NULL,
            currency   TEXT NOT NULL DEFAULT 'EUR',
            fetched_at TEXT NOT NULL,
            name       TEXT
        );

        CREATE TABLE IF NOT EXISTS stock_price_history
        (
            ticker   TEXT NOT NULL,
            date     TEXT NOT NULL,
            price    REAL NOT NULL,
            currency TEXT NOT NULL DEFAULT 'EUR',
            PRIMARY KEY (ticker, date)
        );

        CREATE TABLE IF NOT EXISTS banks
        (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            name       TEXT UNIQUE NOT NULL,
            logo       TEXT,
            login_url  TEXT,
            logo_source TEXT,
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS payment_methods
        (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            name       TEXT    NOT NULL,
            icon       TEXT    NOT NULL DEFAULT '',
            created_at TEXT             DEFAULT (datetime('now')),
            UNIQUE (user_id, name)
        );

        CREATE TABLE IF NOT EXISTS transactions
        (
            id                    INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id               INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            account_id            INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
            type                  TEXT    NOT NULL CHECK (type IN (${sqlIn(TRANSACTION_TYPES)})),
            amount                INTEGER NOT NULL CHECK (amount > 0),
            description           TEXT    NOT NULL,
            subcategory_id        INTEGER REFERENCES subcategories (id),
            date                  TEXT    NOT NULL,
            transfer_peer_id      INTEGER REFERENCES transactions (id) ON DELETE SET NULL,
            validated             INTEGER NOT NULL DEFAULT 0,
            payment_method_id     INTEGER REFERENCES payment_methods (id),
            scheduled_id          INTEGER REFERENCES scheduled_transactions(id) ON DELETE SET NULL,
            notes                 TEXT,
            reimbursement_status  TEXT    CHECK (reimbursement_status IN (${sqlIn(REIMBURSEMENT_STATUSES)})),
            created_at            TEXT             DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, date DESC, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_tx_user_account_date ON transactions(user_id, account_id, date DESC);
        CREATE INDEX IF NOT EXISTS idx_tx_user_reimbursement_date ON transactions(user_id, reimbursement_status, date DESC);
        CREATE INDEX IF NOT EXISTS idx_tx_scheduled_id ON transactions(scheduled_id);

        CREATE TRIGGER IF NOT EXISTS tx_insurance_op_cleanup
        BEFORE DELETE ON transactions
        BEGIN
            DELETE FROM insurance_operations WHERE transaction_id = OLD.id;
        END;

        CREATE TABLE IF NOT EXISTS reimbursements
        (
            user_id               INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            transaction_id        INTEGER NOT NULL REFERENCES transactions (id) ON DELETE CASCADE,
            linked_transaction_id INTEGER NOT NULL REFERENCES transactions (id) ON DELETE CASCADE,
            attributed_amount     INTEGER CHECK (attributed_amount > 0),
            PRIMARY KEY (transaction_id, linked_transaction_id)
        );

        CREATE TABLE IF NOT EXISTS transaction_splits
        (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id        INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            transaction_id INTEGER NOT NULL REFERENCES transactions (id) ON DELETE CASCADE,
            subcategory_id INTEGER NOT NULL REFERENCES subcategories (id),
            amount         INTEGER NOT NULL CHECK (amount > 0)
        );

        CREATE INDEX IF NOT EXISTS idx_splits_txid ON transaction_splits(transaction_id);

        CREATE INDEX IF NOT EXISTS idx_reimbursements_linked ON reimbursements(linked_transaction_id);

        CREATE TABLE IF NOT EXISTS loans
        (
            id                INTEGER PRIMARY KEY AUTOINCREMENT,
            account_id        INTEGER NOT NULL UNIQUE REFERENCES accounts (id) ON DELETE CASCADE,
            user_id           INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            principal_amount  INTEGER NOT NULL CHECK (principal_amount > 0),
            interest_rate     REAL    NOT NULL CHECK (interest_rate >= 0),
            duration_months   INTEGER NOT NULL CHECK (duration_months > 0),
            start_date        TEXT    NOT NULL,
            monthly_payment    INTEGER NOT NULL,
            source_account_id  INTEGER NOT NULL REFERENCES accounts (id),
            deposit_account_id     INTEGER NOT NULL REFERENCES accounts (id),
            deposit_transaction_id INTEGER REFERENCES transactions (id) ON DELETE SET NULL,
            created_at             TEXT             DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS loan_installments
        (
            id                  INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id             INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            loan_id             INTEGER NOT NULL REFERENCES loans (id) ON DELETE CASCADE,
            installment_number  INTEGER NOT NULL,
            due_date            TEXT    NOT NULL,
            total_amount        INTEGER NOT NULL CHECK (total_amount > 0),
            principal_amount    INTEGER NOT NULL,
            interest_amount     INTEGER NOT NULL,
            transaction_id      INTEGER REFERENCES transactions (id) ON DELETE SET NULL,
            interest_transaction_id INTEGER REFERENCES transactions (id) ON DELETE SET NULL,
            UNIQUE (loan_id, installment_number)
        );

        CREATE TABLE IF NOT EXISTS loan_prepayments
        (
            id                       INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id                  INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            loan_id                  INTEGER NOT NULL REFERENCES loans (id) ON DELETE CASCADE,
            date                     TEXT    NOT NULL,
            amount                   INTEGER NOT NULL CHECK (amount > 0),
            mode                     TEXT    NOT NULL CHECK (mode IN ('duration', 'payment')),
            is_full                  INTEGER NOT NULL DEFAULT 0,
            transaction_id           INTEGER REFERENCES transactions (id) ON DELETE SET NULL,
            fees_transaction_id      INTEGER REFERENCES transactions (id) ON DELETE SET NULL,
            interest_transaction_id  INTEGER REFERENCES transactions (id) ON DELETE SET NULL,
            previous_monthly_payment INTEGER NOT NULL,
            replaced_installments    TEXT    NOT NULL, -- échéances remplacées (JSON), rétablies à l'annulation
            created_at               TEXT             DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_loan_prepayments_loan ON loan_prepayments(loan_id);
        CREATE INDEX IF NOT EXISTS idx_loan_prepayments_txid ON loan_prepayments(transaction_id);

        CREATE INDEX IF NOT EXISTS idx_loan_installments_txid ON loan_installments(transaction_id);

        CREATE TABLE IF NOT EXISTS tax_brackets
        (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            year             INTEGER NOT NULL,
            min_income_cents INTEGER NOT NULL,
            max_income_cents INTEGER,
            rate             REAL    NOT NULL,
            created_at       TEXT    DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_tax_brackets_year ON tax_brackets(year);

        CREATE TABLE IF NOT EXISTS tax_year_params
        (
            year                 INTEGER PRIMARY KEY,
            abattement_rate      REAL    NOT NULL DEFAULT 0.1,
            abattement_min_cents INTEGER NOT NULL,
            abattement_max_cents INTEGER NOT NULL,
            pass_cents           INTEGER NOT NULL,
            is_provisional       INTEGER NOT NULL DEFAULT 0,
            created_at           TEXT    DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS categorization_rules
        (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id        INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            pattern        TEXT    NOT NULL,
            subcategory_id INTEGER NOT NULL REFERENCES subcategories (id) ON DELETE CASCADE,
            sort_order     INTEGER NOT NULL DEFAULT 0
        );

        CREATE INDEX IF NOT EXISTS idx_cat_rules_user ON categorization_rules(user_id, sort_order);

        CREATE TABLE IF NOT EXISTS login_attempts
        (
            key      TEXT    PRIMARY KEY,
            count    INTEGER NOT NULL,
            reset_at INTEGER NOT NULL
        );
    `);
}
