import * as Notifications from 'expo-notifications';
import { getNotifyFacts, getNotifyFlags, saveNotifyState } from './db';
import { daysInMonth, monthLabel, shiftDays } from './dates';
import { formatMoney } from './money';
import type { NotifyFacts, NotifyKind } from './types';

// What the phone should show. `at` null means show now (budget and unusual alerts); otherwise it is scheduled.
export type PlannedNotification = { id: string; title: string; body: string; at: Date | null };

export type NotifyPlan = {
  items: PlannedNotification[];
  sent: Record<string, string>; // budget alerts already sent, to save back
  unusualSeen: number; // to save back, so an old expense is never checked twice
};

// Fixed times. Reminders and summaries are not user-settable.
const WEEKLY = { weekday: 0, hour: 18, minute: 0 }; // Sunday
const MORNING = { hour: 8, minute: 30 };
const EVENING = { hour: 20, minute: 0 };
const NIGHT = { hour: 22, minute: 0 };
const GAP = { days: 3, hour: 18, minute: 0 };

const HABIT_DAYS = 7; // the reminders need entries on this many of the days before
const HABIT_MIN = 5;
const LEVELS = [100, 80, 50]; // budget alert thresholds, highest first
const UNUSUAL_RATIO = 3; // an expense this many times the category's usual amount
const UNUSUAL_MIN_PRIOR = 5; // ...and only once the category has this many earlier expenses

// A local date-time from a YYYY-MM-DD day and a clock time.
function at(day: string, hour: number, minute: number): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, hour, minute);
}

function weekday(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}

// The next time of day after `now`: today if it is still ahead, otherwise tomorrow.
function nextDaily(now: Date, today: string, time: { hour: number; minute: number }): { day: string; at: Date } {
  const day = at(today, time.hour, time.minute) > now ? today : shiftDays(today, 1);
  return { day, at: at(day, time.hour, time.minute) };
}

// The next Sunday at 6pm after `now`.
function nextWeekly(now: Date, today: string): Date {
  for (let i = 0; i <= 7; i++) {
    const day = shiftDays(today, i);
    const when = at(day, WEEKLY.hour, WEEKLY.minute);
    if (weekday(day) === WEEKLY.weekday && when > now) return when;
  }
  return at(shiftDays(today, 7), WEEKLY.hour, WEEKLY.minute);
}

