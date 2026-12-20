import { isGenericPayee, payeeKey } from './payee';
import { catMeta } from './categories';
import type { Txn } from './parser';
import type { Rules } from './storage';

const MATCH_WINDOW = 20 * 60000;
/** Same payment seen by SMS and by email: same amount and direction within 20 minutes. */
function sameAcrossSources(a: Txn, b: Txn) {
  return !a.manual && (a.source ?? 'sms') !== (b.source ?? 'sms') && a.type === b.type
    && Math.abs(a.amount - b.amount) < 0.005 && Math.abs(a.date - b.date) < MATCH_WINDOW;
}

/** Adds new transactions, skipping messages already seen and the same payment reported twice (same ref + amount, or SMS + email). */
export function mergeTxns(existing: Txn[], incoming: Txn[]): { merged: Txn[]; added: number } {
  const seenSms = new Set(existing.map(t => t.smsId).filter(Boolean));
  const seenRef = new Set(existing.filter(t => t.ref).map(t => `${t.ref}|${t.amount}|${t.type}`));
  const out = [...existing];
  let added = 0;
  for (const t of incoming) {
    if (t.smsId && seenSms.has(t.smsId)) continue;
    const refKey = t.ref ? `${t.ref}|${t.amount}|${t.type}` : null;
    if (refKey && seenRef.has(refKey)) continue;
    if (out.some(e => sameAcrossSources(e, t))) continue;
    out.push(t);
    if (t.smsId) seenSms.add(t.smsId);
    if (refKey) seenRef.add(refKey);
    added++;
  }
  out.sort((a, b) => b.date - a.date);
  return { merged: out, added };
}

/** Your category choices, looked up by payee key (older rules were saved by exact name). */
export function ruleFor(rules: Rules, merchant: string): string | undefined {
  const key = payeeKey(merchant);
  if (rules[key]) return rules[key];
  for (const [k, v] of Object.entries(rules)) if (payeeKey(k) === key) return v;
  return undefined;
}

/** True when a category belongs to the right side (income categories only for money received). */
export const fitsType = (category: string, t: Txn) => !!catMeta(category).income === (t.type === 'credit');

/** Applies your rule for this payee to an entry Kanakku categorised by itself. Never touches entries you set by hand. */
export function applyRule(t: Txn, rules: Rules): Txn {
  if (t.manual || t.userEdited || t.selfTransfer || isGenericPayee(t.merchant)) return t;
  const c = ruleFor(rules, t.merchant);
  if (!c || c === t.category || !fitsType(c, t)) return t;
  return { ...t, category: c, excluded: c === 'Card Bill' ? true : t.excluded };
}

/** Re-checks every earlier entry against your rules. Returns the updated list and how many changed. */
export function applyRulesToAll(txns: Txn[], rules: Rules): { txns: Txn[]; changed: number } {
  let changed = 0;
  const out = txns.map(t => { const n = applyRule(t, rules); if (n !== t) changed++; return n; });
  return { txns: changed ? out : txns, changed };
}
