/**
 * Numbered database migrations for kanakku.db.
 *
 * Rules (see docs/MIGRATIONS.md):
 *  - Never edit a migration that has shipped; add a new one.
 *  - Each migration runs inside one exclusive transaction: all of it or none of it.
 *  - Before committing, the runner checks that no transaction rows were lost and that
 *    every table the migration promises exists. If a check fails, everything is rolled back.
 *  - Money in new tables is stored as whole paise (INTEGER) so totals never drift.
 */

/** The part of expo-sqlite the migrations use (kept small so tests can run on Node's SQLite). */
export interface MigrationDb {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: any[]): Promise<unknown>;
  getFirstAsync<T>(sql: string, ...params: any[]): Promise<T | null>;
  getAllAsync<T>(sql: string, ...params: any[]): Promise<T[]>;
  withExclusiveTransactionAsync(task: (tx: any) => Promise<void>): Promise<void>;
}

export interface Migration {
  version: number;
  name: string;
  /** Tables that must exist after this migration. */
  tables: string[];
  up: (tx: MigrationDb) => Promise<void>;
}

const now = () => Date.now();

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'baseline: transactions and settings (schema used by v1.2–v1.5)',
    tables: ['txns', 'kv'],
    up: async tx => {
      await tx.execAsync(`
        CREATE TABLE IF NOT EXISTS txns (id TEXT PRIMARY KEY NOT NULL, date INTEGER NOT NULL, sms_id TEXT, json TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS txns_date ON txns(date);
        CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
      `);
    },
  },
  {
    version: 2,
    name: 'budgets, bills, loans and EMI, goals, notifications, attachments, sync and audit',
    tables: ['budgets', 'bills', 'loans', 'emi_schedule', 'goals', 'goal_contributions', 'notifications', 'attachments', 'sync_meta', 'audit_log'],
    up: async tx => {
      await tx.execAsync(`
        CREATE TABLE IF NOT EXISTS budgets (
          id TEXT PRIMARY KEY NOT NULL,
          category TEXT NOT NULL,
          period TEXT NOT NULL DEFAULT 'month' CHECK (period IN ('month', 'year')),
          amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
          start_date INTEGER NOT NULL,
          end_date INTEGER,
          alert_percent INTEGER NOT NULL DEFAULT 80 CHECK (alert_percent BETWEEN 1 AND 100),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS budgets_category ON budgets(category);

        CREATE TABLE IF NOT EXISTS bills (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          payee TEXT,
          category TEXT,
          account_id TEXT,
          amount_paise INTEGER CHECK (amount_paise IS NULL OR amount_paise >= 0),
          due_date INTEGER NOT NULL,
          repeat TEXT NOT NULL DEFAULT 'none' CHECK (repeat IN ('none', 'monthly', 'quarterly', 'yearly')),
          remind_days INTEGER NOT NULL DEFAULT 3 CHECK (remind_days BETWEEN 0 AND 30),
          status TEXT NOT NULL DEFAULT 'due' CHECK (status IN ('due', 'paid', 'skipped')),
          paid_txn_id TEXT,
          source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'email', 'sms')),
          source_ref TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS bills_due ON bills(due_date);
        CREATE UNIQUE INDEX IF NOT EXISTS bills_source ON bills(source, source_ref) WHERE source_ref IS NOT NULL;

        CREATE TABLE IF NOT EXISTS loans (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          lender TEXT,
          kind TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('home', 'vehicle', 'personal', 'gold', 'education', 'other')),
          principal_paise INTEGER NOT NULL CHECK (principal_paise > 0),
          annual_rate_bp INTEGER NOT NULL CHECK (annual_rate_bp >= 0),
          tenure_months INTEGER NOT NULL CHECK (tenure_months > 0),
          start_date INTEGER NOT NULL,
          emi_paise INTEGER NOT NULL CHECK (emi_paise > 0),
          account_id TEXT,
          payee_key TEXT,
          status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS emi_schedule (
          loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
          installment INTEGER NOT NULL CHECK (installment > 0),
          due_date INTEGER NOT NULL,
          principal_paise INTEGER NOT NULL CHECK (principal_paise >= 0),
          interest_paise INTEGER NOT NULL CHECK (interest_paise >= 0),
          balance_paise INTEGER NOT NULL CHECK (balance_paise >= 0),
          paid_txn_id TEXT,
          PRIMARY KEY (loan_id, installment)
        );
        CREATE INDEX IF NOT EXISTS emi_due ON emi_schedule(due_date);

        CREATE TABLE IF NOT EXISTS goals (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          target_paise INTEGER NOT NULL CHECK (target_paise > 0),
          target_date INTEGER,
          account_id TEXT,
          status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'reached', 'archived')),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS goal_contributions (
          id TEXT PRIMARY KEY NOT NULL,
          goal_id TEXT NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
          amount_paise INTEGER NOT NULL CHECK (amount_paise <> 0),
          date INTEGER NOT NULL,
          txn_id TEXT,
          note TEXT
        );
        CREATE INDEX IF NOT EXISTS goal_contrib_goal ON goal_contributions(goal_id);

        CREATE TABLE IF NOT EXISTS notifications (
          id TEXT PRIMARY KEY NOT NULL,
          kind TEXT NOT NULL CHECK (kind IN ('bill', 'emi', 'budget', 'goal', 'backup', 'other')),
          ref_id TEXT,
          fire_at INTEGER NOT NULL,
          os_id TEXT,
          status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'sent', 'cancelled')),
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS notifications_fire ON notifications(fire_at);

        CREATE TABLE IF NOT EXISTS attachments (
          id TEXT PRIMARY KEY NOT NULL,
          txn_id TEXT NOT NULL,
          uri TEXT NOT NULL,
          mime TEXT,
          size_bytes INTEGER CHECK (size_bytes IS NULL OR size_bytes >= 0),
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS attachments_txn ON attachments(txn_id);

        CREATE TABLE IF NOT EXISTS sync_meta (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_log (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          at INTEGER NOT NULL,
          entity TEXT NOT NULL,
          entity_id TEXT,
          action TEXT NOT NULL,
          source TEXT NOT NULL CHECK (source IN ('user', 'auto', 'restore', 'migration')),
          before_json TEXT,
          after_json TEXT
        );
        CREATE INDEX IF NOT EXISTS audit_entity ON audit_log(entity, entity_id);
      `);
    },
  },
];

