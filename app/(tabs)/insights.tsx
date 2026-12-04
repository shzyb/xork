import { useFocusEffect, useRouter } from 'expo-router';
import { ChevronDown, Receipt } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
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
import { AccountDot } from '../../src/components/AccountButton';
import { currentPeriodKey, getEarliestMonth, getInsights, getMonthAccountTotals, getYearAccountTotals, getYearInsights, periodDates } from '../../src/db';
import { monthLabel, monthShort, shiftMonth, shortRange } from '../../src/dates';
import { typeTotals } from '../../src/insights';
import { formatMoney } from '../../src/money';
import { actionColors, fabClearance, fontSize, sheet, spacing, useColors } from '../../src/theme';
import { ACCOUNT_TYPES } from '../../src/types';
import type { AccountSpend, CategorySpend, InsightsData, MonthTotals } from '../../src/types';
import { useData } from '../../src/useData';

const TOP_COUNT = 5;

type Filter = { scope: 'month' | 'year'; month: string; year: string };

function percent(part: number, total: number) {
  const p = (part / total) * 100;
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
}

// The day in the period with the most expenses, across all categories.
function peakDay(byDay: InsightsData['byDay']): { day: number; total: number } | null {
  const totals = new Map<number, number>();
  for (const d of byDay) totals.set(d.day, (totals.get(d.day) ?? 0) + d.total_minor);
  let best: { day: number; total: number } | null = null;
  for (const [day, total] of totals) {
    if (!best || total > best.total) best = { day, total };
  }
  return best;
}

// The one of the twelve months with the most spending, if any month had spending.
function peakMonth(monthly: MonthTotals[]): MonthTotals | null {
  const spent = monthly.filter((m) => m.out_minor > 0);
  return spent.length === 0 ? null : spent.reduce((a, b) => (b.out_minor > a.out_minor ? b : a));
}

// Month or year. A month is one pay period; a year is its twelve periods named January to December.
// The filter sheet edits a draft copy, and Apply copies it into the page.
export default function Insights() {
  const colors = useColors();
  const router = useRouter();
  const current = currentPeriodKey();
  const [applied, setApplied] = useState<Filter>({ scope: 'month', month: current, year: current.slice(0, 4) });
  const [draft, setDraft] = useState<Filter>(applied);
  const [filtering, setFiltering] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const { scope, month, year } = applied;
  const earliest = useData(getEarliestMonth);
  const monthData = useData(() => (scope === 'month' ? getInsights(month) : Promise.resolve(null)), [scope, month]);
  const yearData = useData(() => (scope === 'year' ? getYearInsights(year) : Promise.resolve(null)), [scope, year]);
  const accountData = useData(
    () => (scope === 'month' ? getMonthAccountTotals(month) : getYearAccountTotals(year)),
    [scope, month, year],
  );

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

  const view = scope === 'month' ? monthData : yearData;
  const compared = scope === 'month' ? 'last period' : 'last year';

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]} edges={['top']}>
      <View style={[styles.header, { backgroundColor: colors.bg }]}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: colors.ink }]}>Insights</Text>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={isDefault ? 'Filter insights' : 'Filter insights, filter applied'}
            onPress={openFilter}
            style={[styles.monthPill, { backgroundColor: colors.fill }]}
          >
            <Text style={{ color: colors.ink, fontSize: 15, fontWeight: '600' }}>{scope === 'month' ? `${monthShort(month)} ${month.slice(0, 4)}` : year}</Text>
            <ChevronDown color={colors.ink} size={16} />
            {!isDefault && <View style={styles.dot} />}
          </PressableScale>
        </View>
        <Text style={[styles.context, { color: colors.ink2 }]}>{scope === 'month' ? shortRange(periodDates(month)) : 'January to December'}</Text>
      </View>
      <FadeScrollView contentContainerStyle={styles.content}>
        {view && (
          <>
            <Text style={[styles.summary, { color: colors.ink2 }]}>
              You earned <Text style={[styles.bold, { color: colors.ink }]}>{formatMoney(view.summary.in_minor)}</Text> and spent{' '}
              <Text style={[styles.bold, { color: colors.ink }]}>{formatMoney(view.summary.out_minor)}</Text>
              {view.summary.out_minor > view.summary.in_minor ? (
                <>, a shortfall of <Text style={[styles.bold, { color: colors.neg }]}>{formatMoney(view.summary.out_minor - view.summary.in_minor)}</Text></>
              ) : (
                <>, leaving <Text style={[styles.bold, { color: colors.ink }]}>{formatMoney(view.summary.in_minor - view.summary.out_minor)}</Text></>
              )}
              .
              {view.spending[0] && (
                <> Biggest expense: <Text style={[styles.bold, { color: colors.ink }]}>{view.spending[0].name}, {formatMoney(view.spending[0].total_minor)}</Text>.</>
              )}
            </Text>

            <CardRow view={view} />

            <ListHeading>Key insights</ListHeading>
            <KeyInsights
              view={view}
              compared={compared}
              peak={scope === 'month' && monthData ? peakDay(monthData.byDay) : null}
              peakMonth={scope === 'year' && yearData ? peakMonth(yearData.monthly) : null}
              isYear={scope === 'year'}
            />

            <ListHeading>Top categories</ListHeading>
            {view.spending.length === 0 ? (
              <EmptyState
                Icon={Receipt}
                title={scope === 'month' ? 'No expenses this month' : 'No expenses this year'}
                text={scope === 'month' ? 'Enter a transaction for this month to see it here.' : 'Enter a transaction in this year to see it here.'}
              />
            ) : (
              <CategoryList
                rows={view.spending}
                out={view.summary.out_minor}
                expanded={expanded}
                onToggle={() => setExpanded((e) => !e)}
                onOpen={(id) => router.push({ pathname: '/category-activity', params: scope === 'month' ? { id: String(id), month } : { id: String(id), year } })}
              />
            )}

            {accountData && <AccountSection accounts={accountData} out={view.summary.out_minor} />}
          </>
        )}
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

