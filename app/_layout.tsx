import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Stack, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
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
import { useAutoBackup } from '@/hooks/useAutoBackup';
import { useNotificationSync } from '@/hooks/useNotificationSync';
import { useShareImport } from '@/hooks/useShareImport';
import { configureNotifications, notificationsSupported } from '@/services/notifications';
import { ToastHost } from '@/ui/ToastHost';
import { SHEET_ROUTES } from '@/ui/sheets';
import { ConfirmHost } from '@/ui/Confirm';
import { CelebrationHost } from '@/features/goals/Celebration';
import { OfflineBanner } from '@/features/shell/OfflineBanner';
import { hrefFromPath } from '@/utils/links';
import { useProfileStore } from '@/state/profileStore';
import { defaultLanguage, setLanguage } from '@/i18n';

void SplashScreen.preventAutoHideAsync();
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
  useActivity();
  useAutoBackup();
  useShareImport();

  useEffect(() => {
    if (!notificationsSupported) return;
    const sub = Notifications.addNotificationResponseReceivedListener(openFromNotification);
    Notifications.getLastNotificationResponseAsync().then(openFromNotification).catch(() => undefined);
    return () => sub.remove();
  }, []);

  return (
    <>
      <StatusBar style="light" />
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
  const ready = (fontsLoaded || !!fontError) && hydrated;
  const language = useProfileStore((s) => s.profile.language) ?? defaultLanguage();
  // Set before children render; the keyed Shell remounts so every text follows.
  setLanguage(language);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ThemeProvider value={theme}>
          <Shell key={language} />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.bg } });
