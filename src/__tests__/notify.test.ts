// The rules are pure; the phone and database parts are mocked out here.
jest.mock('expo-notifications', () => ({}));
jest.mock('../db', () => ({ getNotifyFacts: jest.fn(), getNotifyFlags: jest.fn(), saveNotifyState: jest.fn() }));

import { planNotifications } from '../notify';
import { setAppCurrency, formatMoney } from '../money';
import { shiftDays } from '../dates';
import { NOTIFY_OPTIONS } from '../types';
import type { NotifyFacts, NotifyKind } from '../types';

// Wednesday 18 November 2026, 10:00
const TODAY = '2026-11-18';
const NOW = new Date(2026, 10, 18, 10, 0);

const ALL_OFF = Object.fromEntries(NOTIFY_OPTIONS.map((o) => [o.kind, false])) as Record<NotifyKind, boolean>;
const only = (...kinds: NotifyKind[]) => ({ ...ALL_OFF, ...Object.fromEntries(kinds.map((k) => [k, true])) }) as Record<NotifyKind, boolean>;

function facts(over: Partial<NotifyFacts> = {}): NotifyFacts {
  return {
    today: TODAY,
    lastEntry: TODAY,
    loggedDays: [],
    dailyExpense: {},
    budgets: [],
    sent: {},
    unusualSeen: 0,
    newExpenses: [],
    firstEntryMonth: null,
    transactionCount: 0,
    firstBelowIncomeMonth: null,
    ...over,
  };
}

// The days `from` back to `to` back from today, e.g. daysBack(1, 5) is yesterday to five days ago.
const daysBack = (from: number, to: number) => {
  const out: string[] = [];
  for (let i = from; i <= to; i++) out.push(shiftDays(TODAY, -i));
  return out;
};

const find = <T extends { id: string }>(items: T[], id: string) => items.find((i) => i.id === id);

beforeAll(() => setAppCurrency('USD'));

describe('reminders', () => {
  // Five of the seven days before the target are logged, so the habit holds.
  const habit = daysBack(1, 5);

  it('the morning reminder fires at 8:30 tomorrow when yesterday is empty and the habit holds', () => {
    const plan = planNotifications(facts({ loggedDays: habit }), only('morning'), NOW);
    expect(find(plan.items, 'morning')?.at).toEqual(new Date(2026, 10, 19, 8, 30));
  });

  it('the morning reminder is about the day before it fires, so an entry that day cancels it', () => {
    const withToday = planNotifications(facts({ loggedDays: [TODAY, ...habit] }), only('morning'), NOW);
    expect(find(withToday.items, 'morning')).toBeUndefined();
  });

  it('the evening reminder is skipped once today has an entry', () => {
    const logged = planNotifications(facts({ loggedDays: [TODAY, ...habit] }), only('evening'), NOW);
    expect(find(logged.items, 'evening')).toBeUndefined();

    const empty = planNotifications(facts({ loggedDays: habit }), only('evening'), NOW);
    expect(find(empty.items, 'evening')?.at).toEqual(new Date(2026, 10, 18, 20, 0));
  });

  it('the night reminder fires at 22:00 today', () => {
    const plan = planNotifications(facts({ loggedDays: habit }), only('night'), NOW);
    expect(find(plan.items, 'night')?.at).toEqual(new Date(2026, 10, 18, 22, 0));
  });

  it('a reminder whose time has passed moves to the next day', () => {
    const late = new Date(2026, 10, 18, 21, 0);
    const plan = planNotifications(facts({ loggedDays: habit }), only('evening'), late);
    expect(find(plan.items, 'evening')?.at).toEqual(new Date(2026, 10, 19, 20, 0));
  });

  it('no reminder goes out until the user tracks on five of the seven days before', () => {
    const four = daysBack(1, 4);
    const plan = planNotifications(facts({ loggedDays: four }), only('morning', 'evening', 'night'), NOW);
    expect(plan.items).toEqual([]);
  });
});

describe('tracking gap', () => {
  it('fires at 6pm three days after the last entry', () => {
    const plan = planNotifications(facts({ lastEntry: shiftDays(TODAY, -2) }), only('gap'), NOW);
    expect(find(plan.items, 'gap')).toMatchObject({ at: new Date(2026, 10, 19, 18, 0), body: "You haven't tracked anything for 3 days." });
  });

  it('is skipped when that time has already passed', () => {
    const plan = planNotifications(facts({ lastEntry: shiftDays(TODAY, -4) }), only('gap'), NOW);
    expect(find(plan.items, 'gap')).toBeUndefined();
  });

  it('is skipped when nothing has ever been tracked', () => {
    const plan = planNotifications(facts({ lastEntry: null }), only('gap'), NOW);
    expect(plan.items).toEqual([]);
  });
});

