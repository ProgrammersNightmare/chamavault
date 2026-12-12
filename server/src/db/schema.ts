import { db } from './database.js';

export function initializeSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS chamas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL UNIQUE,
      contribution_amount INTEGER NOT NULL CHECK (contribution_amount > 0),
      interest_rate_percent REAL NOT NULL DEFAULT 10.0 CHECK (interest_rate_percent >= 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chama_id INTEGER NOT NULL REFERENCES chamas(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('CHAIR', 'TREASURER', 'MEMBER')),
      member_balance INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS chama_memberships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      chama_id INTEGER NOT NULL REFERENCES chamas(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('CHAIR', 'TREASURER', 'MEMBER')),
      member_balance INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, chama_id)
    );

    CREATE TABLE IF NOT EXISTS loans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chama_id INTEGER NOT NULL REFERENCES chamas(id) ON DELETE CASCADE,
      member_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      principal_amount INTEGER NOT NULL CHECK (principal_amount > 0),
      interest_amount INTEGER NOT NULL CHECK (interest_amount >= 0),
      total_repayable INTEGER NOT NULL CHECK (total_repayable > 0),
      amount_repaid INTEGER NOT NULL DEFAULT 0 CHECK (amount_repaid >= 0),
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CLEARED')),
      purpose TEXT NOT NULL DEFAULT '',
      approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ledger_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chama_id INTEGER NOT NULL REFERENCES chamas(id) ON DELETE CASCADE,
      member_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      loan_id INTEGER REFERENCES loans(id) ON DELETE SET NULL,
      recorded_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      entry_type TEXT NOT NULL CHECK (entry_type IN ('CONTRIBUTION', 'LOAN_DISBURSEMENT', 'LOAN_REPAYMENT', 'PENALTY', 'EXPENSE')),
      direction TEXT NOT NULL CHECK (direction IN ('INFLOW', 'OUTFLOW')),
      amount INTEGER NOT NULL CHECK (amount > 0),
      reference_code TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    INSERT OR IGNORE INTO chama_memberships (user_id, chama_id, role, member_balance, status)
    SELECT id, chama_id, role, member_balance, status FROM users;

    CREATE INDEX IF NOT EXISTS idx_users_chama ON users(chama_id);
    CREATE INDEX IF NOT EXISTS idx_memberships_user ON chama_memberships(user_id);
    CREATE INDEX IF NOT EXISTS idx_memberships_chama ON chama_memberships(chama_id);
    CREATE INDEX IF NOT EXISTS idx_ledger_chama_created ON ledger_entries(chama_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ledger_loan ON ledger_entries(loan_id);
    CREATE INDEX IF NOT EXISTS idx_loans_chama_status ON loans(chama_id, status);
  `);
}