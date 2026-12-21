// Stand-in for expo-sqlite on Node's built-in SQLite, so the real SQL in src/storage.ts is exercised.
import { DatabaseSync } from 'node:sqlite';

let failAt = -1;
let inserts = 0;
/** Make the n-th INSERT throw, to simulate the phone dying mid-write. -1 = never. */
export const failOnInsert = (n: number) => { failAt = n; inserts = 0; };

class DB {
  constructor(private d: DatabaseSync) {}
  async execAsync(sql: string) { this.d.exec(sql); }
  async runAsync(sql: string, ...p: any[]) { this.d.prepare(sql).run(...p); }
  async getFirstAsync<T>(sql: string, ...p: any[]) { return (this.d.prepare(sql).get(...p) ?? null) as T | null; }
  async getAllAsync<T>(sql: string, ...p: any[]) { return this.d.prepare(sql).all(...p) as T[]; }
  async prepareAsync(sql: string) {
    const st = this.d.prepare(sql);
    return {
      executeAsync: async (...p: any[]) => {
        if (/INSERT/i.test(sql) && failAt > 0 && ++inserts === failAt) throw new Error('simulated crash');
        st.run(...p);
      },
      finalizeAsync: async () => {},
    };
  }
  async withExclusiveTransactionAsync(task: (tx: DB) => Promise<void>) {
    this.d.exec('BEGIN');
    try { await task(this); this.d.exec('COMMIT'); } catch (e) { this.d.exec('ROLLBACK'); throw e; }
  }
}
export type SQLiteDatabase = DB;
const shared = new DatabaseSync(':memory:'); // one "phone" per test file
export async function openDatabaseAsync(_name: string) { return new DB(shared); }
/** A separate empty database, for tests that need a fresh phone. */
export const newMemoryDb = () => new DB(new DatabaseSync(':memory:'));