async function tableExists(db: MigrationDb, name: string) {
  return !!(await db.getFirstAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", name));
}
async function txnCount(db: MigrationDb) {
  if (!(await tableExists(db, 'txns'))) return 0;
  return (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM txns'))?.n ?? 0;
}

export async function schemaVersion(db: MigrationDb): Promise<number> {
  if (!(await tableExists(db, 'schema_migrations'))) return 0;
  return (await db.getFirstAsync<{ v: number | null }>('SELECT MAX(version) AS v FROM schema_migrations'))?.v ?? 0;
}

/** Brings the database up to the latest version. Returns the versions it moved between. */
export async function migrate(db: MigrationDb, list: Migration[] = MIGRATIONS): Promise<{ from: number; to: number }> {
  await db.execAsync('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY NOT NULL, name TEXT NOT NULL, applied_at INTEGER NOT NULL)');
  const from = await schemaVersion(db);
  let to = from;
  for (const m of [...list].sort((a, b) => a.version - b.version)) {
    if (m.version <= to) continue;
    await db.withExclusiveTransactionAsync(async tx => {
      const before = await txnCount(tx);
      await m.up(tx);
      // Validate before committing: nothing lost, everything promised is there.
      const after = await txnCount(tx);
      if (after < before) throw new Error(`Migration ${m.version} would lose ${before - after} transactions; nothing was changed.`);
      for (const t of m.tables) if (!(await tableExists(tx, t))) throw new Error(`Migration ${m.version} did not create table ${t}; nothing was changed.`);
      await tx.runAsync('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)', m.version, m.name, now());
      if (await tableExists(tx, 'audit_log')) {
        await tx.runAsync('INSERT INTO audit_log (at, entity, entity_id, action, source, after_json) VALUES (?, ?, ?, ?, ?, ?)',
          now(), 'schema', String(m.version), 'migrate', 'migration', JSON.stringify({ name: m.name, txns: after }));
      }
    });
    to = m.version;
  }
  return { from, to };
}
