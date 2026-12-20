import { parseSms, Txn } from '../src/parser';
let n = 0;
/** Parse one SMS as the phone would hand it to Kanakku. */
export const sms = (address: string, body: string, date = Date.now()) => parseSms({ _id: ++n, address, body, date });
export const day = (d: number, h = 10, m = 0) => new Date(2026, 10, d, h, m).getTime();
export const entry = (id: string, merchant: string, category: string, extra: Partial<Txn> = {}): Txn =>
  ({ id, smsId: id, date: 1, amount: 100, type: 'debit', merchant, mode: 'UPI', category, ...extra } as Txn);