// Two equal cards: how much of the income was spent, and the share of income that was kept.
function CardRow({ view }: { view: { summary: { in_minor: number; out_minor: number } } }) {
  const colors = useColors();
  const { in_minor: income, out_minor: spent } = view.summary;
  const usedPct = income > 0 ? Math.round((spent / income) * 100) : null;
  const savedPct = income > 0 ? Math.round(((income - spent) / income) * 100) : null;
  return (
    <View style={styles.cards}>
      <View style={[styles.card, { backgroundColor: colors.fill }]}>
        <Text style={[styles.cardLabel, { color: colors.ink2 }]}>Income used</Text>
        <Text style={[styles.cardValue, { color: colors.ink }]}>{usedPct === null ? '—' : `${usedPct}%`}</Text>
        <Text style={[styles.cardNote, { color: colors.ink2 }]}>
          {income === 0 ? 'No income in this period' : spent > income ? 'You spent more than you earned' : 'Share of your income you spent'}
        </Text>
      </View>
      <View style={[styles.card, { backgroundColor: colors.fill }]}>
        <Text style={[styles.cardLabel, { color: colors.ink2 }]}>Savings rate</Text>
        <Text style={[styles.cardValue, { color: savedPct !== null && savedPct < 0 ? colors.neg : colors.ink }]}>
          {savedPct === null ? '—' : `${savedPct}%`}
        </Text>
        <Text style={[styles.cardNote, { color: colors.ink2 }]}>Share of your income you kept</Text>
      </View>
    </View>
  );
}

