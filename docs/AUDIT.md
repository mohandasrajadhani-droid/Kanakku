# Kanakku v1.5.0 — Source audit (Phase 1)

Audited: commit `536a83b` (v1.5.0), 20 Dec 2026. 4,060 lines of app code (excluding lock file and images).

## 1. Architecture as it stands

| Area | Files | Notes |
|---|---|---|
| App shell, all screens, state | `App.tsx` (918 lines) | One component holds Overview, Transactions, entry sheets, backup, Gmail, review. Accounts screen is separate. |
| Shared UI | `src/kit.tsx`, `src/ui.ts` | Bottom sheet (in-screen, keyboard-aware), buttons, chips, styles, ₹ formatting (Indian grouping). |
| SMS reading | `src/sms.ts` | `react-native-get-sms-android`, READ_SMS runtime permission. |
| Parsing | `src/parser.ts`, `src/mailtext.ts` | SMS + email → transaction. Amount, debit/credit, payee, mode, bank, last digits, UPI ref. |
| Categories | `src/categories.ts` | 20 built-in categories with keyword matching + custom categories. |
| Rules / payees | `src/merge.ts`, `src/payee.ts`, `src/review.ts` | Payee-key matching, category defaults for new entries, review groups. |
| Duplicates | `src/merge.ts` | Same SMS id, same ref+amount, SMS↔email within 20 min. |
| Accounts | `src/accounts.ts`, `src/AccountsView.tsx`, `src/balanceCheck.ts` | Bank/card/cash/wallet, balances, transfers, balance SMS, missed-call numbers. |
| Gmail | `src/gmail.ts`, `src/google.ts` | Google Sign-In (native), read-only scope, up to 400 messages per read. |
| Database | `src/storage.ts`, `src/storeDiff.ts` | Expo SQLite `kanakku.db`: `txns` (row per entry, JSON body) + `kv`. Changed-rows-only saves, serialised writes. |
| Backup | `src/backupFormat.ts`, `src/drive.ts` | JSON format v1; Drive `appDataFolder`, keep 5; share file; restore from file. |
| Build | `app.config.js`, `plugins/withFixedSigning.js`, `.github/workflows/build-apk.yml` | Expo SDK 54, RN 0.81 (old architecture), APK on push to `main`. |

## 2. The 18 functions to preserve — status and test coverage

| # | Function | Status | Where | Automated tests |
|---|---|---|---|---|
| 1 | SMS transaction scanning | Working | `sms.ts`, `App.runScan` | Parsing covered; the Android SMS read itself needs a phone |
| 2 | Gmail transaction imports | Working (needs Google setup, weekly re-sign-in in testing mode) | `gmail.ts`, `google.ts` | `tests/parser/email.test.ts` |
| 3 | Transaction parsing | Working | `parser.ts` | 7 debit, 14 credit, 8 skipped wordings |
| 4 | Duplicate detection | Working | `merge.ts` | `tests/regression/rules.test.ts` |
| 5 | Debit / credit classification | Working | `parser.ts` | sms tests |
| 6 | Automatic categorisation | Working | `categories.ts` | sms tests (food, shopping, bills, fuel, cash, salary, refund) |
| 7 | Merchant rules | Working; v1.5 applies to new entries only | `merge.ts`, `review.ts` | rules tests |
| 8 | Manual entry | Working (paid/received, narration, account) | `App.addEntry` | UI only |
| 9 | Custom categories | Working | `App`, `categories.ts` | backup test (kept in backups) |
| 10 | Bank, card, cash, wallet accounts | Working | `accounts.ts`, `AccountsView.tsx` | `tests/accounts` |
| 11 | Account balances | Working | `balanceOf` | 4 balance cases |
| 12 | Own-account transfers | Working | `markSelfTransfers` | 4 cases incl. hand-edits and manual entries |
| 13 | Bank balance SMS | Working | `parseBalanceAlert`, `extractBalance` | 6 wordings + reply flow |
| 14 | Transaction review | Working | `review.ts`, `ReviewView.tsx` | review test |
| 15 | CSV export | Working, see issue A6 | `App.exportCsv` | — |
| 16 | Google Drive backup | Working; needs Drive API switched on in the Google project | `drive.ts` | format tests |
| 17 | JSON export / restore | Working | `backupFormat.ts`, `storage.replaceAll` | `tests/backup`, `tests/database` |
| 18 | Database migration compatibility | Working (old storage → SQLite, crash-safe) | `storage.migrateFromOldStorage` | `tests/database` (500 entries, crash halfway, restart) |

