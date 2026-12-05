import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { REFERRAL_CREDITS, REFERRAL_DAYS } from '@/domain/plans';
import { Fil } from '@/fil/Fil';
import { t } from '@/i18n';
import { copyText } from '@/services/clipboard';
import { haptics } from '@/services/haptics';
import { claimReferral, cleanCode, myReferral, type ReferralInfo } from '@/services/referral';
import { shareText } from '@/services/share';
import { supabase, useSession } from '@/services/supabase';
import { useAccountStore } from '@/state/accountStore';
import { toast } from '@/state/toastStore';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Icon } from '@/ui/Icon';
import { Loading } from '@/ui/Loading';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { goBack } from '@/utils/nav';

/** The message a friend receives: the code first, so it survives any app that cuts links. */
export function inviteMessage(code: string): string {
  return t('invite.message', { code, count: REFERRAL_CREDITS });
}

/**
 * Invite friends: the account's code to share, what it has brought, and (in an
 * account's first week) a field for a friend's code.
 */
export default function Invite(): React.ReactElement {
  // Opened from a friend's link (fil://invite?code=…): their code is ready to enter.
  const params = useLocalSearchParams<{ code?: string }>();
  const session = useSession();
  const credits = useAccountStore((s) => s.aiCredits);
  const [info, setInfo] = useState<ReferralInfo | null | undefined>(undefined);
  const [code, setCode] = useState(() => cleanCode(params.code ?? ''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const load = useCallback(async () => {
    setInfo(undefined);
    setInfo(await myReferral().catch(() => null));
  }, []);

  // Fresh on every visit: a friend may have joined meanwhile.
  useFocusEffect(
    useCallback(() => {
      if (session) void load();
    }, [session, load]),
  );

  const share = async () => {
    if (!info) return;
    const sent = await shareText(inviteMessage(info.code), { ask: false });
    if (sent) haptics.success();
  };

  const claim = async () => {
    const clean = cleanCode(code);
    if (clean.length < 4) return setError(t('invite.claim.not_found'));
    if (info && clean === info.code) return setError(t('invite.claim.own'));
    setBusy(true);
    setError(undefined);
    const res = await claimReferral(clean);
    setBusy(false);
    if (res === 'ok') {
      haptics.success();
      toast.success(t('invite.claimed', { count: REFERRAL_CREDITS }));
      setCode('');
      void load();
      return;
    }
    if (res === 'network') return toast.error(t('invite.claim.network'));
    setError(t(`invite.claim.${res}`));
  };

  return (
    <Screen back onBack={() => goBack('/(tabs)/you')} keyboard title={t('invite.title')} subtitle={t('invite.subtitle', { count: REFERRAL_CREDITS })} testID="screen-invite">
      {!supabase ? (
        <Text variant="small" color="textSecondary">
          {t('account.notConfigured')}
        </Text>
      ) : session === undefined ? (
        <Loading />
      ) : !session ? (
        <Card>
          <View style={styles.gap}>
            <Text variant="body" color="textSecondary">
              {t('invite.signedOut')}
            </Text>
            <Button testID="invite-sign-up" label={t('account.signUp')} icon="user-plus" onPress={() => router.push('/account')} />
          </View>
        </Card>
      ) : info === undefined ? (
        <Loading />
      ) : info === null ? (
        <Card>
          <View style={styles.gap} testID="invite-error">
            <Text variant="body" color="textSecondary">
              {t('invite.error')}
            </Text>
            <Button testID="invite-retry" label={t('common.tryAgain')} icon="refresh-cw" size="sm" onPress={() => void load()} />
          </View>
        </Card>
      ) : (
        <>
          <View style={styles.hero}>
            <LinearGradient colors={['rgba(183,148,255,0.28)', 'rgba(255,143,184,0.12)', 'rgba(0,0,0,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
            <Fil mood="happy" size={88} />
            <Text variant="caption" color="textSecondary">
              {t('invite.yourCode')}
            </Text>
            <Text testID="invite-code" variant="hero" style={styles.code} selectable accessibilityLabel={info.code.split('').join(' ')}>
              {info.code}
            </Text>
            <View style={styles.actions}>
              <Button testID="invite-share" label={t('invite.share')} icon="share-2" onPress={() => void share()} />
              <Button testID="invite-copy" label={t('invite.copy')} icon="copy" variant="secondary" onPress={() => void copyText(info.code)} />
            </View>
          </View>

          <View style={styles.stats}>
            <View style={styles.stat} testID="invite-invited">
              <Text variant="title">{String(info.invited)}</Text>
              <Text variant="caption" color="textSecondary" align="center">
                {t('invite.invited')}
              </Text>
            </View>
            <View style={styles.stat} testID="invite-credits">
              <Text variant="title">{String(Math.max(credits, info.credits))}</Text>
              <Text variant="caption" color="textSecondary" align="center">
                {t('invite.credits')}
              </Text>
            </View>
          </View>

          <Section title={t('invite.howTitle')}>
            {(['invite.how1', 'invite.how2', 'invite.how3'] as const).map((k, i) => (
              <View key={k} style={styles.how}>
                <View style={styles.step}>
                  <Text variant="smallStrong">{String(i + 1)}</Text>
                </View>
                <Text variant="small" color="textSecondary" style={styles.flex}>
                  {t(k, { count: REFERRAL_CREDITS, days: REFERRAL_DAYS })}
                </Text>
              </View>
            ))}
          </Section>

          {info.canClaim ? (
            <Section title={t('invite.claimTitle')}>
              <View style={styles.gap} testID="invite-claim">
                <Text variant="small" color="textSecondary">
                  {t('invite.claimBody', { count: REFERRAL_CREDITS, days: REFERRAL_DAYS })}
                </Text>
                <TextField
                  testID="invite-claim-input"
                  label={t('invite.claimLabel')}
                  placeholder="ABC234"
                  value={code}
                  onChangeText={(v) => {
                    setCode(v);
                    setError(undefined);
                  }}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={12}
                  error={error}
                  returnKeyType="go"
                  onSubmitEditing={() => void claim()}
                />
                <Button testID="invite-claim-go" label={t('invite.claimGo')} icon="gift" full loading={busy} disabled={!code.trim()} onPress={() => void claim()} />
              </View>
            </Section>
          ) : null}

          <View style={styles.note}>
            <Icon name="info" size={14} color="textTertiary" />
            <Text variant="caption" color="textTertiary" style={styles.flex}>
              {t('invite.note')}
            </Text>
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.md },
  flex: { flex: 1 },
  hero: { alignItems: 'center', gap: space.sm, padding: space.xl, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  code: { letterSpacing: 4, fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm, marginTop: space.sm },
  stats: { flexDirection: 'row', gap: space.md },
  stat: { flex: 1, alignItems: 'center', gap: 2, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  how: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  step: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  note: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
});
