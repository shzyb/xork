import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { FONT_FILES } from '../src/components/Text';
import { getSetting, isOnboarded, logDueRecurring, openDb, subscribe } from '../src/db';
import { setupNotifications, syncNotifications } from '../src/notify';
import { applyTheme, sheet } from '../src/theme';
import { useData } from '../src/useData';

SplashScreen.preventAutoHideAsync();

// Floating trays: a transparent modal with no router animation. The Sheet component fades the dim and slides the tray.
const TRAYS = ['currency', 'transaction/[id]'];
const TRAY_OPTIONS = { presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } } as const;

export default function RootLayout() {
  const [dbReady, setDbReady] = useState(false);
  const [fontsLoaded, fontError] = useFonts(FONT_FILES);

  // The splash only waits for the database to open. Screens show grey placeholders until their data arrives.
  useEffect(() => {
    openDb()
      .then(async () => applyTheme(await getSetting('theme')))
      .then(() => setDbReady(true));
  }, []);

  // Due recurring items are logged once the app is open, and again whenever it comes back to the foreground.
  // Open screens update by themselves when that adds transactions.
  useEffect(() => {
    if (dbReady) logDueRecurring();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && dbReady) logDueRecurring();
    });
    return () => subscription.remove();
  }, [dbReady]);

  // Notifications are re-planned after every write (their text and timing depend on the data) and whenever the app comes back.
  useEffect(() => {
    if (!dbReady) return;
    setupNotifications();
    syncNotifications();
    const unsubscribe = subscribe(() => syncNotifications());
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncNotifications();
    });
    return () => {
      unsubscribe();
      subscription.remove();
    };
  }, [dbReady]);

  // The splash stays up until the data and the font are ready. If the font fails to load we carry on with the system font.
  return dbReady && (fontsLoaded || fontError) ? <Routes /> : null;
}

function Routes() {
  const onboarded = useData(isOnboarded);
  const theme = useData(() => getSetting('theme'));

  // The choice in Settings (or "Delete all data", which clears it) takes effect on every open screen.
  useEffect(() => {
    if (theme !== undefined) applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (onboarded !== undefined) SplashScreen.hideAsync();
  }, [onboarded]);

  if (onboarded === undefined) return null;

  return (
    <>
    <StatusBar style="auto" />
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!onboarded}>
        <Stack.Screen name="welcome" />
      </Stack.Protected>
      <Stack.Protected guard={onboarded}>
        <Stack.Screen name="(tabs)" />
        {TRAYS.map((name) => (
          <Stack.Screen key={name} name={name} options={TRAY_OPTIONS} />
        ))}
        <Stack.Screen name="account/detail/[id]" />
        <Stack.Screen name="categories" />
        <Stack.Screen name="category-activity" />
        <Stack.Screen name="appearance" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="payday" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="search" />
        <Stack.Screen name="recurring/detail/[id]" />
        {['add', 'account/[id]', 'category/[id]', 'recurring/[id]'].map((name) => (
          <Stack.Screen key={name} name={name} options={{ presentation: 'modal', contentStyle: { backgroundColor: sheet.bg } }} />
        ))}
      </Stack.Protected>
    </Stack>
    </>
  );
}
