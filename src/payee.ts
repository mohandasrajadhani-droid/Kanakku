/**
 * One key per payee, so the same person or shop matches however the bank writes it:
 * "V B V Sreeja", "VBV SREEJA" and "vbvsreeja@okaxis" all give "vbvsreeja".
 */
export function payeeKey(merchant: string): string {
  let s = (merchant || '').toLowerCase().trim();
  if (s.includes('@')) {
    const [local] = s.split('@');
    if (/[a-z]/.test(local) && !/\d{5,}/.test(local)) s = local;   // keep phone-number UPI IDs whole
  }
  s = s.replace(/\b(pvt|private|ltd|limited|llp|india|in|the|m\/s|ms)\b\.?/g, ' ');
  return s.replace(/[^a-z0-9@]/g, '');
}

/** Names Kanakku uses when the bank gave no payee: never used for "all entries of this payee". */
const GENERIC = new Set(['upipayment', 'upicredit', 'bankcredit', 'cardpurchase', 'debit', 'atmwithdrawal', 'banktransfer', 'cashdeposit',
  'creditcardbill', 'cashexpense', 'cashreceived', 'payment', 'received', 'qrmerchant']);
export const isGenericPayee = (merchant: string) => {
  const k = payeeKey(merchant);
  return !k || GENERIC.has(k) || k.startsWith('qrmerchant') || /^\d+$/.test(k);
};
