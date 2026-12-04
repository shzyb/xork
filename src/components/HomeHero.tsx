import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { shiftMonth } from '../dates';
import { currentPeriodKey, periodElapsed } from '../db';
import { formatMoney } from '../money';
import { fontSize, spacing, useColors } from '../theme';
import type { DaySpend } from '../types';
import { ChangeLine } from './ChangeLine';
import { RunningTotalChart } from './Charts';
import { Bone } from './Skeleton';
import { Text } from './Text';

const sum = (rows: { total_minor: number }[]) => rows.reduce((n, r) => n + r.total_minor, 0);

// The top of Home: this month's net total (money in minus money out), this month's spending against the same point
// last month, and the spending chart.
// Until the data arrives it shows grey blocks of about the same size, so nothing below it jumps when the chart appears.
export function HomeHero({ totals, spend, hidden }: {
  totals: { in_minor: number; out_minor: number } | undefined;
  spend: { daily: DaySpend[]; prevDaily: DaySpend[] } | undefined;
  hidden: boolean;
}) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  if (!totals || !spend) {
    return (
      <View style={{ marginTop: spacing.xxl }}>
        <Bone width={140} height={14} style={{ alignSelf: 'center' }} />
        <Bone width={190} height={fontSize.big - 8} radius={14} style={{ alignSelf: 'center', marginTop: 10 }} />
        <Bone width="100%" height={158} radius={14} style={{ marginTop: spacing.xl }} />
      </View>
    );
  }

  const month = currentPeriodKey();
  const elapsed = periodElapsed();
  const mask = (minor: number) => (hidden ? '••••••' : formatMoney(minor));
  const net = totals.in_minor - totals.out_minor;
  // This month's spending so far against last month's at the same point.
  const spentSoFar = sum(spend.daily);
  const lastMonthSoFar = sum(spend.prevDaily.filter((d) => d.day <= elapsed));
  const change = lastMonthSoFar > 0 ? spentSoFar - lastMonthSoFar : null;

  return (
    <View style={{ marginTop: spacing.xxl }}>
      <Text style={[styles.eyebrow, { color: colors.ink3 }]}>NET TOTAL THIS MONTH</Text>
      <Text style={[styles.big, { color: colors.ink }]} numberOfLines={1} adjustsFontSizeToFit>{mask(net)}</Text>

      <Text style={[styles.eyebrow, styles.spendEyebrow, { color: colors.ink3 }]}>SPENDING VS LAST MONTH</Text>
      <View style={styles.change}>
        {!!change && <ChangeLine up={change > 0} good={change < 0}>{`${mask(Math.abs(change))} vs last month`}</ChangeLine>}
      </View>

      <RunningTotalChart
        daily={spend.daily}
        prevDaily={spend.prevDaily}
        month={month}
        prevMonth={shiftMonth(month, -1)}
        elapsed={elapsed}
        width={width - spacing.xl * 2}
        height={120}
        hidden={hidden}
        legend={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  eyebrow: { fontSize: 12, fontWeight: '700', letterSpacing: 1, textAlign: 'center' },
  spendEyebrow: { marginTop: spacing.xl },
  big: { fontSize: fontSize.big, fontWeight: '800', letterSpacing: -1.5, textAlign: 'center', marginTop: 6 },
  change: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 22, marginTop: 4 },
});
