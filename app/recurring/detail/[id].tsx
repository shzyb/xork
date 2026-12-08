import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft, Pause, Pencil, Play, SkipForward, Trash2 } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FadeScrollView } from '../../../src/components/FadeScrollView';
import { PressableScale } from '../../../src/components/PressableScale';
import { Button } from '../../../src/components/Button';
import { CategoryIcon } from '../../../src/components/CategoryIcon';
import { TransactionList } from '../../../src/components/TransactionList';
import {
  deleteRecurring, getRecurring, getRecurringActivity, logRecurringNow, setRecurringActive, skipRecurring,
} from '../../../src/db';
import { FREQUENCY_LABEL, fullDate, prettyDate, today } from '../../../src/dates';
import { formatMoney } from '../../../src/money';
import { spacing, useColors } from '../../../src/theme';
import { useData } from '../../../src/useData';
import { Text } from '../../../src/components/Text';

// What a recurring item is and has done, on its own page. Log now, skip, pause, edit and delete live here.
export default function RecurringDetail() {
  const colors = useColors();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const loaded = useData(async () => {
    const item = (await getRecurring()).find((r) => r.id === Number(id));
    return item ? { item, activity: await getRecurringActivity(item.id) } : null;
  }, [id]);
  // After a delete the item is gone: keep the last one so the page doesn't go blank while it closes.
  const lastShown = useRef(loaded);
  if (loaded) lastShown.current = loaded;
  const data = loaded ?? lastShown.current;
  const [error, setError] = useState('');

  if (!data) return null;
  const { item, activity } = data;
  const income = item.type === 'income';
  const year = today().slice(0, 4);

  async function run(action: () => Promise<void>) {
    setError('');
    try {
      await action();
    } catch {
      setError('Something went wrong. Try again.');
    }
  }

  function confirmDelete() {
    Alert.alert(`Delete ${item.name}?`, 'It stops repeating. Transactions it already logged stay in your history.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => run(async () => {
          await deleteRecurring(item.id);
          router.back();
        }),
      },
    ]);
  }

  const details: [string, string][] = [
    ['Frequency', FREQUENCY_LABEL[item.freq] + (item.freq === 'monthly' ? `, day ${item.anchor_day}` : '')],
    ['Next', item.active ? fullDate(item.next_date) : 'Paused'],
    [income ? 'Paid into' : 'Paid from', item.account_name ?? 'No account'],
    ['Category', item.category_name],
    [`${income ? 'Income' : 'Expense'} in ${year}`, `${formatMoney(activity.yearTotal)}${activity.yearCount > 0 ? ` · ${activity.yearCount}×` : ''}`],
  ];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]}>
      <PressableScale accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}>
        <ChevronLeft color={colors.ink} size={26} />
      </PressableScale>
      <FadeScrollView style={styles.flex} contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <CategoryIcon name={item.category_icon} color={item.category_color} size={64} recurring surface={colors.bg} />
          <Text style={[styles.kind, { color: colors.ink2 }]}>{item.name}</Text>
          <Text style={[styles.amount, { color: income ? colors.pos : colors.ink }]}>
            {income ? '+ ' : ''}{formatMoney(item.amount_minor)}
          </Text>
          <View style={[styles.tag, { borderColor: colors.fill2 }]}>
            <Text style={[styles.tagText, { color: colors.ink2 }]}>
              {FREQUENCY_LABEL[item.freq]}{item.active ? ` · next ${prettyDate(item.next_date)}` : ' · paused'}
            </Text>
          </View>
        </View>

        {item.active && (
          <View style={styles.logButton}>
            <Button
              title="Log next payment now"
              onPress={() => run(() => logRecurringNow(item.id))}
              background={colors.btnBg}
              color={colors.btnFg}
            />
          </View>
        )}

        <View style={[styles.card, { backgroundColor: colors.fill }]}>
          {details.map(([label, value], i) => (
            <View key={label} style={[styles.detailRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.fill2 }]}>
              <Text style={[styles.detailLabel, { color: colors.ink2 }]}>{label}</Text>
              <Text style={[styles.detailValue, { color: colors.ink }]}>{value}</Text>
            </View>
          ))}
        </View>

        {activity.history.length > 0 && (
          <>
            <Text style={[styles.section, { color: colors.ink2 }]}>History</Text>
            <TransactionList rows={activity.history} />
          </>
        )}

        <View style={styles.actions}>
          <ActionButton
            Icon={Pencil}
            label="Edit"
            fill={colors.fill}
            ink={colors.ink}
            onPress={() => router.push({ pathname: '/recurring/[id]', params: { id: String(item.id) } })}
          />
          {item.active && (
            <ActionButton Icon={SkipForward} label="Skip" fill={colors.fill} ink={colors.ink} onPress={() => run(() => skipRecurring(item.id))} />
          )}
          <ActionButton
            Icon={item.active ? Pause : Play}
            label={item.active ? 'Pause' : 'Resume'}
            fill={colors.fill}
            ink={colors.ink}
            onPress={() => run(() => setRecurringActive(item.id, !item.active))}
          />
        </View>
        <PressableScale accessibilityRole="button" onPress={confirmDelete} style={styles.delete}>
          <Trash2 color={colors.neg} size={18} />
          <Text style={[styles.deleteText, { color: colors.neg }]}>Delete recurring item</Text>
        </PressableScale>
        {error !== '' && <Text style={[styles.error, { color: colors.neg }]}>{error}</Text>}
      </FadeScrollView>
    </SafeAreaView>
  );
}

function ActionButton({ Icon, label, fill, ink, onPress }: { Icon: LucideIcon; label: string; fill: string; ink: string; onPress: () => void }) {
  return (
    <PressableScale accessibilityRole="button" onPress={onPress} style={[styles.action, { backgroundColor: fill }]}>
      <Icon color={ink} size={17} />
      <Text style={[styles.actionText, { color: ink }]}>{label}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: spacing.xl },
  flex: { flex: 1 },
  back: { width: 44, height: 44, marginLeft: -10, marginTop: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  content: { paddingBottom: spacing.lg },
  hero: { alignItems: 'center', gap: 6, paddingBottom: 6 },
  kind: { fontSize: 15, marginTop: 6 },
  amount: { fontSize: 40, fontWeight: '800', letterSpacing: -1 },
  tag: { height: 26, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, justifyContent: 'center', marginTop: 4 },
  tagText: { fontSize: 12.5, fontWeight: '600' },
  logButton: { marginTop: 16 },
  card: { borderRadius: 20, paddingHorizontal: 16, marginTop: 16 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 11 },
  detailLabel: { fontSize: 16 },
  detailValue: { fontSize: 16, fontWeight: '600', flex: 1, textAlign: 'right' },
  section: { fontSize: 14, fontWeight: '600', marginTop: 22, marginBottom: -12 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  action: { flex: 1, height: 50, borderRadius: 25, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  actionText: { fontSize: 15, fontWeight: '600' },
  delete: { height: 50, borderRadius: 25, backgroundColor: 'rgba(255,107,97,0.16)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 10 },
  deleteText: { fontSize: 16, fontWeight: '600' },
  error: { fontSize: 14.5, fontWeight: '600', marginTop: 14, textAlign: 'center' },
});
