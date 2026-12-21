// Numbered migrations: fresh install, upgrade from v1.5, re-run, crash mid-migration, data-loss guard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newMemoryDb } from '../mocks/expo-sqlite';
import { migrate, schemaVersion, MIGRATIONS, Migration } from '../../src/core/database/migrations';

const LATEST = MIGRATIONS[MIGRATIONS.length - 1].version;
const tables = async (db: any) => (await db.getAllAsync("SELECT name FROM sqlite_master WHERE type='table'")).map((r: any) => r.name);

test('fresh install reaches the latest version with every table', async () => {
  const db = newMemoryDb();
  assert.deepEqual(await migrate(db), { from: 0, to: LATEST });
  const t = await tables(db);
  for (const m of MIGRATIONS) for (const name of m.tables) assert.ok(t.includes(name), name);
  assert.equal(await schemaVersion(db), LATEST);
});

test('upgrade from a v1.5 phone keeps every entry and setting', async () => {
  const db = newMemoryDb();
  // exactly what v1.2–v1.5 created
  await db.execAsync(`CREATE TABLE txns (id TEXT PRIMARY KEY NOT NULL, date INTEGER NOT NULL, sms_id TEXT, json TEXT NOT NULL);
    CREATE INDEX txns_date ON txns(date); CREATE TABLE kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);`);
  for (let i = 0; i < 250; i++) await db.runAsync('INSERT INTO txns VALUES (?, ?, ?, ?)', 'sms-' + i, i, String(i), JSON.stringify({ id: 'sms-' + i, amount: i }));
  await db.runAsync("INSERT INTO kv VALUES ('rules', '{\"swiggy\":\"Food & Dining\"}')");
  assert.deepEqual(await migrate(db), { from: 0, to: LATEST });
  assert.equal((await db.getFirstAsync<any>('SELECT COUNT(*) n FROM txns')).n, 250);
  assert.equal((await db.getFirstAsync<any>("SELECT value FROM kv WHERE key='rules'")).value, '{"swiggy":"Food & Dining"}');
  const log = await db.getAllAsync<any>("SELECT entity_id, source FROM audit_log WHERE entity='schema'");
  assert.ok(log.some(r => r.entity_id === String(LATEST) && r.source === 'migration'), 'migration recorded in the audit log');
});

test('running again changes nothing', async () => {
  const db = newMemoryDb();
  await migrate(db);
  assert.deepEqual(await migrate(db), { from: LATEST, to: LATEST });
  assert.equal((await db.getFirstAsync<any>('SELECT COUNT(*) n FROM schema_migrations')).n, MIGRATIONS.length);
});

test('a migration that fails halfway leaves no trace (all or nothing)', async () => {
  const db = newMemoryDb();
  await migrate(db, MIGRATIONS.slice(0, 1));
  await db.runAsync('INSERT INTO txns VALUES (?, ?, ?, ?)', 'a', 1, null, '{}');
  const broken: Migration = { version: 2, name: 'broken', tables: ['half'], up: async tx => {
    await tx.execAsync('CREATE TABLE half (x INTEGER)');
    throw new Error('phone died');
  } };
  await assert.rejects(() => migrate(db, [MIGRATIONS[0], broken]), /phone died/);
  assert.equal(await schemaVersion(db), 1);
  assert.ok(!(await tables(db)).includes('half'), 'partial table rolled back');
  assert.equal((await db.getFirstAsync<any>('SELECT COUNT(*) n FROM txns')).n, 1);
  // and the real migration 2 still applies afterwards
  assert.deepEqual(await migrate(db), { from: 1, to: LATEST });
});

test('a migration that would lose transactions is refused', async () => {
  const db = newMemoryDb();
  await migrate(db, MIGRATIONS.slice(0, 1));
  await db.runAsync('INSERT INTO txns VALUES (?, ?, ?, ?)', 'keep', 1, null, '{}');
  const lossy: Migration = { version: 2, name: 'lossy', tables: [], up: async tx => { await tx.execAsync('DELETE FROM txns'); } };
  await assert.rejects(() => migrate(db, [MIGRATIONS[0], lossy]), /would lose 1 transactions/);
  assert.equal((await db.getFirstAsync<any>('SELECT COUNT(*) n FROM txns')).n, 1);
  assert.equal(await schemaVersion(db), 1);
});

test('new tables reject invalid money values', async () => {
  const db = newMemoryDb();
  await migrate(db);
  await assert.rejects(() => db.runAsync("INSERT INTO budgets (id, category, amount_paise, start_date, created_at, updated_at) VALUES ('b', 'Food', 0, 1, 1, 1)"));
  await assert.rejects(() => db.runAsync("INSERT INTO loans (id, name, principal_paise, annual_rate_bp, tenure_months, start_date, emi_paise, created_at, updated_at) VALUES ('l', 'Car', -5, 900, 60, 1, 100, 1, 1)"));
  await db.runAsync("INSERT INTO budgets (id, category, amount_paise, start_date, created_at, updated_at) VALUES ('b', 'Food', 500000, 1, 1, 1)");
});
