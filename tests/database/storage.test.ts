// Preserve: existing database migration compatibility (old storage -> SQLite), saves, restore.
// Runs the real src/storage.ts against SQLite (see tests/mocks/expo-sqlite.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { store } from '../mocks/async-storage';
import { failOnInsert } from '../mocks/expo-sqlite';

const old = Array.from({ length: 500 }, (_, i) => ({
  id: 'sms-' + i, smsId: String(i), date: 1_760_000_000_000 + i * 60000, amount: 100 + i, type: 'debit',
  merchant: 'Shop ' + i, mode: 'UPI', category: 'Others', note: i === 7 ? 'gift' : undefined,
}));
store.set('kanakku.txns.v1', JSON.stringify(old));
store.set('kanakku.rules.v1', JSON.stringify({ 'v b v sreeja': 'Transfers' }));
store.set('kanakku.lastScan.v1', '1762000000000');
store.set('kanakku.customCats.v1', JSON.stringify([{ name: 'House rent', icon: '🏠', color: '#fff', income: false, custom: true }]));
store.set('kanakku.mail.v1', JSON.stringify({ account: 'me@gmail.com', lastScan: 1762000001000 }));

test('crash during the move keeps the old data untouched', async () => {
  failOnInsert(250);
  const S1 = await import('../../src/storage');
  await assert.rejects(() => S1.loadAll());
  assert.ok(store.has('kanakku.txns.v1'));
  failOnInsert(-1);
});

test('after restart, everything moves across once and is kept', async () => {
  const S = await import('../../src/storage'); // next open retries the move
  const d = await S.loadAll();
  assert.equal(d.txns.length, 500, 'no entry lost or duplicated');
  assert.equal(d.txns.find(t => t.id === 'sms-7')?.note, 'gift');
  assert.equal(d.rules['v b v sreeja'], 'Transfers');
  assert.equal(d.cats[0]?.name, 'House rent');
  assert.equal(d.lastScan, 1762000000000);
  const m = await S.loadMail();
  assert.equal(m.account, 'me@gmail.com');
  assert.ok(!store.has('kanakku.txns.v1'), 'old copy removed only after success');
  assert.ok(d.txns[0].date >= d.txns[1].date, 'newest first');

  // edit + delete + add, with two overlapping saves
  const next = [{ ...d.txns[0], note: 'edited' }, ...d.txns.slice(1).filter(t => t.id !== 'sms-3'),
    { ...d.txns[1], id: 'cash-1', smsId: undefined, manual: true }];
  await Promise.all([S.saveTxns(next), S.saveTxns(next)]);
  const again = await S.loadAll();
  assert.equal(again.txns.length, 500);
  assert.ok(again.txns.some(t => t.id === 'cash-1'));
  assert.ok(!again.txns.some(t => t.id === 'sms-3'));
  assert.equal(again.txns.find(t => t.id === d.txns[0].id)?.note, 'edited');

  // restore replaces entries, keeps Gmail connection; accounts restored
  const snap = await S.snapshot();
  await S.replaceAll({ ...snap, txns: snap.txns.slice(0, 10), accounts: [{ id: 'fed', name: 'Federal', kind: 'bank', opening: 0, openingAt: 0 }] });
  assert.equal((await S.loadAll()).txns.length, 10);
  assert.equal((await S.loadMail()).account, 'me@gmail.com');
  assert.equal((await S.loadAccounts())[0].id, 'fed');

  await S.saveBackupState({ enabled: true, account: 'me@gmail.com', lastBackup: 5 });
  assert.equal((await S.loadBackupState()).lastBackup, 5);
});
