// Preserve: accounts, balance calculations, own-account transfers, bank balance SMS, balance check numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sms, day } from '../helpers';
import { Account, accountFor, balanceOf, detectAccounts, extractBalance, markSelfTransfers, parseBalanceAlert, reported } from '../../src/accounts';
import { checkNumberFor } from '../../src/balanceCheck';

const txns = [
  sms('VK-FEDBNK', 'Debited Rs 500.00 from a/c X5501 on 01Nov26 13:50 via UPI to V B V SREEJA. Ref 630459949643.Bal Rs 38659.61. Not you?', day(1, 13, 50))!,
  sms('VK-FEDBNK', 'Rs 1,200.00 debited from your A/c XX5501 to VPA kseb@sbi on 03-11-2026. Ref 630412345678 -Federal Bank', day(3))!,
  sms('VK-FEDBNK', 'Your A/c XX5501 is credited with INR 25,000.00 on 05-11-2026 by NEFT from MS GOLD AND DIAMONDS. -Federal Bank', day(5))!,
  sms('AX-HDFCBK', 'Spent Rs.2,349 On HDFC Bank Credit Card 4321 At AMAZON PAY IN On 2026-11-06:10:20:11 Avl Limit: Rs.97,651.00', day(6))!,
  sms('AX-HDFCBK', 'Spent Rs.651 On HDFC Bank Credit Card 4321 At SWIGGY On 2026-11-07:20:10:11', day(7, 20))!,
  sms('VK-FEDBNK', 'Rs 3,000.00 debited from your A/c XX5501 to HDFC CREDIT CARD on 08-11-2026. Ref 630499998888 -Federal Bank', day(8, 9))!,
  sms('AX-HDFCBK', 'Payment of Rs 3,000.00 has been received towards your HDFC Bank Credit Card xx4321. Thank you.', day(8, 10))!,
  sms('VM-SBIINB', 'Rs.2000 withdrawn at ATM SBI KANNUR from A/c XX1234 on 09Nov26. Avl Bal Rs 10000', day(9))!,
  sms('VM-SBIUPI', 'Dear UPI user A/C X1234 debited by 5000.0 on date 10Nov26 trf to MOHANDAS Refno 530599991111. -SBI', day(10, 11))!,
  sms('VK-FEDBNK', 'Your A/c XX5501 is credited with INR 5,000.00 on 10-11-2026 by UPI from MOHANDAS. -Federal Bank', day(10, 11, 5))!,
];
const accounts: Account[] = [
  { id: 'fed', name: 'Federal Savings', kind: 'bank', bank: 'Federal', last4: '5501', opening: 0, openingAt: 0 },
  { id: 'sbi', name: 'SBI', kind: 'bank', bank: 'SBI', last4: '1234', opening: 0, openingAt: 0 },
  { id: 'hdfc', name: 'HDFC Card', kind: 'card', bank: 'HDFC', last4: '4321', opening: 0, openingAt: 0, limit: 100000 },
  { id: 'cash', name: 'Cash', kind: 'cash', opening: 1000, openingAt: day(1, 0), atmToCash: true },
];
const cashSpend: any = { id: 'cash-1', date: day(9, 18), amount: 300, type: 'debit', merchant: 'Vegetables', mode: 'Cash', category: 'Groceries', manual: true };
const all = [...txns, cashSpend];
const S = day(1, 0), E = day(30, 23);

test('all sample messages are read', () => assert.ok(txns.every(Boolean)));
test('balance and card limit read from messages', () => {
  assert.equal(reported(txns[0]).balance, 38659.61);
  assert.equal(reported(txns[3]).availLimit, 97651);
  assert.equal(reported(txns[3]).balance, undefined);
});
test('accounts found in messages are suggested with the right kind', () => {
  const s = detectAccounts(txns, []);
  assert.equal(s.length, 3);
  assert.equal(s.find(x => x.last4 === '4321')?.kind, 'card');
  assert.equal(s.find(x => x.last4 === '5501')?.kind, 'bank');
  assert.equal(detectAccounts(txns, accounts).length, 0);
});
test('entries link to the right account', () => {
  assert.equal(accountFor(txns[0], accounts)?.id, 'fed');
  assert.equal(accountFor(txns[4], accounts)?.id, 'hdfc');
  assert.equal(accountFor(cashSpend, accounts)?.id, 'cash');
});
test('bank balance = latest bank SMS figure + later entries', () => {
  const b = balanceOf(accounts[0], all, accounts, S, E);
  assert.equal(b.value, 64459.61); assert.equal(b.source, 'bank'); assert.equal(b.later, 4);
});
test('SBI balance from ATM SMS minus later transfer', () => assert.equal(balanceOf(accounts[1], all, accounts, S, E).value, 5000));
test('card due from available limit, spends and payment', () => {
  const b = balanceOf(accounts[2], all, accounts, S, E);
  assert.equal(b.value, 0); assert.equal(b.available, 100000);
});
test('cash wallet: opening + ATM − cash spend', () => assert.equal(balanceOf(accounts[3], all, accounts, S, E).value, 2700));

