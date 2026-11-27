import React from 'react';
import { Redirect, Tabs } from 'expo-router';
import { colors } from '@/design/colors';
import { TabBar } from '@/features/shell/TabBar';
import { t } from '@/i18n';
import { supabase, useSession } from '@/services/supabase';
import { useAccountStore } from '@/state/accountStore';
import { Loading } from '@/ui/Loading';

export default function TabsLayout(): React.ReactElement {
  const session = useSession();
  const username = useAccountStore((s) => (s.loaded ? s.username : undefined));
  // Signing out anywhere in the app lands back on the sign-in screen.
  if (supabase && session === undefined) return <Loading />;
  if (supabase && !session) return <Redirect href="/login" />;
  if (supabase && username === null) return <Redirect href="/pseudo" />;
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
    >
      <Tabs.Screen name="index" options={{ title: t('tab.home') }} />
      <Tabs.Screen name="people" options={{ title: t('tab.people') }} />
      <Tabs.Screen name="fil" options={{ title: 'Fil' }} />
      <Tabs.Screen name="dates" options={{ title: t('tab.dates') }} />
      <Tabs.Screen name="you" options={{ title: t('tab.you') }} />
    </Tabs>
  );
}
