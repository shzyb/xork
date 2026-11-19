import { useFocusEffect, useRouter } from 'expo-router';
import { Receipt } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Modal, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CashFlowChart, DailyCategoryChart, SplitBars } from '../../src/components/Charts';
import { CategoryIcon } from '../../src/components/CategoryIcon';
import { Chip } from '../../src/components/Chip';
import { EmptyState } from '../../src/components/EmptyState';
import { FadeScrollView } from '../../src/components/FadeScrollView';
import { ListHeading } from '../../src/components/ListHeading';
import { PressableScale } from '../../src/components/PressableScale';
import { Sheet } from '../../src/components/Sheet';
import { SheetHeader } from '../../src/components/SheetHeader';
import { Text } from '../../src/components/Text';
import { Button } from '../../src/components/Button';
import { currentPeriodKey, getEarliestMonth, getInsights, getYearInsights } from '../../src/db';
import { monthLabel, monthShort, shiftMonth, today } from '../../src/dates';
import { formatMoney } from '../../src/money';
import { actionColors, fabClearance, fontSize, sheet, spacing, useColors } from '../../src/theme';
import type { CategorySpend } from '../../src/types';
import { useData } from '../../src/useData';

const TOP_COUNT = 5;

type Filter = { scope: 'month' | 'year'; month: string; year: string };

function percent(part: number, total: number) {
  const p = (part / total) * 100;
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
}

// Month or year. A month is one pay period; a year is its twelve periods named January to December.
// The filter sheet edits a draft copy, and Apply copies it into the page.
export default function Insights() {
  const colors = useColors();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const current = currentPeriodKey();
  const [applied, setApplied] = useState<Filter>({ scope: 'month', month: current, year: current.slice(0, 4) });
  const [draft, setDraft] = useState<Filter>(applied);
  const [filtering, setFiltering] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const { scope, month, year } = applied;
  const earliest = useData(getEarliestMonth);
  const monthData = useData(() => (scope === 'month' ? getInsights(month) : Promise.resolve(null)), [scope, month]);
  const yearData = useData(() => (scope === 'year' ? getYearInsights(year) : Promise.resolve(null)), [scope, year]);
  const contentWidth = width - spacing.xl * 2;

  // The group of smaller categories folds back up when you leave the tab or change period.
  useFocusEffect(useCallback(() => () => setExpanded(false), []));

  const isDefault = scope === 'month' && month === current;
  const earliestYear = Number(earliest ? earliest.slice(0, 4) : current.slice(0, 4));
  // The last twelve months, oldest first. They are all tappable, even when they have no transactions.
  const lastTwelve = Array.from({ length: 12 }, (_, i) => shiftMonth(current, i - 11));
  // Every year from the first transaction to this one, oldest first.
  const years = Array.from({ length: Number(current.slice(0, 4)) - earliestYear + 1 }, (_, i) => String(earliestYear + i));

  function openFilter() {
    setDraft(applied);
    setFiltering(true);
  }

  function apply() {
    setExpanded(false);
    setApplied(draft);
    setFiltering(false);
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]} edges={['top']}>
      <View style={[styles.header, { backgroundColor: colors.bg }]}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: colors.ink }]}>Insights</Text>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={isDefault ? 'Filter insights' : 'Filter insights, filter applied'}
            onPress={openFilter}
            style={[styles.filterButton, { backgroundColor: colors.fill }]}
          >
            <Text style={{ color: colors.ink, fontSize: 14.5, fontWeight: '600' }}>Filter</Text>
            {!isDefault && <View style={styles.dot} />}
          </PressableScale>
        </View>
        <Text style={[styles.context, { color: colors.ink2 }]}>{scope === 'month' ? monthLabel(month) : year}</Text>
      </View>
      <FadeScrollView contentContainerStyle={styles.content}>
        {scope === 'month' && monthData && (
          <>
            <SplitBars income={monthData.summary.in_minor} expense={monthData.summary.out_minor} previous={monthData.previous} comparedTo="last period" width={contentWidth} />
            {monthData.spending.length === 0 ? (
              <EmptyState Icon={Receipt} title="No expenses this month" text="Enter a transaction for this month to see it here." />
            ) : (
              <>
                <ListHeading>Daily expense</ListHeading>
                <DailyCategoryChart
                  byDay={monthData.byDay}
                  categories={monthData.spending}
                  month={month}
                  today={month === current ? Number(today().slice(8)) : null}
                  width={contentWidth}
                />
                <ListHeading>Top categories</ListHeading>
                <CategoryList
                  rows={monthData.spending}
                  out={monthData.summary.out_minor}
                  expanded={expanded}
                  onToggle={() => setExpanded((e) => !e)}
                  onOpen={(id) => router.push({ pathname: '/category-activity', params: { id: String(id), month } })}
                />
              </>
            )}
          </>
        )}

        {scope === 'year' && yearData && (
          <>
            <SplitBars income={yearData.summary.in_minor} expense={yearData.summary.out_minor} previous={yearData.previous} comparedTo="last year" width={contentWidth} />
            <ListHeading>Cashflow</ListHeading>
            <CashFlowChart monthly={yearData.monthly} selected="" width={contentWidth} />
            {yearData.spending.length === 0 ? (
              <EmptyState Icon={Receipt} title="No expenses this year" text="Enter a transaction in this year to see it here." />
            ) : (
              <>
                <ListHeading>Top categories</ListHeading>
                <CategoryList
                  rows={yearData.spending}
                  out={yearData.summary.out_minor}
                  expanded={expanded}
                  onToggle={() => setExpanded((e) => !e)}
                  onOpen={(id) => router.push({ pathname: '/category-activity', params: { id: String(id), year } })}
                />
              </>
            )}
          </>
        )}

        <Text style={[styles.foot, { color: colors.ink3 }]}>
          Moving money between your own accounts isn't counted as expense or income.
        </Text>
      </FadeScrollView>

      {filtering && (
        <Modal transparent animationType="fade" statusBarTranslucent onRequestClose={() => setFiltering(false)}>
          <View style={styles.dim}>
            <Sheet onClose={() => setFiltering(false)}>
              <SheetHeader title="Filter" onClose={() => setFiltering(false)} />
              <Text style={styles.sheetLabel}>View by</Text>
              <View style={styles.chips}>
                <Chip label="Year" on={draft.scope === 'year'} onPress={() => setDraft({ ...draft, scope: 'year' })} />
                <Chip label="Month" on={draft.scope === 'month'} onPress={() => setDraft({ ...draft, scope: 'month' })} />
              </View>
              <Text style={styles.sheetLabel}>{draft.scope === 'month' ? 'Month' : 'Year'}</Text>
              <View style={styles.chips}>
                {draft.scope === 'month'
                  ? lastTwelve.map((m) => (
                    <Chip key={m} label={`${monthShort(m)} ${m.slice(0, 4)}`} on={m === draft.month} onPress={() => setDraft({ ...draft, month: m })} />
                  ))
                  : years.map((y) => (
                    <Chip key={y} label={y} on={y === draft.year} onPress={() => setDraft({ ...draft, year: y })} />
                  ))}
              </View>
              <View style={styles.apply}>
                <Button title="Apply" onPress={apply} background={sheet.btnBg} color={sheet.btnFg} />
              </View>
            </Sheet>
          </View>
        </Modal>
      )}
    </SafeAreaView>
  );
}

