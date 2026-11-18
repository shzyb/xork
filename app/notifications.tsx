import { useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PressableScale } from '../src/components/PressableScale';
import { Toggle } from '../src/components/Toggle';
import { Text } from '../src/components/Text';
import { getNotifyFlags, setNotifyFlag } from '../src/db';
import { askNotificationPermission } from '../src/notify';
import { fontSize, spacing, useColors } from '../src/theme';
import { NOTIFY_OPTIONS } from '../src/types';
import type { NotifyKind } from '../src/types';
import { useData } from '../src/useData';

// One switch per kind of notification. Times are fixed, so there is nothing to set beyond on or off.
export default function Notifications() {
  const colors = useColors();
  const router = useRouter();
  const flags = useData(getNotifyFlags);
  const [error, setError] = useState('');

  async function toggle(kind: NotifyKind, on: boolean) {
    setError('');
    if (on && !(await askNotificationPermission())) {
      setError("Notifications are off for Dimedog. Turn them on in your phone's settings.");
      return;
    }
    try {
      await setNotifyFlag(kind, on);
    } catch {
      setError('Could not save. Try again.');
    }
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]}>
      <PressableScale accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}>
        <ChevronLeft color={colors.ink} size={26} />
      </PressableScale>
      <Text style={[styles.title, { color: colors.ink }]}>Notifications</Text>
      <Text style={[styles.intro, { color: colors.ink2 }]}>Alerts come from what you have tracked. They are sent on this phone and never leave it.</Text>
      {flags !== undefined && NOTIFY_OPTIONS.map((o) => (
        <View key={o.kind} style={styles.row}>
          <View style={styles.main}>
            <Text style={[styles.rowTitle, { color: colors.ink }]}>{o.label}</Text>
            <Text style={{ color: colors.ink2, fontSize: 13.5 }}>{o.hint}</Text>
          </View>
          <Toggle value={flags[o.kind]} onValueChange={(on) => toggle(o.kind, on)} accessibilityLabel={o.label} />
        </View>
      ))}
      {error !== '' && <Text style={[styles.error, { color: colors.neg }]}>{error}</Text>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: spacing.xl },
  back: { width: 44, height: 44, marginLeft: -10, marginTop: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: fontSize.screen, fontWeight: '800' },
  intro: { fontSize: 15, marginTop: 4, marginBottom: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 6 },
  main: { flex: 1 },
  rowTitle: { fontSize: 16.5, fontWeight: '600' },
  error: { fontSize: 14.5, fontWeight: '600', marginTop: 14 },
});
