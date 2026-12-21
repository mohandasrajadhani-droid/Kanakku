# Database migrations (kanakku.db)

Code: `src/core/database/migrations.ts`. Runner: `migrate()`, called every time the database opens (`src/storage.ts`), before the one-time move from pre-v1.2 storage.

## How they run
- The table `schema_migrations(version, name, applied_at)` records what has been applied. Version 0 = a database from before v1.6.
- Each pending migration runs in **one exclusive transaction**. Inside it, after the changes and **before commit**, the runner checks:
  1. the number of rows in `txns` did not go down;
  2. every table the migration lists in `tables` exists.
  If either check fails, or anything throws, the transaction rolls back: the database stays at the previous version, unchanged.
- A successful migration adds one row to `audit_log` (`entity = 'schema'`, `source = 'migration'`).
- If opening fails, the next attempt retries (no restart needed).
- Money in new tables is whole **paise** (`INTEGER`), interest rates in **basis points** (1% = 100). Transactions keep their existing format (rupees in the JSON body) so v1.5 data is untouched.

## Rules for new migrations
1. Never edit or renumber a migration that has shipped. Add the next number.
2. List every table it must leave behind in `tables`.
3. Prefer `CREATE … IF NOT EXISTS` and additive changes. Removing or rewriting user data needs its own validation and an audit row per change.
4. Add a test in `tests/database/migrations.test.ts`: fresh install, upgrade from the previous version, and a failure case.

## History

### 1 — baseline (v1.6.0)
Tables used by v1.2–v1.5, created only if missing: `txns(id, date, sms_id, json)` with index on `date`; `kv(key, value)` for settings, rules, categories, accounts, mail/backup state and balance alerts. On an existing phone this changes nothing; it only records version 1.

### 2 — planning and safety tables (v1.6.0)
| Table | Purpose | Key checks |
|---|---|---|
| `budgets` | monthly / yearly limit per category | `amount_paise > 0`, `alert_percent` 1–100 |
| `bills` | bills with due dates (manual, from email or SMS) | repeat ∈ none/monthly/quarterly/yearly; status ∈ due/paid/skipped; one bill per `(source, source_ref)` |
| `loans` | loans with principal, rate (bp), tenure, EMI | all amounts > 0 |
| `emi_schedule` | one row per instalment: principal, interest, balance | belongs to a loan (deleted with it) |
| `goals`, `goal_contributions` | savings goals and money put towards them | target > 0 |
| `notifications` | scheduled reminders and their Android id | kind ∈ bill/emi/budget/goal/backup/other |
| `attachments` | receipt photos/files linked to an entry | — |
| `sync_meta` | optional cloud sync state | — |
| `audit_log` | who/what changed a record, before/after | source ∈ user/auto/restore/migration |

No existing data is changed by migration 2.