// The top categories, biggest first, as rows with the icon, a count or "Over budget", the amount and its share of spending.
// The first few show; "Show more" opens the rest. Tapping a row opens its transactions, when `onOpen` is given.
function CategoryList({ rows, out, expanded, onToggle, onOpen }: {
  rows: CategorySpend[];
  out: number;
  expanded: boolean;
  onToggle: () => void;
  onOpen?: (id: number) => void;
}) {
  const colors = useColors();
  const grouped = rows.length > TOP_COUNT;
  const top = grouped ? rows.slice(0, TOP_COUNT) : rows;
  const rest = grouped ? rows.slice(TOP_COUNT) : [];
  const spendingRow = (c: CategorySpend) => (
    <PressableScale
      key={c.id}
      accessibilityRole="button"
      accessibilityLabel={`${c.name} transactions`}
      disabled={!onOpen}
      onPress={() => onOpen?.(c.id)}
      style={styles.row}
    >
      <CategoryIcon name={c.icon} color={c.color} size={36} />
      <View style={styles.main}>
        <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>{c.name}</Text>
        {c.budget_minor !== null && c.total_minor > c.budget_minor
          ? <Text style={{ color: colors.neg, fontSize: 14 }}>Over budget</Text>
          : <Text style={{ color: colors.ink2, fontSize: 14 }}>{c.count} {c.count === 1 ? 'transaction' : 'transactions'}</Text>}
      </View>
      <View style={styles.end}>
        <Text style={[styles.rowTitle, { color: colors.ink }]}>{formatMoney(c.total_minor)}</Text>
        <Text style={{ color: colors.ink2, fontSize: 14, marginTop: 2 }}>{percent(c.total_minor, out)}</Text>
      </View>
    </PressableScale>
  );
  return (
    <>
      {top.map((c) => spendingRow(c))}
      {expanded && rest.map((c) => spendingRow(c))}
      {grouped && (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={expanded ? 'Show fewer categories' : `Show ${rest.length} more categories`}
          onPress={onToggle}
          style={[styles.more, { backgroundColor: colors.fill }]}
        >
          <Text style={{ color: colors.ink, fontSize: 14, fontWeight: '600' }}>{expanded ? 'Show less' : 'Show more'}</Text>
        </PressableScale>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: spacing.xl },
  content: { paddingHorizontal: spacing.xl, paddingBottom: fabClearance },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: fontSize.screen, fontWeight: '800', marginTop: spacing.md },
  context: { fontSize: 15, fontWeight: '500', marginTop: 2, marginBottom: spacing.sm },
  filterButton: { height: 44, paddingHorizontal: 18, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 7, right: 7, width: 9, height: 9, borderRadius: 5, backgroundColor: actionColors.expense },
  dim: { flex: 1 },
  sheetLabel: { color: sheet.ink2, fontSize: 14, fontWeight: '600', marginTop: spacing.lg, marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  apply: { marginTop: spacing.xl, marginBottom: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60 },
  main: { flex: 1 },
  end: { alignItems: 'flex-end', maxWidth: '45%' },
  rowTitle: { fontSize: 16.5, fontWeight: '600' },
  more: { alignSelf: 'center', minHeight: 44, paddingHorizontal: 20, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginVertical: spacing.sm },
  foot: { fontSize: 12.5, lineHeight: 19, marginTop: 26 },
});
