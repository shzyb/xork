import { parseBackup } from '../backup';
import { buildDemoBackup } from '../demoData';
import { shiftMonth } from '../dates';

const demo = () => buildDemoBackup('USD', '2026-10-19');

describe('buildDemoBackup', () => {
  it('is a valid backup that restores', () => {
    expect(parseBackup(JSON.stringify(demo())).ok).toBe(true);
  });

  it('covers two years up to today and not beyond', () => {
    const dates = demo().transactions.map((t) => t.date).sort();
    expect(dates[0] <= '2024-11-01').toBe(true);
    expect(dates[dates.length - 1] <= '2026-10-19').toBe(true);
    expect(demo().transactions.length).toBeGreaterThan(1000);
  });

  it('gives the same data every time', () => {
    expect(demo().transactions).toEqual(demo().transactions);
  });

  it('keeps recurring items due after today', () => {
    expect(demo().recurring.every((r) => r.next_date > '2026-10-19')).toBe(true);
  });

  it('has no transfers and gives every transaction a real account or none', () => {
    const backup = demo();
    const ids = new Set(backup.accounts.map((a) => a.id));
    expect(backup.transactions.some((t) => (t.type as string) === 'transfer')).toBe(false);
    expect(backup.transactions.every((t) => t.account_id === null || ids.has(t.account_id))).toBe(true);
  });

  it('keeps the card within its limit in every reset period', () => {
    const backup = demo();
    const card = backup.accounts.find((a) => a.type === 'credit_card')!;
    // A period is named by the month its reset day falls in.
    const periodOf = (date: string) => (Number(date.slice(8)) >= card.reset_day! ? date.slice(0, 7) : shiftMonth(date.slice(0, 7), -1));
    const used: Record<string, number> = {};
    for (const t of backup.transactions) {
      if (t.account_id !== card.id) continue;
      const p = periodOf(t.date);
      used[p] = (used[p] ?? 0) + (t.type === 'income' ? -t.amount_minor : t.amount_minor);
    }
    for (const total of Object.values(used)) expect(total).toBeLessThanOrEqual(card.limit_minor!);
  });

  it('scales amounts up for currencies without decimals', () => {
    const total = (b: ReturnType<typeof demo>) => b.transactions.reduce((sum, t) => sum + t.amount_minor, 0);
    expect(total(buildDemoBackup('PKR', '2026-10-19'))).toBeGreaterThan(total(demo()) * 50);
  });
});
