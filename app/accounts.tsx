import { useRouter } from 'expo-router';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountDot } from '../src/components/AccountButton';
import { FadeScrollView } from '../src/components/FadeScrollView';
import { ListHeading } from '../src/components/ListHeading';
import { PressableScale } from '../src/components/PressableScale';
import { RowBones } from '../src/components/Skeleton';
import { Text } from '../src/components/Text';
import { getAccounts } from '../src/db';
import { fontSize, spacing, useColors } from '../src/theme';
import { ACCOUNT_TYPES } from '../src/types';
import { useData } from '../src/useData';

// Your accounts (tags for transactions). Tap one to edit it; the last row adds a new one.
export default function Accounts() {
  const colors = useColors();
  const router = useRouter();
  const accounts = useData(getAccounts);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]}>
      <PressableScale accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}>
        <ChevronLeft color={colors.ink} size={26} />
      </PressableScale>
      <Text style={[styles.title, { color: colors.ink }]}>Accounts</Text>
      <FadeScrollView style={styles.flex} contentContainerStyle={styles.content}>
        <ListHeading>Your accounts</ListHeading>
        {!accounts ? <RowBones count={4} /> : (
          <>
            {accounts.map((a) => (
              <PressableScale
                key={a.id}
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/account/[id]', params: { id: String(a.id) } })}
                style={styles.row}
              >
                <AccountDot account={a} size={44} />
                <View style={styles.nameBox}>
                  <Text style={[styles.name, { color: colors.ink }]} numberOfLines={1}>{a.name}</Text>
                  <Text style={{ color: colors.ink3, fontSize: 13, marginTop: 1 }}>
                    {ACCOUNT_TYPES.find((t) => t.value === a.type)?.label}
                  </Text>
                </View>
                <ChevronRight color={colors.ink3} size={20} />
              </PressableScale>
            ))}
            <PressableScale
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/account/[id]', params: { id: 'new' } })}
              style={styles.row}
            >
              <View style={[styles.plus, { backgroundColor: colors.fill }]}>
                <Plus color={colors.ink} size={20} />
              </View>
              <Text style={[styles.name, { color: colors.ink }]}>Add an account</Text>
            </PressableScale>
          </>
        )}
      </FadeScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: spacing.xl },
  flex: { flex: 1 },
  back: { width: 44, height: 44, marginLeft: -10, marginTop: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  content: { paddingBottom: spacing.lg },
  title: { fontSize: fontSize.screen, fontWeight: '800', marginTop: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 6 },
  plus: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  nameBox: { flex: 1 },
  name: { fontSize: 16.5, fontWeight: '600' },
});
