export type ThemeSetting = 'system' | 'light' | 'dark';

export const THEME_OPTIONS: { value: ThemeSetting; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export type AccountType = 'cash' | 'debit' | 'savings' | 'credit';

export const ACCOUNT_TYPES: { value: AccountType; label: string; emoji: string }[] = [
  { value: 'cash', emoji: '💵', label: 'Cash' },
  { value: 'debit', emoji: '🏦', label: 'Debit' },
  { value: 'savings', emoji: '💰', label: 'Savings' },
  { value: 'credit', emoji: '💳', label: 'Credit card' },
];

export type Account = {
  id: number;
  name: string;
  type: AccountType;
  opening_minor: number; // starting balance; always 0 for a credit card (it starts with nothing used)
  color: string;
  limit_minor: number | null; // credit cards only
  due_day: number | null; // credit cards only: day of the month the payment is due, 1 to 31
  created_at: string;
};

export type CategoryKind = 'expense' | 'income';

export type Category = {
  id: number;
  name: string;
  kind: CategoryKind;
  icon: string;
  color: string;
  budget_minor: number | null;
  is_default: number;
  sort_order: number;
};

export type TransactionType = 'expense' | 'income' | 'transfer';

export type Transaction = {
  id: number;
  type: TransactionType;
  amount_minor: number;
  account_id: number;
  to_account_id: number | null;
  category_id: number | null;
  note: string;
  date: string;
  recurring_id: number | null;
  is_salary: number; // 1 when this income starts a pay period (Payday: salary mode)
  created_at: string;
};

// How a period is worked out. 'start' uses a fixed day of the month; 'salary' starts each period from a salary
// transaction (null until one is picked, which falls back to calendar months).
export type Payday = { mode: 'start'; startDay: number } | { mode: 'salary'; salaryId: number | null };

export type Frequency = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

export type Recurring = {
  id: number;
  name: string;
  type: 'expense' | 'income';
  amount_minor: number;
  account_id: number;
  category_id: number;
  freq: Frequency;
  anchor_day: number;
  next_date: string;
  active: number;
  is_salary: number;
};

export type TransactionRow = Transaction & {
  category_name: string | null;
  category_icon: string | null;
  category_color: string | null;
  account_name: string;
  to_account_name: string | null;
  recurring_name: string | null;
  recurring_freq: Frequency | null;
};

export type RecurringRow = Recurring & {
  account_name: string;
  category_name: string;
  category_icon: string;
  category_color: string;
};

export type TransactionFilter = {
  search: string;
  type: TransactionType | 'all';
  month: string | null;
  year: string | null; // a whole year (its twelve periods), from the Insights year view
  categoryId: number | null;
  accountId: number | null; // matches the account a transaction is from or, for a transfer, moved to
};

export type CategorySpend = {
  id: number;
  name: string;
  icon: string;
  color: string;
  budget_minor: number | null;
  total_minor: number;
  count: number;
};

export type MonthTotals = { month: string; in_minor: number; out_minor: number };

export type DaySpend = { day: number; total_minor: number };

// Home's net worth chart: the balance before this month, each day's income minus expenses, and the balance on this date last month.
// `prev…` is the period before: its starting balance, its daily changes, how many days it has, and the balance on the same day.
export type NetWorthTrend = {
  startMinor: number;
  daily: DaySpend[];
  prevStartMinor: number;
  prevDaily: DaySpend[];
  prevDays: number;
  prevPointMinor: number;
};

// Everything the Insights screen shows for one month.
export type InsightsData = {
  summary: { in_minor: number; out_minor: number };
  spending: CategorySpend[];
  byDay: { day: number; category_id: number; total_minor: number }[]; // expenses per day and category
  earliestMonth: string | null; // the month of the oldest transaction, for the month picker
  previous: { in_minor: number; out_minor: number }; // the period before this one, for the changes
};

// Everything the Insights year view shows: the twelve periods named for the year, January first.
export type YearInsights = {
  summary: { in_minor: number; out_minor: number };
  previous: { in_minor: number; out_minor: number }; // the year before
  spending: CategorySpend[];
  monthly: MonthTotals[];
};

// Notifications. Each kind is one toggle under Appearance → Notifications. The times are fixed in src/notify.ts.
export const NOTIFY_OPTIONS: { kind: NotifyKind; label: string; hint: string; on: boolean }[] = [
  { kind: 'weekly', label: 'Weekly summary', hint: 'Sunday 6pm: last week, your budget, and a highlight', on: true },
  { kind: 'gap', label: 'Tracking gap', hint: 'When nothing has been tracked for 3 days', on: true },
  { kind: 'morning', label: 'Morning reminder', hint: '8:30am: did you forget yesterday?', on: false },
  { kind: 'evening', label: 'Evening reminder', hint: '8pm: did you forget today?', on: false },
  { kind: 'night', label: 'Night reminder', hint: '10pm: last chance for today', on: false },
  { kind: 'budget', label: 'Budget alerts', hint: 'When a category reaches half, 80% or all of its budget', on: false },
  { kind: 'unusual', label: 'Unusual spending', hint: 'When a purchase is well above your usual for its category', on: false },
  { kind: 'milestones', label: 'Milestones', hint: 'Your first full month, 100 transactions, and your first month with spending below income', on: true },
];

export type NotifyKind = 'weekly' | 'morning' | 'evening' | 'night' | 'gap' | 'budget' | 'unusual' | 'milestones';

// What the notification engine needs to know, read from the database in a handful of aggregate queries.
export type NotifyFacts = {
  today: string; // YYYY-MM-DD
  lastEntry: string | null; // newest entry dated today or earlier
  loggedDays: string[]; // days with at least one entry, for the last 31 days
  dailyExpense: Record<string, number>; // spending per day in minor units, for the last 28 days
  budgets: { id: number; name: string; budget_minor: number; spent_minor: number }[]; // this month, categories with a budget
  sent: Record<string, string>; // alerts already sent: "budget-<id>" -> "YYYY-MM:level", "milestone-<name>" -> "1"
  unusualSeen: number; // the newest expense id already checked for unusual spending
  newExpenses: { id: number; name: string; amount_minor: number; average_minor: number; prior_count: number }[]; // today's expenses newer than unusualSeen
  firstEntryMonth: string | null; // YYYY-MM of the oldest entry
  transactionCount: number; // every entry ever recorded
  firstBelowIncomeMonth: string | null; // the oldest completed month where income was more than spending
};
