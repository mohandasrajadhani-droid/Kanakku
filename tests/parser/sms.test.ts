// Preserve: SMS scanning, transaction parsing, debit/credit classification, automatic categorisation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sms } from '../helpers';

const debits: [string, string, number, string, string][] = [
  ['VM-SBIUPI', 'Dear UPI user A/C X1234 debited by 150.0 on date 01Nov26 trf to SWIGGY Refno 530512345678. If not u? call 1800111109. -SBI', 150, 'Swiggy', 'Food & Dining'],
  ['AD-HDFCBK', 'Sent Rs.250.00\nFrom HDFC Bank A/C *1234\nTo ZOMATO LTD\nOn 01/11/26\nRef 530598765432\nNot You?', 250, 'Zomato Ltd', 'Food & Dining'],
  ['AX-HDFCBK', 'Spent Rs.1499 On HDFC Bank Card 4321 At AMAZON PAY IN On 2026-11-01:10:20:11 Bal Rs.45000.00 Not You?', 1499, 'Amazon Pay In', 'Shopping'],
  ['JD-ICICIT', 'ICICI Bank Acct XX123 debited for Rs 450.00 on 01-Nov-26; KSEB LIMITED credited. UPI:530511112222. Call 18002662 for dispute.', 450, 'Kseb Limited', 'Bills & Utilities'],
  ['AD-HDFCBK', 'Rs.899 paid to HP PETROL PUMP IRITTY via UPI from A/c XX1234 Ref 530500001111', 899, 'Hp Petrol Pump Iritty', 'Fuel'],
  ['VM-SBIINB', 'Rs.2000 withdrawn at ATM SBI KANNUR from A/c XX1234 on 01Nov26. Avl Bal Rs 10000', 2000, 'Atm Sbi Kannur', 'Cash Withdrawal'],
  ['VK-FEDBNK', 'Debited Rs 500.00 from a/c X5501 on 31Oct26 13:50 via UPI to V B V SREEJA. Ref 630459949643.Bal Rs 38659.61. Not you?Call 18004251199 -Federal Bank', 500, 'V B V Sreeja', 'Others'],
];
for (const [address, body, amount, merchant, category] of debits) {
  test(`debit: ${merchant} ₹${amount}`, () => {
    const t = sms(address, body)!;
    assert.ok(t, 'not read');
    assert.equal(t.type, 'debit');
    assert.equal(t.amount, amount);
    assert.equal(t.merchant, merchant);
    assert.equal(t.category, category);
  });
}