test('own transfers and card bill payments are left out of totals; real spends stay', () => {
  const m = markSelfTransfers(all, accounts);
  assert.ok(m[5].excluded && m[6].excluded); assert.equal(m[5].category, 'Card Bill');
  assert.ok(m[8].excluded && m[9].excluded); assert.equal(m[8].category, 'Transfers');
  assert.ok(m[7].excluded, 'ATM into cash wallet');
  for (const i of [0, 1, 2, 3, 4, 10]) assert.ok(!m[i].excluded, `entry ${i} should count`);
});
test('hand-edited entries are never re-marked (no silent change of user edits)', () => {
  const m = markSelfTransfers(all, accounts).map((t, i) => (i === 8 ? { ...t, userEdited: true, excluded: false } : t));
  assert.equal(markSelfTransfers(m, accounts)[8].excluded, false);
});
test('removing accounts restores entries exactly', () => {
  const none = markSelfTransfers(markSelfTransfers(all, accounts), []);
  none.forEach((t, i) => { assert.equal(t.category, all[i].category); assert.equal(!!t.excluded, !!all[i].excluded); assert.ok(!t.selfTransfer); });
});
test('your own manual entries are never paired as transfers', () => {
  const out = sms('VK-FEDBNK', 'Rs 500.00 debited from your A/c XX5501 to VPA shop@ybl on 07-12-2026. Ref 634100002222', day(20, 10))!;
  const cashIn: any = { id: 'cash-2', date: day(20, 11), amount: 500, type: 'credit', merchant: 'Cash received', mode: 'Cash', category: 'Received', manual: true };
  const m = markSelfTransfers([out, cashIn], accounts);
  assert.ok(!m[0].excluded && !m[1].excluded);
});

const wordings: [string, number | undefined][] = [
  ['Avl Bal in A/c XX5501 as on 20-11-2026 10:00 is Rs 38659.61. -Federal Bank', 38659.61],
  ['Your A/C XXXXX1234 Has Bal of INR 10,000.00 as on 20/11/26 -SBI', 10000],
  ['Available Bal in HDFC Bank A/c XX5501 as on yesterday:20-NOV-26 INR 1,000.00. Cheques are subject to clearing.', 1000],
  ['Dear Customer, Available Balance in your Account XX123 is INR 1,234.56 as on 20-Nov-26. -ICICI Bank', 1234.56],
  ['Balance in A/c XX5501 is Rs.250.00 Dr as on 20-11-2026', -250],
  ['Your card bill: Total amount due Rs 15,400. Minimum amount due Rs 770.', undefined],
];
for (const [body, want] of wordings) test(`balance wording: ${body.slice(0, 40)}`, () => assert.equal(extractBalance(body), want));

test('balance check reply resets the balance; later entries added', () => {
  const reply = { _id: 'r1', address: 'VK-FEDBNK', body: 'Avl Bal in A/c XX5501 as on 20-11-2026 10:00 is Rs 41,250.00. -Federal Bank', date: day(20, 10) };
  const alert = parseBalanceAlert(reply)!;
  assert.equal(alert.balance, 41250);
  const later = sms('VK-FEDBNK', 'Rs 250.00 debited from your A/c XX5501 to VPA milma@ybl on 20-11-2026. Ref 630400001111', day(20, 12))!;
  const b = balanceOf(accounts[0], [...txns, later], accounts, S, E, [alert]);
  assert.equal(b.value, 41000); assert.equal(b.steps.length, 1);
});
test('loan offers are not taken as balances', () =>
  assert.equal(parseBalanceAlert({ _id: 2, address: 'VM-AXISBK', body: 'Get a pre-approved loan up to Rs 5,00,000 on your A/c XX1234! Bal Rs 0', date: 1 }), null));
test('balance check numbers', () => {
  assert.equal(checkNumberFor(accounts[0]), '8431900900');
  assert.equal(checkNumberFor({ ...accounts[0], checkNumber: '1234567890' }), '1234567890');
  assert.equal(checkNumberFor({ ...accounts[0], bank: 'ESAF' }), undefined);
});
