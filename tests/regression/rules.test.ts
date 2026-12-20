// Preserve: merchant rules, transaction review, duplicate detection, change detection on save.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entry, sms } from '../helpers';
import { payeeKey, isGenericPayee } from '../../src/payee';
import { applyRule, mergeTxns } from '../../src/merge';
import { reviewGroups, setPayeeCategory, withRule } from '../../src/review';
import { diffTxns } from '../../src/storeDiff';

test('same payee matched across name styles', () => {
  assert.equal(payeeKey('V B V Sreeja'), payeeKey('VBV SREEJA'));
  assert.equal(payeeKey('vbvsreeja@okaxis'), payeeKey('V B V Sreeja'));
  assert.notEqual(payeeKey('9876543210@ybl'), payeeKey('9876543211@ybl'));
  assert.ok(isGenericPayee('UPI payment') && isGenericPayee('Bank credit') && !isGenericPayee('Swiggy'));
});
test('a category default applies to NEW entries only; earlier and hand-picked entries untouched', () => {
  const rules = withRule({ 'v b v sreeja': 'Old' }, 'V B V Sreeja', 'Transfers');
  assert.deepEqual(Object.keys(rules), ['vbvsreeja']);
  assert.equal(applyRule(entry('n', 'vbvsreeja@okaxis', 'Others'), rules).category, 'Transfers');
  assert.equal(applyRule(entry('m', 'V B V Sreeja', 'Food', { userEdited: true }), rules).category, 'Food');
  const income = withRule({}, 'MS Gold And Diamonds', 'Salary');
  assert.equal(applyRule(entry('s', 'MS GOLD AND DIAMONDS', 'Received', { type: 'credit' }), income).category, 'Salary');
  assert.equal(applyRule(entry('d', 'MS GOLD AND DIAMONDS', 'Others'), income).category, 'Others', 'income category never on a payment');
});
test('review flags differing, mixed and unsorted payees; changes only on confirm', () => {
  const old = [entry('a', 'V B V Sreeja', 'Others'), entry('b', 'VBV SREEJA', 'Groceries', { userEdited: true }), entry('c', 'V B V Sreeja', 'Health')];
  const rules = withRule({}, 'V B V Sreeja', 'Transfers');
  const g = reviewGroups(old, rules).find(x => x.key === 'vbvsreeja')!;
  assert.equal(g.issue, 'rule'); assert.equal(g.count, 3); assert.equal(g.handSet, 1);
  const r = setPayeeCategory(old, 'V B V Sreeja', 'debit', 'Transfers');
  assert.equal(r.changed, 2); assert.equal(r.kept, 1); assert.equal(r.txns[1].category, 'Groceries');
  assert.equal(reviewGroups([entry('x', 'Lulu', 'Groceries'), entry('y', 'LULU', 'Shopping')], {})[0].issue, 'mixed');
  assert.equal(reviewGroups([entry('u', 'Ramesh K', 'Others')], {})[0].issue, 'unsorted');
  assert.equal(reviewGroups([entry('g', 'UPI payment', 'Others')], {}).length, 0);
});
test('duplicates: same SMS, same reference, and SMS+email of one payment are added once', () => {
  const a = sms('VK-FEDBNK', 'Rs 120.00 debited from your A/c XX1234 to VPA x@ybl on 01-11-2026. Ref 530544443333', 1_000_000)!;
  const sameRef = { ...a, id: 'sms-other', smsId: 'other' };
  const email = { ...a, id: 'mail-1', smsId: 'mail-1', ref: undefined, source: 'email' as const, date: a.date + 5 * 60000 };
  const { merged, added } = mergeTxns([], [a, a, sameRef, email]);
  assert.equal(added, 1); assert.equal(merged.length, 1);
});
test('saving writes only what changed', () => {
  const all = Array.from({ length: 3000 }, (_, i) => entry('s' + i, 'X', 'Others', { amount: i + 1 }));
  const r = diffTxns(new Map(), all);
  assert.equal(r.upserts.length, 3000);
  assert.equal(diffTxns(r.cache, all).upserts.length, 0);
  const edited = all.map(x => (x.id === 's42' ? { ...x, note: 'medicine' } : x));
  assert.deepEqual(diffTxns(r.cache, edited).upserts.map(u => u.id), ['s42']);
  assert.deepEqual(diffTxns(r.cache, all.filter(x => x.id !== 's7')).deletes, ['s7']);
});
