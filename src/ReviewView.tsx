import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Txn } from './parser';
import type { Rules } from './storage';
import { catMeta, CustomCategory, expenseList, incomeList } from './categories';
import { PayeeGroup, reviewGroups } from './review';
import { Chip, s, Sheet, Btn } from './kit';
import { C, inr } from './ui';

const ISSUE: Record<NonNullable<PayeeGroup['issue']>, string> = {
  rule: 'Earlier entries differ from your choice',
  mixed: 'Entries are in different categories',
  unsorted: 'Not sorted yet',
};

/** Lists payees and lets you pick a category per payee; changes are applied only when you confirm. */
export function ReviewSheet({ visible, txns, rules, cats, onPick, onClose }: {
  visible: boolean; txns: Txn[]; rules: Rules; cats: CustomCategory[];
  onPick: (g: PayeeGroup, category: string) => void; onClose: () => void;
}) {
  const groups = useMemo(() => (visible ? reviewGroups(txns, rules) : []), [visible, txns, rules]);
  const [onlyIssues, setOnlyIssues] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const issues = groups.filter(g => g.issue).length;
  const shown = (onlyIssues ? groups.filter(g => g.issue) : groups).slice(0, 150);

  return (
    <Sheet visible={visible} onClose={onClose} footer={<Btn label="Done" onPress={onClose} primary />}>
      <Text style={s.h2}>Review categories</Text>
      <Text style={s.mute}>Nothing changes until you pick a category and confirm. Entries you chose by hand stay as they are.</Text>
      <View style={[s.catGrid, { marginVertical: 12 }]}>
        <Chip label={`To check (${issues})`} on={onlyIssues} onPress={() => setOnlyIssues(true)} />
        <Chip label={`All payees (${groups.length})`} on={!onlyIssues} onPress={() => setOnlyIssues(false)} />
      </View>
      {shown.length === 0 && <Text style={[s.body, { marginTop: 8 }]}>Everything looks consistent. 👍</Text>}
      {shown.map(g => {
        const expanded = open === g.id;
        const list = g.type === 'credit' ? incomeList(cats) : expenseList(cats);
        return (
          <View key={g.id} style={st.row}>
            <Pressable onPress={() => setOpen(expanded ? null : g.id)}>
              <View style={st.top}>
                <Text style={[s.txnName, { flex: 1 }]} numberOfLines={1}>{g.name}</Text>
                <Text style={[s.txnAmt, { color: g.type === 'credit' ? C.green : C.text }]}>{inr(g.total)}</Text>
              </View>
              <Text style={s.txnMeta}>
                {g.type === 'credit' ? 'Received' : 'Paid'} · {g.count} entr{g.count > 1 ? 'ies' : 'y'}
                {g.rule ? ` · your choice: ${g.rule}` : ''}
              </Text>
              <Text style={[s.txnMeta, { color: C.text }]} numberOfLines={2}>
                {g.categories.map(c => `${catMeta(c.name).icon} ${c.name} ×${c.count}`).join('   ')}
              </Text>
              {g.issue && <Text style={st.issue}>⚠ {ISSUE[g.issue]}</Text>}
            </Pressable>
            {expanded && (
              <View style={[s.catGrid, { marginTop: 10 }]}>
                {list.filter(c => c.name !== 'Card Bill').map(c => (
                  <Chip key={c.name} label={`${c.icon} ${c.name}`} on={g.rule === c.name} onPress={() => { onPick(g, c.name); setOpen(null); }} />
                ))}
              </View>
            )}
          </View>
        );
      })}
    </Sheet>
  );
}

const st = StyleSheet.create({
  row: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  issue: { color: C.gold, fontSize: 12, marginTop: 4 },
});