// Three short findings, each a bold headline with a grey line under it, separated by dashed lines.
function KeyInsights({ view, compared, peak, peakMonth, isYear }: {
  view: { summary: { out_minor: number }; previous: { out_minor: number }; spending: CategorySpend[] };
  compared: string;
  peak: { day: number; total: number } | null;
  peakMonth: MonthTotals | null;
  isYear: boolean;
}) {
  const colors = useColors();
  const top = view.spending[0];
  const spent = view.summary.out_minor;
  const before = view.previous.out_minor;
  const change = before > 0 ? Math.round(((spent - before) / before) * 100) : null;

  const items: { headline: string; body: string }[] = [
    top
      ? { headline: `${top.name} took ${percent(top.total_minor, spent)} of spending`, body: `${formatMoney(top.total_minor)} across ${top.count} ${top.count === 1 ? 'transaction' : 'transactions'}` }
      : { headline: 'No spending yet', body: 'Expenses you log will show up here' },
    change === null
      ? { headline: 'Nothing to compare yet', body: `Nothing was spent ${compared}` }
      : change >= 0
        ? { headline: `Spending up ${change}%`, body: `Compared with ${formatMoney(before)} ${compared}` }
        : { headline: `Spending down ${-change}%`, body: `Compared with ${formatMoney(before)} ${compared}` },
    isYear
      ? peakMonth
        ? { headline: `${monthLabel(peakMonth.month)} was your biggest month`, body: `${formatMoney(peakMonth.out_minor)} spent` }
        : { headline: 'No monthly pattern yet', body: 'Spending by month shows up once you log expenses' }
      : peak
        ? { headline: `Day ${peak.day} was your biggest day`, body: `${formatMoney(peak.total)} spent that day` }
        : { headline: 'No daily pattern yet', body: 'Spending by day shows up once you log expenses' },
  ];

  return (
    <View style={[styles.insights, { backgroundColor: colors.fill }]}>
      {items.map((item, i) => (
        <View key={item.headline} style={[styles.insight, i > 0 && { borderTopWidth: 1, borderTopColor: colors.ink3, borderStyle: 'dashed' }]}>
          <Text style={[styles.insightHead, { color: colors.ink }]}>{item.headline}</Text>
          <Text style={[styles.insightBody, { color: colors.ink2 }]}>{item.body}</Text>
        </View>
      ))}
    </View>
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

// Where the money went by account, in three parts: the tag summary, the totals by type and by account, and the credit
// cards' use against their limits. Spending with no account is shown as "No account", so the parts add up to the period's spending.
function AccountSection({ accounts, out }: { accounts: AccountSpend[]; out: number }) {
  const colors = useColors();
  const tagged = accounts.reduce((n, a) => n + a.spent_minor, 0);
  const untagged = Math.max(0, out - tagged);
  const used = accounts.filter((a) => a.count > 0);
  const types = typeTotals(accounts).filter((t) => t.spent_minor > 0);
  const cards = accounts.filter((a) => a.type === 'credit_card' && a.limit_minor !== null);
  const typeLabel = (type: AccountSpend['type']) => ACCOUNT_TYPES.find((t) => t.value === type);
  const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

  if (used.length === 0) {
    return (
      <>
        <ListHeading>Accounts</ListHeading>
        <Text style={[styles.hint, { color: colors.ink2 }]}>Tag an expense or income with an account to see where it goes here.</Text>
      </>
    );
  }

  const mostUsed = used.reduce((best, a) => (a.count > best.count ? a : best));
  const mostSpent = used.reduce((best, a) => (a.spent_minor > best.spent_minor ? a : best));
  const topType = types[0] ? typeLabel(types[0].type) : undefined;
  const headlines = [
    { headline: `${mostUsed.name} is your most used account`, body: `${mostUsed.count} ${mostUsed.count === 1 ? 'transaction' : 'transactions'}` },
    { headline: `${mostSpent.name} has the most spending`, body: `${formatMoney(mostSpent.spent_minor)} spent` },
    ...(topType && types[0]
      ? [{ headline: `${topType.label} accounts are your biggest type`, body: `${formatMoney(types[0].spent_minor)} spent` }]
      : []),
  ];

  return (
    <>
      <ListHeading>Accounts</ListHeading>
      <View style={[styles.insights, { backgroundColor: colors.fill }]}>
        {headlines.map((item, i) => (
          <View key={item.headline} style={[styles.insight, i > 0 && { borderTopWidth: 1, borderTopColor: colors.ink3, borderStyle: 'dashed' }]}>
            <Text style={[styles.insightHead, { color: colors.ink }]}>{item.headline}</Text>
            <Text style={[styles.insightBody, { color: colors.ink2 }]}>{item.body}</Text>
          </View>
        ))}
      </View>

      <ListHeading>By type</ListHeading>
      {types.map((t) => (
        <View key={t.type} style={styles.block}>
          <View style={styles.line}>
            <Text style={[styles.rowTitle, { color: colors.ink }]}>{`${typeLabel(t.type)?.emoji ?? ''} ${typeLabel(t.type)?.label ?? ''}`}</Text>
            <Text style={{ color: colors.ink2, fontSize: 14 }}>{`${formatMoney(t.spent_minor)} · ${percent(t.spent_minor, tagged)}`}</Text>
          </View>
          <View style={[styles.bar, { backgroundColor: colors.fill }]}>
            <View style={[styles.barFill, { backgroundColor: colors.ink, width: `${share(t.spent_minor, tagged)}%` }]} />
          </View>
        </View>
      ))}

      <ListHeading>By account</ListHeading>
      {used.map((a) => (
        <View key={a.id} style={styles.row}>
          <AccountDot account={a} size={36} />
          <View style={styles.main}>
            <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>{a.name}</Text>
            <Text style={{ color: colors.ink2, fontSize: 14 }}>{a.count} {a.count === 1 ? 'transaction' : 'transactions'}</Text>
          </View>
          <View style={styles.end}>
            <Text style={[styles.rowTitle, { color: colors.ink }]}>{formatMoney(a.spent_minor)}</Text>
            <Text style={{ color: colors.ink2, fontSize: 14, marginTop: 2 }}>{percent(a.spent_minor, out)}</Text>
          </View>
        </View>
      ))}
      {untagged > 0 && (
        <View style={styles.row}>
          <View style={[styles.plain, { backgroundColor: colors.fill }]} />
          <View style={styles.main}>
            <Text style={[styles.rowTitle, { color: colors.ink }]}>No account</Text>
            <Text style={{ color: colors.ink2, fontSize: 14 }}>Not tagged to an account</Text>
          </View>
          <View style={styles.end}>
            <Text style={[styles.rowTitle, { color: colors.ink }]}>{formatMoney(untagged)}</Text>
            <Text style={{ color: colors.ink2, fontSize: 14, marginTop: 2 }}>{percent(untagged, out)}</Text>
          </View>
        </View>
      )}

      {cards.length > 0 && <ListHeading>Credit cards</ListHeading>}
      {cards.map((a) => {
        const usedMinor = a.spent_minor - a.in_minor;
        const limit = a.limit_minor ?? 0;
        const over = usedMinor > limit;
        return (
          <View key={a.id} style={styles.block}>
            <View style={styles.line}>
              <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>{a.name}</Text>
              <Text style={{ color: over ? colors.neg : colors.ink2, fontSize: 14 }}>{`${formatMoney(usedMinor)} of ${formatMoney(limit)}`}</Text>
            </View>
            <View style={[styles.bar, { backgroundColor: colors.fill }]}>
              <View style={[styles.barFill, { backgroundColor: over ? colors.neg : colors.ink, width: `${Math.min(100, Math.max(0, share(usedMinor, limit)))}%` }]} />
            </View>
          </View>
        );
      })}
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
  monthPill: { height: 44, paddingHorizontal: 16, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { position: 'absolute', top: 7, right: 7, width: 9, height: 9, borderRadius: 5, backgroundColor: actionColors.expense },
  summary: { fontSize: 16, lineHeight: 24, marginTop: spacing.lg },
  bold: { fontWeight: '700' },
  cards: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.lg },
  card: { flex: 1, borderRadius: 22, padding: spacing.lg, minHeight: 150, justifyContent: 'space-between' },
  cardLabel: { fontSize: 14, fontWeight: '600' },
  cardValue: { fontSize: 40, fontWeight: '800', letterSpacing: -1 },
  cardNote: { fontSize: 13, lineHeight: 18 },
  insights: { borderRadius: 22, paddingHorizontal: spacing.lg, marginTop: spacing.sm },
  insight: { paddingVertical: 14 },
  insightHead: { fontSize: 16, fontWeight: '700' },
  insightBody: { fontSize: 14, lineHeight: 20, marginTop: 2 },
  dim: { flex: 1 },
  sheetLabel: { color: sheet.ink2, fontSize: 14, fontWeight: '600', marginTop: spacing.lg, marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  apply: { marginTop: spacing.xl, marginBottom: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60 },
  main: { flex: 1 },
  end: { alignItems: 'flex-end', maxWidth: '45%' },
  rowTitle: { fontSize: 16.5, fontWeight: '600' },
  more: { alignSelf: 'center', minHeight: 44, paddingHorizontal: 20, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginVertical: spacing.sm },
  hint: { fontSize: 14, lineHeight: 20, marginTop: spacing.sm },
  block: { marginTop: spacing.md },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 6 },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  plain: { width: 36, height: 36, borderRadius: 18 },
});