// Plan the notifications that should exist now. Pure: give it the facts and the switches, get back what to show.
export function planNotifications(facts: NotifyFacts, on: Record<NotifyKind, boolean>, now: Date): NotifyPlan {
  const items: PlannedNotification[] = [];
  const logged = new Set(facts.loggedDays);
  const today = facts.today;
  const sent = { ...facts.sent };
  const month = today.slice(0, 7);

  // Reminders: only once the user tracks most days, and only for a day with no entry yet.
  const habit = (day: string) => {
    let days = 0;
    for (let i = 1; i <= HABIT_DAYS; i++) if (logged.has(shiftDays(day, -i))) days++;
    return days >= HABIT_MIN;
  };
  const reminder = (kind: 'morning' | 'evening' | 'night', time: { hour: number; minute: number }, title: string, body: string) => {
    if (!on[kind]) return;
    const next = nextDaily(now, today, time);
    // The morning one asks about the day before; the evening and night ones ask about the day they are for.
    const checkedDay = kind === 'morning' ? shiftDays(next.day, -1) : next.day;
    if (logged.has(checkedDay) || !habit(next.day)) return;
    items.push({ id: kind, title, body, at: next.at });
  };
  reminder('morning', MORNING, 'Reminder', 'Did you forget to track anything yesterday?');
  reminder('evening', EVENING, 'Reminder', 'Did you forget to track something today?');
  reminder('night', NIGHT, 'Reminder', 'Last call for today. Anything to track before bed?');

  // Tracking gap: three days after the last entry, if that time is still ahead.
  if (on.gap && facts.lastEntry) {
    const when = at(shiftDays(facts.lastEntry, GAP.days), GAP.hour, GAP.minute);
    if (when > now) items.push({ id: 'gap', title: 'Tracking gap', body: `You haven't tracked anything for ${GAP.days} days.`, at: when });
  }

  // Weekly summary: last 7 days, with a budget line, a highlight and a weekend note when they apply.
  if (on.weekly && facts.lastEntry) {
    const spentFrom = (fromBack: number, toBack: number) => {
      let total = 0;
      for (let i = toBack; i <= fromBack; i++) total += facts.dailyExpense[shiftDays(today, -i)] ?? 0;
      return total;
    };
    const last7 = spentFrom(6, 0);
    const previous7 = spentFrom(13, 7);
    const lines = [`You spent ${formatMoney(last7)} in the last 7 days.`];
    if (previous7 > 0 && last7 <= previous7 * 0.8) {
      lines.push(`Spending is ${Math.round((1 - last7 / previous7) * 100)}% lower than the week before. Nice progress!`);
    }
    const budget = facts.budgets.reduce((sum, b) => sum + b.budget_minor, 0);
    if (budget > 0) {
      const spent = facts.budgets.reduce((sum, b) => sum + b.spent_minor, 0);
      const left = daysInMonth(month) - Number(today.slice(8, 10));
      lines.push(`You're ${Math.round((spent / budget) * 100)}% through your monthly budget, with ${left} days remaining.`);
    }
    const weekend = averageOver(facts, [0, 6]);
    const weekdays = averageOver(facts, [1, 2, 3, 4, 5]);
    if (weekdays > 0 && weekend - weekdays >= weekdays * 0.2) {
      lines.push(`Your average weekend spending is ${formatMoney(weekend - weekdays)} higher than weekdays.`);
    }
    items.push({ id: 'weekly', title: 'Weekly summary', body: lines.join(' '), at: nextWeekly(now, today) });
  }

  // Budget alerts: once per threshold per month, shown straight away.
  for (const b of facts.budgets) {
    if (!on.budget || b.budget_minor <= 0) continue;
    const level = LEVELS.find((l) => b.spent_minor * 100 >= b.budget_minor * l);
    if (level === undefined) continue;
    const key = `budget-${b.id}`;
    const [prevMonth, prevLevel] = (facts.sent[key] ?? '').split(':');
    if (prevMonth === month && level <= Number(prevLevel)) continue;
    sent[key] = `${month}:${level}`;
    const body = level === 100
      ? `You've reached your ${b.name} budget this month.`
      : `You've used ${level === 50 ? 'half' : `${level}%`} of your ${b.name} budget this month.`;
    items.push({ id: `budget-${b.id}-${month}-${level}`, title: 'Budget alert', body, at: null });
  }

  // Unusual spending: only expenses logged today that have not been checked yet.
  let unusualSeen = facts.unusualSeen;
  for (const e of facts.newExpenses) {
    unusualSeen = Math.max(unusualSeen, e.id);
    if (!on.unusual || e.prior_count < UNUSUAL_MIN_PRIOR || e.amount_minor < UNUSUAL_RATIO * e.average_minor) continue;
    items.push({
      id: `unusual-${e.id}`,
      title: 'Unusual spending',
      body: `${formatMoney(e.amount_minor)} on ${e.name} is well above your usual ${formatMoney(e.average_minor)}.`,
      at: null,
    });
  }

  // Milestones, each announced once. They are marked done even when the switch is off, so switching it on later
  // does not announce old milestones.
  const milestone = (name: string, reached: boolean, body: string) => {
    const key = `milestone-${name}`;
    if (!reached || sent[key]) return;
    sent[key] = '1';
    if (on.milestones) items.push({ id: key, title: 'Milestone', body, at: null });
  };
  milestone('first-month', facts.firstEntryMonth !== null && facts.firstEntryMonth < month, 'Your first month is complete. Open Insights to see how it went.');
  milestone('100', facts.transactionCount >= 100, "You've recorded 100 transactions. Your history is getting useful.");
  if (facts.firstBelowIncomeMonth) {
    milestone('below-income', true, `In ${monthLabel(facts.firstBelowIncomeMonth)} you spent less than you earned. First time!`);
  }

  return { items, sent, unusualSeen };
}

// Average spend per day over the last 28 days, counting only days whose weekday is in `weekdays` (0 = Sunday).
function averageOver(facts: NotifyFacts, weekdays: number[]): number {
  let total = 0;
  let days = 0;
  for (let i = 0; i < 28; i++) {
    const day = shiftDays(facts.today, -i);
    if (!weekdays.includes(weekday(day))) continue;
    total += facts.dailyExpense[day] ?? 0;
    days++;
  }
  return days === 0 ? 0 : total / days;
}

// Shows alerts while the app is open, and creates the Android channel. Called once on launch.
export async function setupNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
  await Notifications.setNotificationChannelAsync('default', { name: 'Reminders', importance: Notifications.AndroidImportance.DEFAULT });
}

// Asks for permission if it has not been granted. Returns whether notifications are allowed.
export async function askNotificationPermission(): Promise<boolean> {
  if ((await Notifications.getPermissionsAsync()).granted) return true;
  return (await Notifications.requestPermissionsAsync()).granted;
}

// Brings the scheduled notifications in line with the data. Runs one at a time, and every write and every return to the app calls it.
let queue: Promise<void> = Promise.resolve();

export function syncNotifications(): Promise<void> {
  queue = queue.then(runSync).catch(() => undefined);
  return queue;
}

async function runSync() {
  // Without permission nothing is scheduled and the alert state does not move, so alerts are not lost.
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  const [flags, facts] = await Promise.all([getNotifyFlags(), getNotifyFacts()]);
  const plan = planNotifications(facts, flags, new Date());
  await saveNotifyState(facts, plan);
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const n of plan.items) {
    await Notifications.scheduleNotificationAsync({
      identifier: n.id,
      content: { title: n.title, body: n.body },
      trigger: n.at ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.at } : null,
    });
  }
}
