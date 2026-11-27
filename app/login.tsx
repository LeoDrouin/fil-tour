import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { space } from '@/design/layout';
import { Fil } from '@/fil/Fil';
import { SignIn } from '@/features/account/SignIn';
import { t } from '@/i18n';
import { useSession } from '@/services/supabase';
import { useIntroStore } from '@/state/introStore';
import { PlanBadge } from '@/features/plans/PlanBadge';
import { Button } from '@/ui/Button';
import { Screen } from '@/ui/Screen';

/** The way in: nothing else in the app opens until the user is signed in. */
export default function Login(): React.ReactElement | null {
  const session = useSession();
  const wantedPlan = useIntroStore((s) => s.wantedPlan);
  if (session) return <Redirect href="/" />;
  return (
    <Screen keyboard title={t('login.title')} subtitle={t('login.subtitle')} testID="screen-login">
      <View style={styles.fil}>
        <Fil mood="happy" size={110} />
      </View>
      {wantedPlan && wantedPlan !== 'free' ? (
        <View style={styles.wanted} accessibilityLabel={t('login.wanted', { plan: t(`plan.${wantedPlan}`) })}>
          <PlanBadge plan={wantedPlan} size="md" />
        </View>
      ) : null}
      <SignIn />
      <Button testID="login-tour" label={t('login.tour')} icon="play-circle" variant="ghost" onPress={() => router.push('/welcome')} />
    </Screen>
  );
}

const styles = StyleSheet.create({ fil: { alignItems: 'center', marginVertical: -space.sm }, wanted: { flexDirection: 'row', justifyContent: 'center' } });