describe('weekly summary', () => {
  it('is scheduled for the next Sunday at 6pm', () => {
    const plan = planNotifications(facts({ dailyExpense: { [TODAY]: 1000 } }), only('weekly'), NOW);
    expect(find(plan.items, 'weekly')?.at).toEqual(new Date(2026, 10, 22, 18, 0));
  });

  it('says so when spending is at least 20% lower than the week before', () => {
    const dailyExpense: Record<string, number> = {};
    daysBack(0, 6).forEach((d) => (dailyExpense[d] = 800));
    daysBack(7, 13).forEach((d) => (dailyExpense[d] = 1000));
    const plan = planNotifications(facts({ dailyExpense }), only('weekly'), NOW);
    const body = find(plan.items, 'weekly')?.body ?? '';
    expect(body).toContain('You spent ' + formatMoney(5600) + ' in the last 7 days.');
    expect(body).toContain('20% lower than the week before');
  });

  it('gives the budget line with the days left in the month', () => {
    const plan = planNotifications(
      facts({ budgets: [{ id: 1, name: 'Dining out', budget_minor: 100000, spent_minor: 68000 }] }),
      only('weekly'),
      NOW,
    );
    expect(find(plan.items, 'weekly')?.body).toContain("You're 68% through your monthly budget, with 12 days remaining.");
  });

  it('is not sent when the user has no entries at all', () => {
    const plan = planNotifications(facts({ lastEntry: null }), only('weekly'), NOW);
    expect(plan.items).toEqual([]);
  });
});

describe('budget alerts', () => {
  const budget = (spent: number) => facts({ budgets: [{ id: 7, name: 'Dining out', budget_minor: 100000, spent_minor: spent }] });

  it('fires straight away at the highest threshold reached, and records it', () => {
    const plan = planNotifications(budget(85000), only('budget'), NOW);
    expect(find(plan.items, 'budget-7-2026-11-80')).toMatchObject({ at: null, body: "You've used 80% of your Dining out budget this month." });
    expect(plan.sent['budget-7']).toBe('2026-11:80');
  });

  it('does not fire the same threshold twice in a month', () => {
    const plan = planNotifications({ ...budget(85000), sent: { 'budget-7': '2026-11:80' } }, only('budget'), NOW);
    expect(plan.items).toEqual([]);
  });

  it('fires the next threshold when it is reached', () => {
    const plan = planNotifications({ ...budget(100000), sent: { 'budget-7': '2026-11:80' } }, only('budget'), NOW);
    expect(plan.items).toHaveLength(1);
    expect(plan.sent['budget-7']).toBe('2026-11:100');
  });

  it('fires again in a new month', () => {
    const plan = planNotifications({ ...budget(85000), sent: { 'budget-7': '2026-10:100' } }, only('budget'), NOW);
    expect(plan.items).toHaveLength(1);
  });

  it('does nothing when the alert is switched off', () => {
    const plan = planNotifications(budget(100000), only(), NOW);
    expect(plan.items).toEqual([]);
    expect(plan.sent).toEqual({});
  });
});

describe('unusual spending', () => {
  const expense = (amount: number, prior: number) => facts({
    newExpenses: [{ id: 42, name: 'Dining out', amount_minor: amount, average_minor: 100000, prior_count: prior }],
  });

  it('fires when an expense is three times the usual, with enough history', () => {
    const plan = planNotifications(expense(300000, 5), only('unusual'), NOW);
    expect(find(plan.items, 'unusual-42')).toMatchObject({ at: null });
  });

  it('does not fire for an ordinary expense', () => {
    const plan = planNotifications(expense(200000, 5), only('unusual'), NOW);
    expect(plan.items).toEqual([]);
  });

  it('does not fire before there are five earlier expenses to compare with', () => {
    const plan = planNotifications(expense(300000, 4), only('unusual'), NOW);
    expect(plan.items).toEqual([]);
  });

  it('moves the seen mark forward even when the alert is off, so old expenses are not checked later', () => {
    const plan = planNotifications(expense(300000, 5), only(), NOW);
    expect(plan.items).toEqual([]);
    expect(plan.unusualSeen).toBe(42);
  });
});

describe('milestones', () => {
  it('the first month completes once the month after the first entry has started', () => {
    const plan = planNotifications(facts({ firstEntryMonth: '2026-10' }), only('milestones'), NOW);
    expect(find(plan.items, 'milestone-first-month')).toMatchObject({ at: null, title: 'Milestone' });
    expect(plan.sent['milestone-first-month']).toBe('1');
  });

  it('the first month does not complete while its own month is still running', () => {
    const plan = planNotifications(facts({ firstEntryMonth: '2026-11' }), only('milestones'), NOW);
    expect(find(plan.items, 'milestone-first-month')).toBeUndefined();
  });

  it('announces 100 transactions once, and not before', () => {
    const under = planNotifications(facts({ transactionCount: 99 }), only('milestones'), NOW);
    expect(find(under.items, 'milestone-100')).toBeUndefined();

    const reached = planNotifications(facts({ transactionCount: 100 }), only('milestones'), NOW);
    expect(find(reached.items, 'milestone-100')).toBeDefined();

    const again = planNotifications(facts({ transactionCount: 120, sent: reached.sent }), only('milestones'), NOW);
    expect(find(again.items, 'milestone-100')).toBeUndefined();
  });

  it('names the first month that ended with income above spending', () => {
    const plan = planNotifications(facts({ firstBelowIncomeMonth: '2026-09' }), only('milestones'), NOW);
    expect(find(plan.items, 'milestone-below-income')?.body).toBe('In September 2026 you spent less than you earned. First time!');
  });

  it('is marked as done but not sent when the milestones switch is off', () => {
    const plan = planNotifications(facts({ transactionCount: 150, firstEntryMonth: '2026-10' }), only(), NOW);
    expect(plan.items).toEqual([]);
    expect(plan.sent['milestone-100']).toBe('1');
    expect(plan.sent['milestone-first-month']).toBe('1');
  });
});
