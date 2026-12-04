import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { isReduceMotion, PressableScale } from '../src/components/PressableScale';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountButton, AccountPicker } from '../src/components/AccountButton';
import { Button } from '../src/components/Button';
import { CategoryGrid } from '../src/components/CategoryGrid';
import { DateButton } from '../src/components/DateButton';
import { Keypad } from '../src/components/Keypad';
import { NoteRow } from '../src/components/NoteRow';
import { SalaryRow } from '../src/components/SalaryRow';
import { TypeSwitch } from '../src/components/TypeSwitch';
import { addTransaction, getAccounts, getCardUse, getCategories, getEntryDefaults, getTransaction, updateTransaction } from '../src/db';
import type { EntryDefaults } from '../src/db';
import { today } from '../src/dates';
import { creditStatus } from '../src/insights';
import { currentDecimals, currentSymbol, formatMoney, formatTyped, minorToTyped, parseAmount } from '../src/money';
import { sheet, spacing } from '../src/theme';
import type { Account, Category, TransactionRow, TransactionType } from '../src/types';
import { useData } from '../src/useData';
import { Text } from '../src/components/Text';

const EDIT_TITLES = { expense: 'Edit expense', income: 'Edit income' };
const SAVE_LABELS = { expense: 'Add expense', income: 'Add income' };
const NOTE_PLACEHOLDERS = { expense: 'Place or note', income: 'From who?' };

// With ?id=5 the form edits that transaction; without it, it adds a new one, starting from the usual type, account and category.
export default function Add() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const accounts = useData(getAccounts);
  const categories = useData(getCategories);
  const defaults = useData(getEntryDefaults);
  const editing = useData(() => (id ? getTransaction(Number(id)) : Promise.resolve(null)), [id]);

  if (!accounts || !categories || !defaults || editing === undefined) return null;
  return <AddForm accounts={accounts} categories={categories} defaults={defaults} editing={editing} />;
}

