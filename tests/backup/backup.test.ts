// Preserve: JSON export and restore (format used for Drive backup and backup files).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBackup, parseBackup } from '../../src/backupFormat';
import { entry } from '../helpers';

const snap = {
  txns: Array.from({ length: 3000 }, (_, i) => entry('s' + i, 'Shop ' + i, 'Others', { amount: i + 1, note: i === 42 ? 'medicine' : undefined })),
  rules: { swiggy: 'Food & Dining' },
  cats: [{ name: 'House rent', icon: '🏠', color: '#fff', income: false, custom: true as const }],
  lastScan: 123, mailLastScan: 456,
  accounts: [{ id: 'fed', name: 'Federal', kind: 'bank' as const, opening: 0, openingAt: 0 }],
};
test('backup keeps every entry, narration, rule, category, account and scan date', () => {
  const back = parseBackup(makeBackup(snap));
  assert.equal(back.txns.length, 3000);
  assert.equal(back.txns[42].note, 'medicine');
  assert.equal(back.rules.swiggy, 'Food & Dining');
  assert.equal(back.cats[0].name, 'House rent');
  assert.equal(back.accounts![0].id, 'fed');
  assert.equal(back.lastScan, 123); assert.equal(back.mailLastScan, 456);
  assert.ok(back.createdAt > 0);
});
test('older backups without accounts still restore', () => {
  const { accounts, ...old } = snap;
  assert.deepEqual(parseBackup(makeBackup(old as any)).accounts, []);
});
for (const [label, text, msg] of [
  ['wrong JSON', '{"hello":1}', /not a Kanakku backup/],
  ['not JSON', 'not json', /not a Kanakku backup/],
  ['newer version', JSON.stringify({ app: 'kanakku', format: 99, txns: [] }), /newer Kanakku/],
] as const) test(`refuses ${label}`, () => assert.throws(() => parseBackup(text), msg));