const credits: [string, string, number, string][] = [
  ['VK-FEDBNK', 'Rs 5,000.00 credited to your A/c XX5501 via UPI from RAJESH K on 07-12-2026. UPI Ref 634112345678 -Federal Bank', 5000, 'Rajesh K'],
  ['VK-FEDBNK', 'Your A/c XX5501 has been credited with INR 2,000.00 on 07-12-2026 by A/c linked to mobile 9XXXXXX123. Bal INR 41,000.00', 2000, 'Bank credit'],
  ['JD-SBIUPI', 'Dear SBI User, your A/c X1234-credited by Rs.500 on 07Dec26 transfer from SHAJI Ref No 634199990000 -SBI', 500, 'Shaji'],
  ['AD-HDFCBK', 'Money Received - INR 1,500.00 in your HDFC Bank A/c xx5501 on 07-12-26 from VPA anil@okaxis (UPI 634155556666)', 1500, 'Anil'],
  ['AD-HDFCBK', 'Update! INR 3,000.00 deposited in HDFC Bank A/c XX5501 on 07-DEC-26 for NEFT Cr-SBIN0001234-SURESH. Avl bal INR 45,000.00', 3000, 'Suresh'],
  ['JM-ICICIT', 'ICICI Bank Account XX123 credited:Rs. 2,500.00 on 07-Dec-26. Info NEFT-SBIN-RAMESH. Available Balance is Rs. 12,345.00.', 2500, 'Ramesh'],
  ['VM-KOTAKB', 'Received Rs.700.00 in your Kotak Bank AC X1234 from latha@oksbi on 07-12-26.UPI Ref:634177778888.', 700, 'Latha'],
  ['VM-AXISBK', 'INR 10,000.00 credited to A/c no. XX5678 on 07-12-26 at 10:20:30 IST. Info- IMPS/P2A/634188889999/SURESH. Avl Bal- INR 55,000.00', 10000, 'Suresh'],
  ['VK-SIBSMS', 'Cash deposit of Rs.20,000.00 in your A/c XX9876 on 07-12-26. Avl Bal Rs.75,000.00 - South Indian Bank', 20000, 'Cash deposit'],
  ['VK-CANBNK', 'An amount of INR 4,000.00 has been CREDITED to your account XXX321 on 07/12/2026 towards Cash Deposit. Total Avail.bal INR 9,000.00', 4000, 'Cash deposit'],
  ['VK-FEDBNK', 'Rs.15000.00 deposited by cash in your A/C XX5501 on 07-12-2026 at branch IRITTY. Bal Rs 56000.00 -Federal Bank', 15000, 'Cash deposit'],
  ['VM-SBIINB', 'Your a/c no. XXXXXXXX1234 is credited by Rs.8,000.00 on 07-12-26 by a/c linked to mobile no XXXXXX1234 (IMPS Ref no 634100001111).', 8000, 'Bank credit'],
  ['VK-FEDBNK', 'CDM Cash Deposit: Rs 5,000 credited to A/c XX5501 on 07Dec26 at CDM IRITTY. -Federal Bank', 5000, 'Cash deposit'],
  ['BZ-ESAFBK', 'Dear Customer, Your A/c ****4321 is Cr with Rs.1000.00 on 07-12-2026 by UPI/634122223333. Bal: Rs.5000.00 CR - ESAF SFB', 1000, 'UPI credit'],
];
for (const [address, body, amount, merchant] of credits) {
  test(`credit: ${merchant} ₹${amount}`, () => {
    const t = sms(address, body)!;
    assert.ok(t, 'not read');
    assert.equal(t.type, 'credit');
    assert.equal(t.amount, amount);
    assert.equal(t.merchant, merchant);
  });
}

test('salary and refund credits are categorised', () => {
  assert.equal(sms('VK-FEDBNK', 'Your A/c XX5501 is credited with INR 45,000.00 on 01-12-2026 by NEFT SALARY MS GOLD AND DIAMONDS')!.category, 'Salary');
  assert.equal(sms('AD-HDFCBK', 'Refund of Rs 499.00 credited to your A/c XX5501 from AMAZON on 02-12-26')!.category, 'Refund');
});

const skipped: [string, string][] = [
  ['VM-AMAZON', '123456 is your OTP for txn of Rs 500 at AMAZON. Do not share.'],
  ['VM-AXISBK', 'Get flat Rs 100 cashback on your first UPI payment. T&C apply'],
  ['VM-SBIUPI', 'Rajesh has requested Rs 500 via UPI. Approve in your UPI app.'],
  ['AD-HDFCBK', 'Your credit card statement is ready. Total amount due Rs 15,400. Minimum amount due Rs 770.'],
  ['VK-FEDBNK', 'Your fixed deposit of Rs 1,00,000 matures on 10-12-2026. Visit branch to renew.'],
  ['VM-SBIUPI', 'Rs 500 will be debited from your A/c XX1234 on 05-12-2026 towards NACH mandate.'],
  ['VM-HDFCBK', 'Transaction of Rs 2,000 at FLIPKART declined due to insufficient balance on card 4321'],
  ['+919876543210', 'Sent Rs 500 to you, check your a/c'],
];
for (const [address, body] of skipped) {
  test(`skipped: ${body.slice(0, 40)}`, () => assert.equal(sms(address, body), null));
}

test('credit card bill payment is recorded but left out of totals', () => {
  const t = sms('AD-HDFCBK', 'Payment of Rs 15,000.00 has been received towards your HDFC Bank Credit Card xx4321. Thank you.')!;
  assert.equal(t.category, 'Card Bill');
  assert.equal(t.excluded, true);
});

test('bank, last digits and UPI reference are picked up', () => {
  const t = sms('VK-FEDBNK', 'Rs 120.00 debited from your A/c XX1234 to VPA 9876543210@ybl on 01-11-2026. Ref 530544443333 -Federal Bank')!;
  assert.equal(t.bank, 'Federal');
  assert.equal(t.account, '1234');
  assert.equal(t.ref, '530544443333');
  assert.equal(t.mode, 'UPI');
});
