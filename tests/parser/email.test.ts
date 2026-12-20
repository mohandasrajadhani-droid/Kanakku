// Preserve: Gmail transaction imports (parsing of bank alert emails).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEmail } from '../../src/parser';
import { htmlToText } from '../../src/mailtext';

const foot = ' Never share your OTP, PIN or password with anyone. HDFC Bank will never ask for your OTP.';
const mail = (from: string, subject: string, text: string) => parseEmail({ id: Math.random().toString(36), from, subject, text, date: Date.now() });

test('HDFC UPI email (HTML) with OTP warning footer', () => {
  const t = mail('HDFC Bank InstaAlerts <alerts@hdfcbank.net>', 'You have done a UPI txn',
    htmlToText('<p>Dear Customer,</p><p>Rs.250.00 has been debited from account **1234 to VPA swiggy.stores@axb SWIGGY on 01-11-26.</p><p>Your UPI transaction reference number is 530598765432.</p>' + foot))!;
  assert.equal(t.amount, 250); assert.equal(t.type, 'debit'); assert.equal(t.bank, 'HDFC'); assert.equal(t.ref, '530598765432');
});
test('ICICI credit card email', () => {
  const t = mail('ICICI Bank <credit_cards@icicibank.com>', 'Transaction alert',
    htmlToText('<td>Your ICICI Bank Credit Card XX4321 has been used for a transaction of INR 2,349.00 on Nov 01, 2026. Info: AMAZON PAY INDIA.</td><td>Available Credit Limit INR 1,20,000.00</td>'))!;
  assert.equal(t.amount, 2349); assert.equal(t.bank, 'ICICI'); assert.equal(t.category, 'Shopping');
});
test('Axis debit with UPI path names the payee', () => {
  const t = mail('Axis Bank Alerts <alerts@axisbank.com>', 'Debit transaction alert',
    'INR 1,200.00 has been debited from your A/c no. XX5678 on 01-11-2026. Info- UPI/P2M/530511119999/KERALA VISION. Available balance: INR 45,000.00')!;
  assert.equal(t.merchant, 'Kerala Vision'); assert.equal(t.ref, '530511119999');
});
test('SBI credit email', () => {
  const t = mail('SBI <donotreply@alerts.sbi.co.in>', 'Credit alert', 'Your A/c XX1234 has been credited with Rs 25,000.00 on 01-11-2026 by NEFT from MS GOLD AND DIAMONDS.')!;
  assert.equal(t.type, 'credit'); assert.equal(t.bank, 'SBI');
});
for (const [subject, text] of [
  ['Your OTP for transaction', '654321 is your OTP for txn of Rs 5000 at FLIPKART.'],
  ['Exclusive cashback offer', 'Spend Rs 5000 on your debit card and get Rs 500 cashback!'],
  ['Credit card statement', 'Your statement is ready. Total amount due Rs 15,400.'],
]) test(`email skipped: ${subject}`, () => assert.equal(mail('Bank <alerts@hdfcbank.net>', subject, text), null));
