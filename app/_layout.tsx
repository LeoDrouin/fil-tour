import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Stack, router, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { enableScreens } from 'react-native-screens';
import NetInfo from '@react-native-community/netinfo';
import * as Notifications from 'expo-notifications';
import { useFonts } from 'expo-font';
import { DarkTheme, ThemeProvider } from '@react-navigation/native';
import { Geist_400Regular } from '@expo-google-fonts/geist/400Regular';
import { Geist_500Medium } from '@expo-google-fonts/geist/500Medium';
import { Geist_600SemiBold } from '@expo-google-fonts/geist/600SemiBold';
import { Geist_700Bold } from '@expo-google-fonts/geist/700Bold';
import { InstrumentSerif_400Regular } from '@expo-google-fonts/instrument-serif/400Regular';
import { InstrumentSerif_400Regular_Italic } from '@expo-google-fonts/instrument-serif/400Regular_Italic';
import { colors } from '@/design/colors';
import { useHydrated } from '@/state/hydration';
import { useAccountSync } from '@/hooks/useAccountSync';
import { useActivity } from '@/hooks/useActivity';
import { useLegacyPhotos } from '@/hooks/useLegacyPhotos';
import { useSync } from '@/hooks/useSync';
import { useKeyboardSync } from '@/hooks/useKeyboardSync';
import { useNotificationSync } from '@/hooks/useNotificationSync';
import { useShareImport } from '@/hooks/useShareImport';
import { configureNotifications, notificationsSupported, onWebNotificationOpen } from '@/services/notifications';
import { ToastHost } from '@/ui/ToastHost';
import { SHEET_ROUTES } from '@/ui/sheets';
import { ConfirmHost } from '@/ui/Confirm';
import { startWebKeyboard } from '@/ui/webKeyboard';
import { startWebOnlineEvents } from '@/services/online';
import { CelebrationHost } from '@/features/goals/Celebration';
import { OfflineBanner } from '@/features/shell/OfflineBanner';
import { Sidebar } from '@/features/shell/Sidebar';
import { SingleTab } from '@/features/shell/SingleTab';
import { StorageStuck, useStorageStuck } from '@/features/shell/StorageStuck';
import { useSidebarMode } from '@/design/responsive';
import { hrefFromPath } from '@/utils/links';
import { useProfileStore } from '@/state/profileStore';
import { useAccountStore } from '@/state/accountStore';
import { defaultLanguage, setLanguage } from '@/i18n';

void SplashScreen.preventAutoHideAsync();
// Browsers: pages behind the current one are really hidden (display: none), not only
// marked hidden, so the Tab key and screen readers never land on them.
if (Platform.OS === 'web') enableScreens(true);
// A phone browser's keyboard: Fil's bottom stays above it (src/ui/webKeyboard.ts).
if (Platform.OS === 'web') startWebKeyboard();
// The browser says at once when the connection goes or comes back (src/services/online.ts).
if (Platform.OS === 'web') startWebOnlineEvents();
// Browsers say themselves whether they're online; NetInfo's extra check (a request to the
// site every minute) is never used by Fil and only loads the server.
if (Platform.OS === 'web') NetInfo.configure({ reachabilityShouldRun: () => false });
configureNotifications();

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.bg, card: colors.bg, primary: colors.primary, text: colors.textPrimary, border: colors.border },
};

function openFromNotification(response: Notifications.NotificationResponse | null | undefined): void {
  const path = response?.notification.request.content.data?.path;
  const href = typeof path === 'string' ? hrefFromPath(path) : null;
  if (href) router.push(href);
}

function Shell(): React.ReactElement {
  useNotificationSync();
  useAccountSync();
  useKeyboardSync();
  useActivity();
  useSync();
  useLegacyPhotos();
  useShareImport();

  useEffect(() => {
    if (Platform.OS === 'web') {
      onWebNotificationOpen((path) => {
        const href = hrefFromPath(path);
        if (href) router.push(href);
      });
      return () => onWebNotificationOpen(null);
    }
    if (!notificationsSupported) return;
    const sub = Notifications.addNotificationResponseReceivedListener(openFromNotification);
    Notifications.getLastNotificationResponseAsync().then(openFromNotification).catch(() => undefined);
    return () => sub.remove();
  }, []);

  // On a computer the sidebar stays on the left of every page of the app (not
  // around the welcome, sign-in and onboarding steps, which come before it).
  const sidebar = useSidebarMode();
  const segments = useSegments() as string[];
  // Choosing a username for the first time comes before the app too; changing it later is within.
  const hasUsername = useAccountStore((st) => !!st.username);
  const outside = segments.length === 0 || ['welcome', 'login', 'onboarding'].includes(segments[0] ?? '') || (segments[0] === 'pseudo' && !hasUsername);
  const withSidebar = !!sidebar && !outside;

  // The window's title: "Fil", then the page's own once it's in front (Screen.tsx).
  const route = segments.join('/');
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.title = 'Fil';
  }, [route]);

  const stack = (
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'default' }}>
        <Stack.Screen name="index" options={{ animation: 'none' }} />
        <Stack.Screen name="welcome" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="login" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="pseudo" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="onboarding" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="brief" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        {SHEET_ROUTES.map((name) => (
          <Stack.Screen key={name} name={name} options={{ presentation: 'modal' }} />
        ))}
      </Stack>
  );

  return (
    <>
      <StatusBar style="light" />
      {/* Always the same tree: showing or hiding the sidebar never rebuilds the pages (nor their history). */}
      <View style={styles.desktop}>
        {withSidebar ? <Sidebar mode={sidebar} /> : null}
        <View style={styles.main}>{stack}</View>
      </View>
      <OfflineBanner />
      <CelebrationHost />
      <ConfirmHost />
      <ToastHost />
    </>
  );
}

export default function RootLayout(): React.ReactElement | null {
  const [fontsLoaded, fontError] = useFonts({
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    Geist_700Bold,
    InstrumentSerif_400Regular,
    InstrumentSerif_400Regular_Italic,
  });
  const hydrated = useHydrated();
  // Web: the page's HTML is made on the server, which knows neither the window nor this
  // browser's data. The first render here must match it (nothing), or React throws
  // the whole page away ("hydration failed"); the app appears once in the browser.
  const [mounted, setMounted] = useState(Platform.OS !== 'web');
  useEffect(() => setMounted(true), []);
  const ready = mounted && (fontsLoaded || !!fontError) && hydrated;
  const language = useProfileStore((s) => s.profile.language) ?? defaultLanguage();
  // Set before children render; the keyed Shell remounts so every text follows.
  setLanguage(language);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  // Web: what Fil still waits for before showing anything (read by the tours when a page stays empty).
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.dataset.filBoot = `mounted:${+mounted} fonts:${+(fontsLoaded || !!fontError)} data:${+hydrated}`;
    }
  }, [mounted, fontsLoaded, fontError, hydrated]);

  // Web: data that can't be read is said, never shown as an empty (or new) Fil.
  const stuck = useStorageStuck(mounted && (fontsLoaded || !!fontError) && !hydrated);
  if (stuck) {
    return (
      <SafeAreaProvider>
        <StorageStuck />
      </SafeAreaProvider>
    );
  }
  if (!ready) return null;

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ThemeProvider value={theme}>
          <SingleTab>
            <Shell key={language} />
          </SingleTab>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  desktop: { flex: 1, flexDirection: 'row', backgroundColor: colors.bg },
  main: { flex: 1, minWidth: 0 },
});
