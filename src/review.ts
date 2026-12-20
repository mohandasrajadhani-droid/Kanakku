import type { Txn } from './parser';
import type { Rules } from './storage';
import { isGenericPayee, payeeKey } from './payee';
import { fitsType, ruleFor } from './merge';

export interface PayeeGroup {
  id: string;               // payee key + direction
  key: string;
  name: string;             // the name seen most often
  type: 'debit' | 'credit';
  count: number;
  total: number;
  categories: { name: string; count: number }[];  // most used first
  handSet: number;          // entries you changed by hand
  rule?: string;            // your saved choice for this payee
  issue?: 'mixed' | 'unsorted' | 'rule';           // why it needs a look
}

const UNSORTED = new Set(['Others', 'Received']);

/** Groups entries by payee and flags the ones whose categories need a look. */
export function reviewGroups(txns: Txn[], rules: Rules): PayeeGroup[] {
  const map = new Map<string, { names: Map<string, number>; list: Txn[]; type: 'debit' | 'credit'; key: string }>();
  for (const t of txns) {
    if (t.manual || t.selfTransfer || isGenericPayee(t.merchant)) continue;
    const key = payeeKey(t.merchant);
    const id = `${key}|${t.type}`;
    const g = map.get(id) || { names: new Map<string, number>(), list: [] as Txn[], type: t.type, key };
    g.names.set(t.merchant, (g.names.get(t.merchant) || 0) + 1);
    g.list.push(t);
    map.set(id, g);
  }
  const out: PayeeGroup[] = [];
  for (const [id, g] of map) {
    const counts = new Map<string, number>();
    for (const t of g.list) counts.set(t.category, (counts.get(t.category) || 0) + 1);
    const categories = [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
    const name = [...g.names].sort((a, b) => b[1] - a[1])[0][0];
    const rule = ruleFor(rules, name);
    const auto = g.list.filter(t => !t.userEdited);
    let issue: PayeeGroup['issue'];
    if (rule && fitsType(rule, g.list[0]) && auto.some(t => t.category !== rule)) issue = 'rule';
    else if (!rule && new Set(auto.map(t => t.category)).size > 1) issue = 'mixed';
    else if (!rule && auto.length && auto.every(t => UNSORTED.has(t.category))) issue = 'unsorted';
    out.push({
      id, key: g.key, name, type: g.type, count: g.list.length,
      total: g.list.reduce((s, t) => s + t.amount, 0),
      categories, handSet: g.list.length - auto.length, rule, issue,
    });
  }
  const rank = (g: PayeeGroup) => (g.issue === 'rule' ? 0 : g.issue === 'mixed' ? 1 : g.issue === 'unsorted' ? 2 : 3);
  return out.sort((a, b) => rank(a) - rank(b) || b.total - a.total);
}

/**
 * Sets one category for every entry of a payee (same direction) that Kanakku categorised by itself.
 * Entries you set by hand are kept and counted.
 */
export function setPayeeCategory(txns: Txn[], merchant: string, type: 'debit' | 'credit', category: string, exceptId?: string) {
  const key = payeeKey(merchant);
  let changed = 0, kept = 0;
  const next = txns.map(t => {
    if (t.id === exceptId || t.manual || t.selfTransfer || t.type !== type || payeeKey(t.merchant) !== key) return t;
    if (t.userEdited) { if (t.category !== category) kept++; return t; }
    if (t.category === category) return t;
    changed++;
    return { ...t, category, excluded: category === 'Card Bill' ? true : t.excluded };
  });
  return { txns: next, changed, kept, key };
}

/** Saves the rule under the payee key and drops older exact-name rules for the same payee. */
export function withRule(rules: Rules, merchant: string, category: string): Rules {
  const key = payeeKey(merchant);
  const r: Rules = { ...rules, [key]: category };
  for (const k of Object.keys(r)) if (k !== key && payeeKey(k) === key) delete r[k];
  return r;
}
