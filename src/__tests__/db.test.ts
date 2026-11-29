import { getEntryDefaults, saveNotifyState, getInsights, getYearInsights,getPayday, setPayday, getCategories, getNetWorthTrend, reorderCategories, getRecurringActivity, logRecurringNow, setRecurringActive, skipRecurring, deleteAllData, exportAll, NO_FILTER, replaceAllData, addAccount, addCategory, addRecurring, deleteRecurring, logDueRecurring, updateRecurring, addTransaction, buildFilter, completeWelcome, Db, deleteAccount, deleteCategory, deleteTransaction, getVersion, openDb, setCurrency, subscribe, setHideBalances, setTheme, updateAccount, updateCategory, updateTransaction } from '../db';
import { formatMoney } from '../money';

function fakeDb(overrides: Partial<Db> = {}): Db {
  return {
    execAsync: jest.fn().mockResolvedValue(undefined),
    runAsync: jest.fn().mockResolvedValue({}),
    getFirstAsync: jest.fn().mockResolvedValue({ user_version: 8 }),
    getAllAsync: jest.fn().mockResolvedValue([]),
    withTransactionAsync: jest.fn(async (task: () => Promise<void>) => task()),
    ...overrides,
  } as Db;
}

describe('change listeners', () => {
  it('a successful write bumps version and calls listeners', async () => {
    await openDb(fakeDb());
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await setCurrency('USD');

    expect(getVersion()).toBe(before + 1);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('a failed write changes nothing and calls no listeners', async () => {
    await openDb(fakeDb({ runAsync: jest.fn().mockRejectedValue(new Error('disk full')) }));
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await expect(setCurrency('PKR')).rejects.toThrow('disk full');

    expect(getVersion()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    off();
  });

  it('listeners already see the new currency when they are called', async () => {
    await openDb(fakeDb());
    let seen = '';
    const off = subscribe(() => {
      seen = formatMoney(100);
    });

    await setCurrency('PKR');
    expect(seen).toBe('Rs 1');
    await setCurrency('USD');
    expect(seen).toBe('$1.00');
    off();
  });

  it('completeWelcome saves currency and onboarded in one transaction', async () => {
    const db = fakeDb();
    await openDb(db);

    await completeWelcome('AED');

    expect(db.withTransactionAsync).toHaveBeenCalledTimes(1);
    expect(db.runAsync).toHaveBeenCalledWith(expect.any(String), 'currency', 'AED');
    expect(db.runAsync).toHaveBeenCalledWith(expect.any(String), 'onboarded', '1');
  });
});

const LUNCH = {
  type: 'expense' as const,
  amount_minor: 45000,
  account_id: 1,
  to_account_id: null,
  category_id: 2,
  note: 'Lunch',
  date: '2026-09-30',
  is_salary: 0,
};

describe('addTransaction', () => {
  it('inserts the row, bumps version and calls listeners', async () => {
    const db = fakeDb();
    await openDb(db);
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await addTransaction(LUNCH);

    expect(db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO transactions'),
      'expense', 45000, 1, null, 2, 'Lunch', '2026-09-30', 0, expect.any(String),
    );
    expect(getVersion()).toBe(before + 1);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('a failed insert changes nothing and calls no listeners', async () => {
    await openDb(fakeDb({ runAsync: jest.fn().mockRejectedValue(new Error('disk full')) }));
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await expect(addTransaction(LUNCH)).rejects.toThrow('disk full');

    expect(getVersion()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    off();
  });
});

describe.each([
  ['updateTransaction', () => updateTransaction(7, LUNCH), 'UPDATE transactions', ['expense', 45000, 1, null, 2, 'Lunch', '2026-09-30', 0, 7]],
  ['deleteTransaction', () => deleteTransaction(7), 'DELETE FROM transactions', [7]],
])('%s', (_name, run, sql, params) => {
  it('runs the statement, bumps version and calls listeners', async () => {
    const db = fakeDb();
    await openDb(db);
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await run();

    expect(db.runAsync).toHaveBeenCalledWith(expect.stringContaining(sql), ...params);
    expect(getVersion()).toBe(before + 1);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('a failed statement changes nothing and calls no listeners', async () => {
    await openDb(fakeDb({ runAsync: jest.fn().mockRejectedValue(new Error('disk full')) }));
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await expect(run()).rejects.toThrow('disk full');

    expect(getVersion()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    off();
  });
});

const FOOD = { name: 'Food', kind: 'expense' as const, icon: 'utensils', color: '#FF8A00', budget_minor: null };

describe.each([
  ['addAccount', () => addAccount({ name: 'Bank', type: 'debit', opening_minor: 5000, color: '#3B82F6', limit_minor: null, due_day: null }), 'INSERT INTO accounts'],
  ['updateAccount', () => updateAccount(3, { name: 'Bank', type: 'debit', opening_minor: 5000, color: '#3B82F6', limit_minor: null, due_day: null }), 'UPDATE accounts'],
  ['addCategory', () => addCategory(FOOD), 'INSERT INTO categories'],
  ['updateCategory', () => updateCategory(3, FOOD), 'UPDATE categories'],
  ['setTheme', () => setTheme('dark'), 'INSERT OR REPLACE INTO settings'],
  ['setHideBalances', () => setHideBalances(true), 'INSERT OR REPLACE INTO settings'],
])('%s', (_name, run, sql) => {
  it('bumps version and calls listeners', async () => {
    const db = fakeDb();
    await openDb(db);
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await run();

    expect((db.runAsync as jest.Mock).mock.calls[0][0]).toContain(sql);
    expect(getVersion()).toBe(before + 1);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('a failed write changes nothing and calls no listeners', async () => {
    await openDb(fakeDb({ runAsync: jest.fn().mockRejectedValue(new Error('disk full')) }));
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await expect(run()).rejects.toThrow('disk full');

    expect(getVersion()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    off();
  });
});

describe('deleteAccount', () => {
  it('deletes its transactions, recurring items and the account in one SQL transaction', async () => {
    const db = fakeDb();
    await openDb(db);
    const listener = jest.fn();
    const off = subscribe(listener);

    await deleteAccount(4);

    expect(db.withTransactionAsync).toHaveBeenCalledTimes(1);
    const sql = (db.runAsync as jest.Mock).mock.calls.map((call) => call[0] as string);
    expect(sql).toEqual([
      expect.stringContaining('DELETE FROM transactions WHERE account_id = ? OR to_account_id = ?'),
      expect.stringContaining('DELETE FROM recurring'),
      expect.stringContaining('DELETE FROM accounts'),
    ]);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('a failure part-way changes nothing and calls no listeners', async () => {
    const runAsync = jest.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('disk full'));
    await openDb(fakeDb({ runAsync }));
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await expect(deleteAccount(4)).rejects.toThrow('disk full');

    expect(getVersion()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    off();
  });
});

describe('category order', () => {
  it('a new category goes to the top of its kind', async () => {
    const db = fakeDb();
    await openDb(db);

    await addCategory(FOOD);

    expect(db.runAsync).toHaveBeenCalledWith(expect.stringContaining('MIN(sort_order)'), 'Food', 'expense', 'utensils', '#FF8A00', null, 'expense');
  });

  it('reordering saves each position in one SQL transaction and bumps the version', async () => {
    const db = fakeDb();
    await openDb(db);
    const listener = jest.fn();
    const off = subscribe(listener);

    await reorderCategories([7, 3, 9]);

    expect(db.withTransactionAsync).toHaveBeenCalledTimes(1);
    expect(db.runAsync).toHaveBeenNthCalledWith(1, 'UPDATE categories SET sort_order = ? WHERE id = ?', 0, 7);
    expect(db.runAsync).toHaveBeenNthCalledWith(2, 'UPDATE categories SET sort_order = ? WHERE id = ?', 1, 3);
    expect(db.runAsync).toHaveBeenNthCalledWith(3, 'UPDATE categories SET sort_order = ? WHERE id = ?', 2, 9);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('a failed reorder calls no listeners', async () => {
    await openDb(fakeDb({ runAsync: jest.fn().mockRejectedValue(new Error('disk full')) }));
    const listener = jest.fn();
    const off = subscribe(listener);

    await expect(reorderCategories([7, 3])).rejects.toThrow('disk full');

    expect(listener).not.toHaveBeenCalled();
    off();
  });

  it('lists categories in their own order with the Other ones last', async () => {
    const db = fakeDb();
    await openDb(db);
    await getCategories();
    expect(db.getAllAsync).toHaveBeenCalledWith('SELECT * FROM categories ORDER BY is_default, sort_order, id');
  });
});

describe('deleteCategory', () => {
  it('moves transactions and recurring items to Other, then deletes, in one SQL transaction', async () => {
    const getFirstAsync = jest
      .fn()
      .mockResolvedValueOnce({ user_version: 8 })
      .mockResolvedValueOnce(null) // currency setting during openDb
      .mockResolvedValueOnce(null) // payday settings during openDb
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ kind: 'expense', is_default: 0 })
      .mockResolvedValueOnce({ id: 24 });
    const db = fakeDb({ getFirstAsync });
    await openDb(db);
    const listener = jest.fn();
    const off = subscribe(listener);

    await deleteCategory(9);

    expect(db.withTransactionAsync).toHaveBeenCalledTimes(1);
    expect(db.runAsync).toHaveBeenNthCalledWith(1, expect.stringContaining('UPDATE transactions SET category_id'), 24, 9);
    expect(db.runAsync).toHaveBeenNthCalledWith(2, expect.stringContaining('UPDATE recurring SET category_id'), 24, 9);
    expect(db.runAsync).toHaveBeenNthCalledWith(3, expect.stringContaining('DELETE FROM categories'), 9);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('refuses to delete an Other category and changes nothing', async () => {
    const getFirstAsync = jest
      .fn()
      .mockResolvedValueOnce({ user_version: 8 })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ kind: 'expense', is_default: 1 });
    const db = fakeDb({ getFirstAsync });
    await openDb(db);
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await expect(deleteCategory(24)).rejects.toThrow('cannot be deleted');

    expect(db.runAsync).not.toHaveBeenCalled();
    expect(getVersion()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    off();
  });
});

const RENT = {
  name: 'Rent', type: 'expense' as const, amount_minor: 8500000, account_id: 1, category_id: 5,
  freq: 'monthly' as const, anchor_day: 31, next_date: '2026-10-31', active: 1, is_salary: 0,
};

describe('logDueRecurring', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 3, 30, 12)); // 30 April 2026, local time
  });
  afterEach(() => jest.useRealTimers());

  const due = (next_date: string) => ({ id: 7, ...RENT, next_date });
  const dbWith = (rows: unknown[], count: number) =>
    fakeDb({
      getFirstAsync: jest.fn().mockResolvedValueOnce({ user_version: 8 }).mockResolvedValueOnce(null).mockResolvedValue({ count }),
      getAllAsync: jest.fn().mockResolvedValue(rows),
    });

  it('does nothing, and does not notify, when nothing is due', async () => {
    const db = dbWith([], 0);
    await openDb(db);
    const listener = jest.fn();
    const off = subscribe(listener);

    await logDueRecurring();

    expect(db.withTransactionAsync).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
    off();
  });

  it('logs one transaction per missed date and moves next_date past today, in one SQL transaction', async () => {
    // Rent is due on the 31st: missed 31 Jan, 28 Feb (clamped), 31 Mar. Next is 30 April, which is today, so it is logged too.
    const db = dbWith([due('2026-01-31')], 1);
    await openDb(db);
    const listener = jest.fn();
    const off = subscribe(listener);

    await logDueRecurring();

    expect(db.withTransactionAsync).toHaveBeenCalledTimes(1);
    const calls = (db.runAsync as jest.Mock).mock.calls;
    const inserted = calls.filter((c) => (c[0] as string).includes('INSERT INTO transactions'));
    expect(inserted.map((c) => c[6])).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect(inserted[0].slice(1, 8)).toEqual(['expense', 8500000, 1, 5, 'Rent', '2026-01-31', 7]);
    expect(calls[calls.length - 1]).toEqual([expect.stringContaining('UPDATE recurring SET next_date'), '2026-05-31', 7]);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('a failure part-way changes nothing and calls no listeners', async () => {
    const db = dbWith([due('2026-03-31')], 1);
    (db.runAsync as jest.Mock).mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('disk full'));
    await openDb(db);
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await expect(logDueRecurring()).rejects.toThrow('disk full');

    expect(getVersion()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    off();
  });
});

describe('recurring detail actions', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 3, 30, 12)); // 30 April 2026, local time
  });
  afterEach(() => jest.useRealTimers());

  const item = (next_date: string, active = 1) => ({ id: 7, ...RENT, next_date, active });
  const dbWith = (found: unknown) =>
    fakeDb({ getFirstAsync: jest.fn().mockResolvedValueOnce({ user_version: 8 }).mockResolvedValueOnce(null).mockResolvedValue(found) });
  const statements = (db: Db) => (db.runAsync as jest.Mock).mock.calls;

  it('logRecurringNow logs today for a future payment and moves to the one after, in one SQL transaction', async () => {
    const db = dbWith(item('2026-05-31'));
    await openDb(db);
    const listener = jest.fn();
    const off = subscribe(listener);

    await logRecurringNow(7);

    expect(db.withTransactionAsync).toHaveBeenCalledTimes(1);
    const [insert, update] = statements(db);
    expect(insert[0]).toContain('INSERT INTO transactions');
    expect(insert.slice(1, 8)).toEqual(['expense', 8500000, 1, 5, 'Rent', '2026-04-30', 7]);
    expect(update).toEqual([expect.stringContaining('UPDATE recurring SET next_date'), '2026-06-30', 7]);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('logRecurringNow logs a payment that is already due on its own date', async () => {
    const db = dbWith(item('2026-04-15'));
    await openDb(db);

    await logRecurringNow(7);

    const [insert, update] = statements(db);
    expect(insert[6]).toBe('2026-04-15');
    expect(update[1]).toBe('2026-05-31');
  });

  it('skipRecurring moves to the next date without logging anything', async () => {
    const db = dbWith(item('2026-05-31'));
    await openDb(db);

    await skipRecurring(7);

    expect(statements(db)).toEqual([[expect.stringContaining('UPDATE recurring SET next_date'), '2026-06-30', 7]]);
  });

  it('pausing keeps the next date, and resuming moves it to today or later', async () => {
    const paused = dbWith(item('2026-05-31'));
    await openDb(paused);
    await setRecurringActive(7, false);
    expect(statements(paused)).toEqual([[expect.stringContaining('UPDATE recurring SET active'), 0, '2026-05-31', 7]]);

    const resumed = dbWith(item('2026-01-31', 0));
    await openDb(resumed);
    await setRecurringActive(7, true);
    expect(statements(resumed)).toEqual([[expect.stringContaining('UPDATE recurring SET active'), 1, '2026-04-30', 7]]);
  });

  it('an item that no longer exists changes nothing and calls no listeners', async () => {
    await openDb(dbWith(null));
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await expect(skipRecurring(7)).rejects.toThrow('no longer exists');

    expect(getVersion()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    off();
  });

  it('getRecurringActivity returns the history and this year’s total', async () => {
    const getFirstAsync = jest
      .fn()
      .mockResolvedValueOnce({ user_version: 8 })
      .mockResolvedValueOnce(null)
      .mockResolvedValue({ count: 4, total: 34000000 });
    const db = fakeDb({ getFirstAsync, getAllAsync: jest.fn().mockResolvedValue([{ id: 1 }]) });
    await openDb(db);

    const activity = await getRecurringActivity(7);

    expect(activity).toEqual({ history: [{ id: 1 }], yearCount: 4, yearTotal: 34000000 });
    expect((db.getFirstAsync as jest.Mock).mock.calls.pop().slice(1)).toEqual([7, '2026-01-01', '2026-12-31']);
  });
});

describe('recurring writes', () => {
  it.each([
    ['addRecurring', () => addRecurring(RENT), 'INSERT INTO recurring'],
    ['updateRecurring', () => updateRecurring(7, RENT), 'UPDATE recurring SET name'],
    ['deleteRecurring', () => deleteRecurring(7), 'DELETE FROM recurring'],
  ])('%s runs in one SQL transaction and bumps version once', async (_name, run, sql) => {
    const db = fakeDb();
    await openDb(db);
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await run();

    expect(db.withTransactionAsync).toHaveBeenCalledTimes(1);
    const statements = (db.runAsync as jest.Mock).mock.calls.map((c) => c[0] as string);
    expect(statements.some((s) => s.includes(sql))).toBe(true);
    expect(getVersion()).toBe(before + 1);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('a failed write changes nothing and calls no listeners', async () => {
    await openDb(fakeDb({ runAsync: jest.fn().mockRejectedValue(new Error('disk full')) }));
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await expect(addRecurring(RENT)).rejects.toThrow('disk full');

    expect(getVersion()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    off();
  });
});

const BACKUP = {
  app: 'hisaab' as const, version: 1, exported_at: 'x', currency: 'PKR',
  accounts: [{ id: 1, name: 'Cash', type: 'cash' as const, opening_minor: 0, color: '#FF9F0A', limit_minor: null, due_day: null, created_at: 'x' }],
  categories: [
    { id: 1, name: 'Groceries', kind: 'expense' as const, icon: 'tag', color: '#000', budget_minor: null, is_default: 0, sort_order: 0 },
    { id: 2, name: 'Other', kind: 'expense' as const, icon: 'tag', color: '#000', budget_minor: null, is_default: 1, sort_order: 0 },
  ],
  recurring: [],
  transactions: [
    { id: 1, type: 'expense' as const, amount_minor: 45000, account_id: 1, to_account_id: null, category_id: 1, note: 'Lunch', date: '2026-09-30', recurring_id: null, is_salary: 0, created_at: 'x' },
  ],
};

describe('replaceAllData', () => {
  it('clears everything and restores the backup in one SQL transaction, then notifies once', async () => {
    const db = fakeDb();
    await openDb(db);
    const listener = jest.fn();
    const off = subscribe(listener);

    await replaceAllData(BACKUP);

    expect(db.withTransactionAsync).toHaveBeenCalledTimes(1);
    const statements = (db.runAsync as jest.Mock).mock.calls.map((c) => c[0] as string);
    expect(statements.slice(0, 5).every((s) => s.startsWith('DELETE FROM'))).toBe(true);
    expect(statements.filter((s) => s.includes('INSERT INTO accounts'))).toHaveLength(1);
    expect(statements.filter((s) => s.includes('INSERT INTO categories'))).toHaveLength(2);
    expect(statements.filter((s) => s.includes('INSERT INTO transactions'))).toHaveLength(1);
    expect(db.runAsync).toHaveBeenCalledWith(expect.any(String), 'currency', 'PKR');
    expect(db.runAsync).toHaveBeenCalledWith(expect.any(String), 'onboarded', '1');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(formatMoney(100)).toBe('Rs 1');
    off();
  });

  it('turns the icon names in an older backup into emoji', async () => {
    const db = fakeDb();
    await openDb(db);

    await replaceAllData({ ...BACKUP, categories: [{ ...BACKUP.categories[0], icon: 'utensils' }, { ...BACKUP.categories[1], icon: '🏷️' }] });

    expect(db.runAsync).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO categories'), 1, 'Groceries', 'expense', '🍽️', '#000', null, 0, 0);
    expect(db.runAsync).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO categories'), 2, 'Other', 'expense', '🏷️', '#000', null, 1, 0);
  });

  it('a failure part-way changes nothing and does not touch the currency', async () => {
    const runAsync = jest.fn().mockResolvedValue({});
    await openDb(fakeDb({ runAsync }));
    await setCurrency('USD');
    runAsync.mockReset().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('disk full'));
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await expect(replaceAllData(BACKUP)).rejects.toThrow('disk full');

    expect(getVersion()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    expect(formatMoney(100)).toBe('$1.00');
    off();
  });
});

describe('deleteAllData', () => {
  it('clears every table and re-seeds the defaults in one SQL transaction, then notifies once', async () => {
    const db = fakeDb();
    await openDb(db);
    const listener = jest.fn();
    const off = subscribe(listener);

    await deleteAllData();

    expect(db.withTransactionAsync).toHaveBeenCalledTimes(1);
    const statements = (db.runAsync as jest.Mock).mock.calls.map((c) => c[0] as string);
    expect(statements.slice(0, 5)).toEqual([
      'DELETE FROM transactions', 'DELETE FROM recurring', 'DELETE FROM categories', 'DELETE FROM accounts', 'DELETE FROM settings',
    ]);
    expect(statements.filter((s) => s.includes('INSERT INTO categories'))).toHaveLength(32);
    expect(statements.filter((s) => s.includes('INSERT INTO accounts'))).toHaveLength(1);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('a failure changes nothing and calls no listeners', async () => {
    await openDb(fakeDb({ runAsync: jest.fn().mockRejectedValue(new Error('disk full')) }));
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await expect(deleteAllData()).rejects.toThrow('disk full');

    expect(getVersion()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    off();
  });
});

describe('exportAll', () => {
  it('returns every table with the currency and a version marker', async () => {
    const rows = [{ id: 1 }];
    const getFirstAsync = jest.fn().mockResolvedValueOnce({ user_version: 8 }).mockResolvedValueOnce(null).mockResolvedValue({ value: 'AED' });
    await openDb(fakeDb({ getFirstAsync, getAllAsync: jest.fn().mockResolvedValue(rows) }));

    const backup = await exportAll();

    expect(backup).toMatchObject({ app: 'hisaab', version: 1, currency: 'AED', accounts: rows, categories: rows, transactions: rows, recurring: rows });
  });
});

describe('buildFilter', () => {
  it('has no WHERE when nothing is filtered', () => {
    expect(buildFilter({ ...NO_FILTER, search: '  ' })).toEqual({ where: '', params: [] });
  });

  it('filters by type and by the first and last day of the month', async () => {
    await openDb(fakeDb());
    const { where, params } = buildFilter({ ...NO_FILTER, type: 'expense', month: '2028-02' });
    expect(where).toBe('WHERE t.type = ? AND (t.date BETWEEN ? AND ?)');
    expect(params).toEqual(['expense', '2028-02-01', '2028-02-29']);
  });

  it('filters by category, and by account including the receiving side of a transfer', () => {
    const { where, params } = buildFilter({ ...NO_FILTER, categoryId: 4, accountId: 2 });
    expect(where).toBe('WHERE t.category_id = ? AND (t.account_id = ? OR t.to_account_id = ?)');
    expect(params).toEqual([4, 2, 2]);
  });

  it('searches note, category and account names, escaping % and _', () => {
    const { where, params } = buildFilter({ ...NO_FILTER, search: ' 50%_off ' });
    expect(where).toContain('t.note LIKE ?');
    expect(where).toContain('c.name LIKE ?');
    expect(where).toContain('a.name LIKE ?');
    expect(where).toContain('b.name LIKE ?');
    expect(params).toEqual(Array(4).fill('%50\\%\\_off%'));
  });
});

describe('migration', () => {
  it('a new database gets the schema, the seed and the icon step', async () => {
    const db = fakeDb({ getFirstAsync: jest.fn().mockResolvedValue({ user_version: 0 }) });
    await openDb(db);

    expect(db.withTransactionAsync).toHaveBeenCalledTimes(8);
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 1');
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 2');
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 3');
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 4');
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 5');
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 6');
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 7');
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 8');
    // 32 categories + 1 Cash account, then 32 icon updates, then 32 emoji updates
    expect((db.runAsync as jest.Mock).mock.calls.length).toBe(97);
    expect(db.runAsync).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO categories'), 'Groceries', 'expense', '🛒', '#34A853', 0);
  });

  it('a version 1 database gets the icon update and the account type, and keeps its data', async () => {
    const db = fakeDb({ getFirstAsync: jest.fn().mockResolvedValue({ user_version: 1 }) });
    await openDb(db);

    expect(db.withTransactionAsync).toHaveBeenCalledTimes(7);
    expect(db.execAsync).not.toHaveBeenCalledWith(expect.stringContaining('CREATE TABLE'));
    expect(db.execAsync).toHaveBeenCalledWith(expect.stringContaining('ALTER TABLE accounts ADD COLUMN type'));
    expect(db.execAsync).toHaveBeenCalledWith(expect.stringContaining('ALTER TABLE accounts ADD COLUMN limit_minor'));
    expect(db.execAsync).toHaveBeenCalledWith(expect.stringContaining('ALTER TABLE accounts ADD COLUMN due_day'));
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 3');
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 4');
    expect(db.runAsync).toHaveBeenCalledWith(expect.stringContaining('UPDATE categories SET icon'), 'shopping-cart', 'Groceries', 'expense');
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 2');
    expect(db.execAsync).toHaveBeenCalledWith(expect.stringContaining('ALTER TABLE transactions ADD COLUMN is_salary'));
    expect(db.execAsync).toHaveBeenCalledWith(expect.stringContaining('ALTER TABLE recurring ADD COLUMN is_salary'));
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 7');
    expect(db.execAsync).toHaveBeenCalledWith("UPDATE accounts SET opening_minor = 0 WHERE type = 'credit'");
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 8');
  });

  it('a version 4 database gets a category order that matches the old one', async () => {
    const db = fakeDb({ getFirstAsync: jest.fn().mockResolvedValue({ user_version: 4 }) });
    await openDb(db);

    expect(db.withTransactionAsync).toHaveBeenCalledTimes(4);
    expect(db.execAsync).toHaveBeenCalledWith(expect.stringContaining('ALTER TABLE categories ADD COLUMN sort_order'));
    expect(db.execAsync).toHaveBeenCalledWith('UPDATE categories SET sort_order = id');
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 5');
  });

  it('a version 5 database gets its icon names turned into emoji, and custom categories keep theirs', async () => {
    const db = fakeDb({ getFirstAsync: jest.fn().mockResolvedValue({ user_version: 5 }) });
    await openDb(db);

    expect(db.withTransactionAsync).toHaveBeenCalledTimes(3);
    expect(db.runAsync).toHaveBeenCalledWith('UPDATE categories SET icon = ? WHERE icon = ?', '🍽️', 'utensils');
    expect(db.runAsync).toHaveBeenCalledTimes(32);
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 6');
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 7');
    expect(db.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 8');
  });

  it('does nothing when already migrated', async () => {
    const db = fakeDb({ getFirstAsync: jest.fn().mockResolvedValue({ user_version: 8 }) });
    await openDb(db);
    expect(db.withTransactionAsync).not.toHaveBeenCalled();
  });
});

describe('credit card limit', () => {
  // A card with a 10,000.00 limit and 9,000.00 owed.
  const card = { name: 'Visa', type: 'credit', limit_minor: 1000000, balance_minor: -900000 };
  const spend = (amount_minor: number, account_id = 1) => ({
    type: 'expense' as const, amount_minor, account_id, to_account_id: null, category_id: 1, note: '', date: '2026-10-01', is_salary: 0,
  });

  // Opens a database, then queues what the limit check will read: the old transaction (when editing) and the card.
  async function open(rows: unknown[]) {
    const getFirstAsync = jest.fn().mockResolvedValue({ user_version: 8 });
    const db = fakeDb({ getFirstAsync });
    await openDb(db);
    rows.forEach((row) => getFirstAsync.mockResolvedValueOnce(row));
    return db;
  }

  it('refuses an expense that goes past the limit, writes nothing and notifies nobody', async () => {
    const db = await open([card]);
    (db.runAsync as jest.Mock).mockClear();
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await expect(addTransaction(spend(150000))).rejects.toThrow('1,000.00 left on Visa');

    expect(db.runAsync).not.toHaveBeenCalled();
    expect(getVersion()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    off();
  });

  it('allows an expense that stays within the limit', async () => {
    const db = await open([card]);
    await addTransaction(spend(100000));
    expect(db.runAsync).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO transactions'), 'expense', 100000, 1, null, 1, '', '2026-10-01', 0, expect.any(String));
  });

  it('says the card is at its limit when nothing is left', async () => {
    await open([{ ...card, balance_minor: -1000000 }]);
    await expect(addTransaction(spend(100))).rejects.toThrow('Visa is at its limit');
  });

  it('allows a payment into the card and a refund', async () => {
    const bank = { name: 'Bank', type: 'debit', limit_minor: null, balance_minor: 500000 };
    const db = await open([bank, { ...card, balance_minor: -1000000 }]);
    await addTransaction({ type: 'transfer', amount_minor: 50000, account_id: 2, to_account_id: 1, category_id: null, note: '', date: '2026-10-01', is_salary: 0 });
    expect(db.runAsync).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO transactions'), 'transfer', 50000, 2, 1, null, '', '2026-10-01', 0, expect.any(String));
  });

  it('refuses a transfer out of a full card', async () => {
    await open([{ ...card, balance_minor: -1000000 }]);
    await expect(
      addTransaction({ type: 'transfer', amount_minor: 100, account_id: 1, to_account_id: 2, category_id: null, note: '', date: '2026-10-01', is_salary: 0 }),
    ).rejects.toThrow('Visa is at its limit');
  });

  it('lets a card that is already over its limit edit a transaction without raising what is owed', async () => {
    const old = { type: 'expense', amount_minor: 200000, account_id: 1, to_account_id: null };
    const db = await open([old, { ...card, balance_minor: -1100000 }]);
    await updateTransaction(5, spend(200000));
    expect(db.runAsync).toHaveBeenCalledWith(expect.stringContaining('UPDATE transactions'), 'expense', 200000, 1, null, 1, '', '2026-10-01', 0, 5);
  });

  it('refuses a payment bigger than what the card owes, and writes nothing', async () => {
    const bank = { name: 'Bank', type: 'debit', limit_minor: null, balance_minor: 500000 };
    const db = await open([bank, { ...card, balance_minor: -900000 }]);
    (db.runAsync as jest.Mock).mockClear();

    await expect(
      addTransaction({ type: 'transfer', amount_minor: 900001, account_id: 2, to_account_id: 1, category_id: null, note: '', date: '2026-10-01', is_salary: 0 }),
    ).rejects.toThrow('That is more than the $9,000.00 used on Visa.');
    expect(db.runAsync).not.toHaveBeenCalled();
  });

  it('allows a payment of exactly what the card owes', async () => {
    const bank = { name: 'Bank', type: 'debit', limit_minor: null, balance_minor: 500000 };
    const db = await open([bank, { ...card, balance_minor: -900000 }]);
    await addTransaction({ type: 'transfer', amount_minor: 900000, account_id: 2, to_account_id: 1, category_id: null, note: '', date: '2026-10-01', is_salary: 0 });
    expect(db.runAsync).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO transactions'), 'transfer', 900000, 2, 1, null, '', '2026-10-01', 0, expect.any(String));
  });

  it('refuses any payment into a card that owes nothing', async () => {
    const bank = { name: 'Bank', type: 'debit', limit_minor: null, balance_minor: 500000 };
    await open([bank, { ...card, balance_minor: 0 }]);
    await expect(
      addTransaction({ type: 'transfer', amount_minor: 100, account_id: 2, to_account_id: 1, category_id: null, note: '', date: '2026-10-01', is_salary: 0 }),
    ).rejects.toThrow('Visa has nothing used to pay off.');
  });

  it('refuses an edit that raises what is owed past the limit', async () => {
    const old = { type: 'expense', amount_minor: 200000, account_id: 1, to_account_id: null };
    await open([old, { ...card, balance_minor: -900000 }]);
    await expect(updateTransaction(5, spend(400000))).rejects.toThrow('left on Visa');
  });
});

describe('getNetWorthTrend', () => {
  it('returns the balance before this month, each day of this month and the balance on this date last month', async () => {
    const moved = [{ day: 3, total_minor: -2500 }];
    const opened = [{ day: 10, total_minor: 50000 }];
    const getAllAsync = jest.fn().mockResolvedValue([]);
    const handle = fakeDb({ getAllAsync });
    await openDb(handle);
    // Money moved comes from transactions, opening balances from accounts; the trend asks for both periods.
    getAllAsync.mockReset().mockImplementation(async (sql: string) => (sql.includes('FROM accounts') ? opened : moved));
    (handle.getFirstAsync as jest.Mock).mockReset().mockResolvedValue({ total: 90000 });

    const trend = await getNetWorthTrend();

    expect(trend).toMatchObject({ startMinor: 90000, daily: [...moved, ...opened], prevStartMinor: 90000, prevDaily: [...moved, ...opened], prevPointMinor: 90000 });
  });
});

describe('salary flag', () => {
  it('saves a salary income with the flag set', async () => {
    const db = fakeDb();
    await openDb(db);

    await addTransaction({ type: 'income', amount_minor: 500000, account_id: 1, to_account_id: null, category_id: 3, note: '', date: '2026-10-25', is_salary: 1 });

    expect(db.runAsync).toHaveBeenCalledWith(expect.stringContaining('is_salary'), 'income', 500000, 1, null, 3, '', '2026-10-25', 1, expect.any(String));
  });
});

describe('payday settings', () => {
  it('defaults to the 1st of the month when nothing is saved', async () => {
    await openDb(fakeDb({ getFirstAsync: jest.fn().mockResolvedValue(null) }));
    expect(await getPayday()).toEqual({ mode: 'start', startDay: 1 });
  });

  it('reads a salary choice back, and a salary with nothing picked yet', async () => {
    const saved: Record<string, string> = { payday_mode: 'salary', payday_salary_id: '7' };
    await openDb(fakeDb({ getFirstAsync: jest.fn().mockImplementation(async (_sql: string, key: string) => (key in saved ? { value: saved[key] } : null)) }));
    expect(await getPayday()).toEqual({ mode: 'salary', salaryId: 7 });
    delete saved.payday_salary_id;
    expect(await getPayday()).toEqual({ mode: 'salary', salaryId: null });
  });

  it('saves the start day in one SQL transaction, bumps version and calls listeners', async () => {
    const db = fakeDb();
    await openDb(db);
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await setPayday({ mode: 'start', startDay: 25 });

    expect(db.runAsync).toHaveBeenCalledWith(expect.any(String), 'payday_start_day', '25');
    expect(getVersion()).toBe(before + 1);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('a failed save changes nothing and calls no listeners', async () => {
    await openDb(fakeDb({ runAsync: jest.fn().mockRejectedValue(new Error('disk full')) }));
    const listener = jest.fn();
    const off = subscribe(listener);
    const before = getVersion();

    await expect(setPayday({ mode: 'salary', salaryId: 3 })).rejects.toThrow('disk full');

    expect(getVersion()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    off();
  });
});

describe('buildFilter by year', () => {
  it('covers the twelve periods of the year', async () => {
    await openDb(fakeDb());
    const { where, params } = buildFilter({ ...NO_FILTER, year: '2026' });
    expect(where).toContain('t.date BETWEEN');
    expect(params[0]).toBe('2026-01-01');
    expect(params[params.length - 1]).toBe('2026-12-31');
  });
});

describe('getYearInsights', () => {
  it('has twelve months and the year before, for the changes', async () => {
    await openDb(fakeDb({ getFirstAsync: jest.fn().mockResolvedValue({ in_minor: 100, out_minor: 40, user_version: 8 }) }));
    const data = await getYearInsights('2026');
    expect(data.monthly).toHaveLength(12);
    expect(data.monthly[0].month).toBe('2026-01');
    expect(data.previous).toMatchObject({ in_minor: 100, out_minor: 40 });
  });
});

describe('getInsights', () => {
  it('includes the period before, for the changes shown on Insights', async () => {
    await openDb(fakeDb({ getFirstAsync: jest.fn().mockResolvedValue({ in_minor: 100, out_minor: 40, user_version: 8 }) }));
    const data = await getInsights('2026-10');
    expect(data.previous).toMatchObject({ in_minor: 100, out_minor: 40 });
    expect(data.summary).toMatchObject({ in_minor: 100, out_minor: 40 });
  });
});

describe('getEntryDefaults', () => {
  function withRows(rows: { last?: unknown; types?: unknown[]; categories?: unknown[] }) {
    return fakeDb({
      getFirstAsync: jest.fn(async (sql: string) => (sql.includes('user_version') ? { user_version: 8 } : rows.last ?? null)) as Db['getFirstAsync'],
      getAllAsync: jest.fn(async (sql: string) => {
        if (sql.includes('GROUP BY type')) return rows.types ?? [];
        if (sql.includes('GROUP BY category_id')) return rows.categories ?? [];
        return [];
      }) as Db['getAllAsync'],
    });
  }

  it('starts on the newest transaction\'s account, the more used type, and the category counts', async () => {
    await openDb(withRows({
      last: { account_id: 3 },
      types: [{ type: 'expense', n: 5 }, { type: 'income', n: 2 }],
      categories: [{ category_id: 7, n: 4 }],
    }));
    expect(await getEntryDefaults()).toEqual({ lastAccountId: 3, type: 'expense', categoryCounts: { 7: 4 } });
  });

  it('picks income when it is logged more often than expense', async () => {
    await openDb(withRows({ types: [{ type: 'expense', n: 2 }, { type: 'income', n: 3 }] }));
    expect((await getEntryDefaults()).type).toBe('income');
  });

  it('falls back to expense with no account and no categories when nothing is logged yet', async () => {
    await openDb(withRows({}));
    expect(await getEntryDefaults()).toEqual({ lastAccountId: null, type: 'expense', categoryCounts: {} });
  });
});

describe('saveNotifyState', () => {
  it('writes only the alert state that changed', async () => {
    const runAsync = jest.fn().mockResolvedValue({});
    await openDb(fakeDb({ runAsync }));
    await saveNotifyState(
      { sent: { 'budget-7': '2026-11:50' }, unusualSeen: 4 },
      { sent: { 'budget-7': '2026-11:80' }, unusualSeen: 4 },
    );
    expect(runAsync).toHaveBeenCalledTimes(1);
    expect(runAsync.mock.calls[0]).toEqual(expect.arrayContaining(['notify_budget-7', '2026-11:80']));
  });

  it('writes nothing when nothing changed', async () => {
    const runAsync = jest.fn().mockResolvedValue({});
    await openDb(fakeDb({ runAsync }));
    await saveNotifyState({ sent: { 'budget-7': '2026-11:80' }, unusualSeen: 4 }, { sent: { 'budget-7': '2026-11:80' }, unusualSeen: 4 });
    expect(runAsync).not.toHaveBeenCalled();
  });
});
