import { Wallet } from 'lucide-react-native';
import { StyleSheet } from 'react-native';
import { CategoryIcon } from './CategoryIcon';
import { PickerSheet } from './PickerSheet';
import type { PickerOption } from './PickerSheet';
import { PressableScale } from './PressableScale';
import { sheet } from '../theme';
import { Text } from './Text';
import type { Account } from '../types';
import { ACCOUNT_TYPES } from '../types';

export const BUTTON_HEIGHT = 44; // the date and note buttons use the same height

// The account's emoji on a tint of its colour. Used wherever an account is shown.
export function AccountDot({ account, size }: { account: Pick<Account, 'icon' | 'color'>; size: number }) {
  return <CategoryIcon name={account.icon} color={account.color} size={size} />;
}

// "Choose one account" sheet, one row per account with its type. Tapping the chosen account again clears it (onPick(null)).
export function AccountPicker({ title, accounts, current, onPick, onClose }: {
  title: string;
  accounts: Account[];
  current: number | null;
  onPick: (id: number | null) => void;
  onClose: () => void;
}) {
  const options: PickerOption<number | null>[] = accounts.map((a) => ({
    value: a.id,
    label: a.name,
    sub: ACCOUNT_TYPES.find((t) => t.value === a.type)?.label,
    lead: <AccountDot account={a} size={40} />,
  }));
  return (
    <PickerSheet
      title={title}
      options={options}
      current={current}
      onPick={(id) => onPick(id === current ? null : id)}
      onClose={onClose}
      color={sheet.card2}
    />
  );
}

// Like the note pill: with no account it shows "Add account" in grey; with one it shows the account. Tapping opens the picker.
export function AccountButton({ account, label, onPress }: { account: Account | null; label: string; onPress: () => void }) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={account ? `${label}: ${account.name}. Tap to change` : `${label}: add an account`}
      onPress={onPress}
      style={styles.button}
    >
      {account ? (
        <>
          <AccountDot account={account} size={32} />
          <Text style={styles.name} numberOfLines={1}>{account.name}</Text>
        </>
      ) : (
        <>
          <Wallet color={sheet.ink2} size={18} />
          <Text style={[styles.name, { color: sheet.ink2 }]} numberOfLines={1}>Add account</Text>
        </>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 10, height: BUTTON_HEIGHT, paddingLeft: 6, paddingRight: 16, borderRadius: BUTTON_HEIGHT / 2, backgroundColor: sheet.card },
  name: { flexShrink: 1, color: sheet.ink, fontSize: 15, fontWeight: '600' },
});