function AddForm({ accounts, categories, defaults, editing }: {
  accounts: Account[];
  categories: Category[];
  defaults: EntryDefaults;
  editing: TransactionRow | null;
}) {
  const router = useRouter();

  // Most used first, so the usual category is at the start of the row. Ties keep the stored order.
  function usedFirst(kind: TransactionType) {
    return categories
      .filter((c) => c.kind === kind)
      .sort((a, b) => (defaults.categoryCounts[b.id] ?? 0) - (defaults.categoryCounts[a.id] ?? 0));
  }

  // The most used category of a kind, or none if it has never been used.
  function mostUsedCategory(kind: TransactionType): number | null {
    const top = usedFirst(kind)[0];
    return top && defaults.categoryCounts[top.id] ? top.id : null;
  }

  const startType = editing?.type ?? defaults.type;
  const [type, setType] = useState<TransactionType>(startType);
  const [amount, setAmount] = useState(editing ? minorToTyped(editing.amount_minor) : '');
  // A new entry starts on the account used last, or the first account. null means "No account".
  const [accountId, setAccountId] = useState<number | null>(
    editing ? editing.account_id : (defaults.lastAccountId ?? accounts[0]?.id ?? null),
  );
  const [categoryId, setCategoryId] = useState<number | null>(editing ? editing.category_id : mostUsedCategory(startType));
  const [note, setNote] = useState(editing?.note ?? '');
  const [date, setDate] = useState(editing?.date ?? today());
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [salary, setSalary] = useState(editing?.is_salary === 1);
  const keypadOpacity = useRef(new Animated.Value(1)).current;

  // The keyboard slides over the keypad while the note is open, so the keypad just fades; nothing moves.
  useEffect(() => {
    const to = noteOpen ? 0 : 1;
    if (isReduceMotion()) keypadOpacity.setValue(to);
    else Animated.timing(keypadOpacity, { toValue: to, duration: noteOpen ? 150 : 200, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true }).start();
  }, [noteOpen, keypadOpacity]);

  const salaryCategoryId = categories.find((c) => c.kind === 'income' && c.name === 'Salary')?.id ?? null;
  const salaryPicked = type === 'income' && categoryId !== null && categoryId === salaryCategoryId;

  const account = accounts.find((a) => a.id === accountId) ?? null;
  const minor = parseAmount(amount);
  const decimals = currentDecimals();

  // The amount, account, note and date carry over. Expense and income have separate categories, so the usual one for the new type is picked.
  function switchType(next: TransactionType) {
    setType(next);
    setCategoryId(mostUsedCategory(next));
    setSalary(false);
    setError('');
  }

  function pressKey(key: string) {
    setError('');
    if (key === 'back') return setAmount(amount.slice(0, -1));
    if (key === '.') {
      if (decimals === 0 || amount.includes('.')) return;
      return setAmount((amount || '0') + '.');
    }
    if (amount.includes('.')) {
      if (amount.split('.')[1].length >= decimals) return;
    } else if (amount.length >= 9) {
      return;
    }
    setAmount(amount === '0' ? key : amount + key);
  }

  const draft = () => ({
    type,
    amount_minor: minor,
    account_id: accountId,
    category_id: categoryId,
    note: note.trim(),
    date,
    is_salary: salaryPicked && salary ? 1 : 0,
  });

  async function save() {
    if (minor <= 0) return setError('Enter an amount above zero.');
    if (categoryId === null) return setError('Pick a category.');
    try {
      if (editing) await updateTransaction(editing.id, draft());
      else await addTransaction(draft());
      router.back();
    } catch {
      setError('Could not save. Try again.');
    }
  }

  // A credit card shows what is left of its limit as the amount is typed. It is a guide only: nothing is refused.
  const cardUse = useData(() => (account?.type === 'credit_card' ? getCardUse(account.id) : Promise.resolve(null)), [accountId]);
  const card = account?.type === 'credit_card' && account.limit_minor ? account : null;
  const oldOut = editing && editing.account_id === card?.id ? (editing.type === 'expense' ? editing.amount_minor : -editing.amount_minor) : 0;
  const used = cardUse ? cardUse.used_minor - oldOut + (type === 'expense' ? minor : -minor) : 0;
  const cardStatus = card?.limit_minor ? creditStatus(used, card.limit_minor) : null;
  let underText = '';
  let underColor: string | undefined;
  if (card?.limit_minor && cardStatus) {
    if (used > card.limit_minor) {
      underText = `${formatMoney(used - card.limit_minor)} over the limit on ${card.name}`;
      underColor = sheet.neg;
    } else if (cardStatus.state === 'full') {
      underText = `${card.name} is at its limit`;
      underColor = sheet.neg;
    } else if (cardStatus.state === 'ok') {
      underText = `${card.name}: ${formatMoney(cardStatus.left)} left of ${formatMoney(card.limit_minor)}`;
    } else {
      underText = `${card.name} is at ${cardStatus.percent}% of its limit`;
      underColor = cardStatus.state === 'warn' ? sheet.warn : sheet.neg;
    }
  }

  const kindCategories = usedFirst(type);

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <RoundButton label="Close" onPress={() => router.back()}><X color={sheet.ink} size={18} /></RoundButton>
        {editing ? <Text style={styles.headerTitle}>{EDIT_TITLES[type]}</Text> : <TypeSwitch value={type} onChange={switchType} />}
        <DateButton value={date} onChange={setDate} />
      </View>

      <Pressable accessible={false} onPress={Keyboard.dismiss} disabled={!noteOpen} style={styles.amountBox}>
        <Text
          style={[styles.amount, !amount && { color: sheet.ink3 }]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          <Text style={styles.symbol}>{currentSymbol()} </Text>
          {amount ? formatTyped(amount) : '0'}
        </Text>
        {underText !== '' && <Text style={[styles.under, underColor !== undefined && { color: underColor, fontWeight: '600' }]}>{underText}</Text>}
        {error !== '' && <Text style={styles.error}>{error}</Text>}
      </Pressable>

      <View style={styles.footer}>
        <NoteRow
          left={<AccountButton account={account} label="Account" onPress={() => setPicking(true)} />}
          value={note}
          onChange={setNote}
          placeholder={NOTE_PLACEHOLDERS[type]}
          open={noteOpen}
          onOpen={() => setNoteOpen(true)}
          onClose={() => setNoteOpen(false)}
        />
        <CategoryGrid categories={kindCategories} selectedId={categoryId} onSelect={(id) => { setCategoryId(id); setSalary(id === salaryCategoryId); setError(''); }} />
        {salaryPicked && <SalaryRow value={salary} onValueChange={setSalary} />}
        <Animated.View pointerEvents={noteOpen ? 'none' : 'auto'} style={{ opacity: keypadOpacity }}>
          <Keypad onKey={pressKey} decimals={decimals} />
        </Animated.View>
        <Button
          title={editing ? 'Save changes' : SAVE_LABELS[type]}
          onPress={save}
          background={minor > 0 ? sheet.btnBg : sheet.card2}
          color={minor > 0 ? sheet.btnFg : sheet.ink3}
        />
      </View>

      {picking && (
        <AccountPicker
          title="Account"
          accounts={accounts}
          current={accountId}
          onPick={(id) => { setAccountId(id); setError(''); setPicking(false); }}
          onClose={() => setPicking(false)}
        />
      )}
    </SafeAreaView>
  );
}

function RoundButton({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.round}>
      {children}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: sheet.bg, paddingHorizontal: spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.md },
  headerTitle: { color: sheet.ink, fontSize: 17, fontWeight: '600' },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: sheet.card, alignItems: 'center', justifyContent: 'center' },
  amountBox: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 14 },
  amount: { color: sheet.ink, fontSize: 68, fontWeight: '800', letterSpacing: -2, maxWidth: '100%' },
  symbol: { color: sheet.ink2, fontSize: 32, fontWeight: '700', letterSpacing: 0 },
  under: { color: sheet.ink2, fontSize: 15, marginTop: 10, textAlign: 'center' },
  error: { color: sheet.neg, fontSize: 14.5, fontWeight: '600', marginTop: 10, textAlign: 'center' },
  footer: { paddingTop: 6, paddingBottom: spacing.lg },
});
