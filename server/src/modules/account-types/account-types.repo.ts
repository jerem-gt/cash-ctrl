import type { Database } from 'better-sqlite3';

import type { AccountType, AccountTypeWithCount } from './account-types.types.js';

type AccountTypeInput = Pick<AccountType, 'name' | 'envelope_type' | 'availability'>;

export function createAccountTypesRepo(db: Database, userId: number) {
  const getAllStmt = db.prepare<{ userId: number }, AccountTypeWithCount>(`
    SELECT at.*, COUNT(a.id) as acc_count
    FROM account_types at
    LEFT JOIN accounts a ON a.account_type_id = at.id AND a.user_id = :userId
    WHERE at.user_id = :userId
    GROUP BY at.id
    ORDER BY at.created_at
  `);
  const getByIdStmt = db.prepare<{ id: number; userId: number }, AccountType>(
    'SELECT * FROM account_types WHERE id = :id AND user_id = :userId',
  );
  const deleteStmt = db.prepare('DELETE FROM account_types WHERE id = :id AND user_id = :userId');
  const createStmt = db.prepare(
    'INSERT INTO account_types (user_id, name, envelope_type, availability) VALUES (:userId, :name, :envelope_type, :availability)',
  );
  const updateStmt = db.prepare(
    'UPDATE account_types SET name = :name, envelope_type = :envelope_type, availability = :availability WHERE id = :id AND user_id = :userId',
  );

  return {
    getAll: () => getAllStmt.all({ userId }),

    getById: (id: number) => getByIdStmt.get({ id, userId }),

    create: (input: AccountTypeInput) => createStmt.run({ userId, ...input }),

    update: (id: number, input: AccountTypeInput) => updateStmt.run({ id, userId, ...input }),

    delete: (id: number) => deleteStmt.run({ id, userId }),
  };
}