Total: **72 automated tests**, all passing. Run with `npm test`; the GitHub build now refuses to produce an APK if any test or the type check fails.

## 3. Problems found

Severity: **High** = risk to data or security; **Medium** = wrong numbers or slowdowns users will notice; **Low** = polish.

| ID | Severity | Problem | Planned fix |
|---|---|---|---|
| A1 | High | Release APK is signed with the public Expo debug key, and the key + passwords are in the public repo. Anyone could sign an "update" that installs over Kanakku. | Phase 2: private release key held in GitHub secrets. Needs a one-time reinstall (backup → install → restore). |
| A2 | High | Backups (Drive and file) are plain JSON. | Phase 6: encrypted backups with a passphrase; old plain backups still restorable. |
| A3 | High | No app lock. | Phase 6: optional PIN / fingerprint. |
| A4 | Medium | No schema version or numbered migrations; only a `migrated.v1` flag. Adding budgets, bills, loans needs real migrations. | Phase 2: `schema_version` table, numbered, atomic, validated, documented migrations. |
| A5 | Medium | Transfer detection compares every entry with every other one. Measured: 6,000 entries ≈ 0.16 s on a computer, roughly 1–1.5 s on a phone, run on every message read and account change. | Phase 2: time-window matching (linear). |
| A6 | Medium | CSV export is shared as one long text message; some apps cut it off. | Phase 5 (reports): proper `.csv` file with date range. |
| A7 | Medium | Entries edited by hand before v1.3 have no "edited" mark, so they cannot be told apart from automatic ones. | Kept as-is (no safe way to recover); review screen asks before any change. |
| A8 | Medium | Before v1.5, "Use for all" overwrote earlier entries, including hand-picked ones. Fixed in v1.5; past changes cannot be undone. | — |
| A9 | Medium | Gmail sign-in expires weekly while the Google project is in Testing. | Phase 6 note: move the Google project to production. |
| A10 | Low | `App.tsx` is a 918-line single component. | Phase 3: feature modules + React Navigation (Home, Activity, Accounts, Reports, More). |
| A11 | Low | CI runs `expo install --fix`, which can change library versions between builds. | Phase 2: pinned versions, `npm ci`. |
| A12 | Low | GitHub Actions versions warn about deprecation (Node 20 runners). | Phase 2. |
| A13 | Low | No English/Malayalam text system; all text is English in code. | Phase 5. |
| A14 | Low | Old storage library (`async-storage`) is still bundled, only for the one-time move. | Keep until Phase 7, then remove. |

Fixed during this audit:
- Database open is now retried if it failed (e.g. an interrupted move from old storage), instead of failing until the app is restarted.

Not a problem (checked):
- Google tokens are kept by Google Play services, not by Kanakku; the app never writes them to its own storage or logs.
- No `console.log` of financial data anywhere in the app.
- Overlapping message reads and edits cannot overwrite each other (fixed in v1.4.1, covered by the serialised save test).

## 4. Phase 2 results (v1.6.0)
- **A1 fixed:** private RSA-4096 release key; held only in GitHub secrets and the owner's offline copy. The public key file was removed from the repo; the build stops if the secrets are missing and logs only the public fingerprint.
- **A4 fixed:** numbered, atomic, validated migrations (`docs/MIGRATIONS.md`); migration 2 adds budgets, bills, loans, EMI schedule, goals, notifications, attachments, sync metadata, audit log.
- **A5 fixed:** transfer matching only compares entries within 3 hours of each other. 6,000 entries: 162 ms → 3 ms; identical results checked on 200 random data sets.
- **A11 fixed:** `npm ci` from the lock file; no automatic version changes in CI.
- A12 (action runtime warnings) left as-is: the v4 actions still work; to be moved when newer major versions are confirmed.
- Tests: 78.

## 5. Phase 2 plan (as agreed)

1. **Signing (A1)** — create a private release key, store it as GitHub secrets, remove `credentials/kanakku.keystore` and the passwords from the code. One reinstall needed; the backup file / Drive restore carries all data across.
2. **Migrations (A4)** — `schema_version` table; migration 1 = current schema (no data change); migration 2 = new tables (budgets, bills, loans, EMI schedule, goals, notifications, attachments, sync metadata, audit log). Each migration in one transaction, with row counts checked before commit.
3. **Transfer matching speed (A5)**, **pinned builds (A11, A12)**.
4. Release v1.6.0 with the same screens.
