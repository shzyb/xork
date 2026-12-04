import { useRouter } from 'expo-router';
import { Check } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { PressableScale } from './PressableScale';
import { prettyDate } from '../dates';
import { formatMoney } from '../money';
import { fontSize, useColors } from '../theme';
import type { TransactionRow } from '../types';
import { CategoryIcon } from './CategoryIcon';
import { ListHeading } from './ListHeading';
import { Text } from './Text';

// Transactions grouped under a date heading. Tapping a row opens its detail sheet.
export function TransactionList({ rows }: { rows: TransactionRow[] }) {
  return (
    <View>
      {rows.map((t, i) => (
        <View key={t.id}>
          {(i === 0 || rows[i - 1].date !== t.date) && (
            <ListHeading>{prettyDate(t.date)}</ListHeading>
          )}
          <TransactionLine t={t} />
        </View>
      ))}
    </View>
  );
}

// One transaction as a row. Tapping opens its detail sheet, unless `onPress` says otherwise (e.g. picking it). `selected` ticks it.
export function TransactionLine({ t, onPress, selected }: { t: TransactionRow; onPress?: () => void; selected?: boolean }) {
  const colors = useColors();
  const router = useRouter();
  const income = t.type === 'income';
  const note = t.note.trim();
  const category = t.category_name ?? 'Other';
  // A note becomes the title; the category then moves down beside the account tag, if there is one.
  const subtitle = note ? [category, t.account_name].filter(Boolean).join(' · ') : (t.account_name ?? '');

  return (
    <PressableScale
      accessibilityRole="button"
      onPress={onPress ?? (() => router.push(`/transaction/${t.id}`))}
      style={styles.row}
    >
      <CategoryIcon name={t.category_icon} color={t.category_color} recurring={t.recurring_id !== null} />
      <View style={styles.main}>
        <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
          {note || category}
        </Text>
        <Text style={{ color: colors.ink2, fontSize: fontSize.small }} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Text style={[styles.amount, { color: income ? colors.pos : colors.ink }]}>
        {income ? '+ ' : ''}{formatMoney(t.amount_minor)}
      </Text>
      {selected && <Check color={colors.pos} size={20} strokeWidth={2.6} />}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64 },
  main: { flex: 1 },
  title: { fontSize: 16.5, fontWeight: '600' },
  amount: { fontSize: 16.5, fontWeight: '600' },
});
