import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { t } from '@/i18n';
import { isValidCode, newRecoveryCode, savedCode } from '@/services/backup';
import { cloudInfo, joinWithCode, lastSyncAt, startSync, syncNow, useSyncStatus, type CloudInfo, type SyncFailure } from '@/services/sync/sync';
import { copyText } from '@/services/clipboard';
import { haptics } from '@/services/haptics';
import { SignIn } from '@/features/account/SignIn';
import { usageText } from '@/features/plans/planInfo';
import { aiIsTrial, aiQuota, REFERRAL_CREDITS } from '@/domain/plans';
import { refreshAccount } from '@/services/account';
import { confirmDeleteAccount } from '@/features/account/confirmDeleteAccount';
import { useAccountStore } from '@/state/accountStore';
import { aiUsageCounts, usedForPlan, type AIUsageCounts, signOut, supabase, usePlan, useSession } from '@/services/supabase';
import { toast } from '@/state/toastStore';
import { relativeTime } from '@/utils/time';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { confirm } from '@/ui/Confirm';
import { Screen } from '@/ui/Screen';
import { Divider, Row, Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';

function CodeCard({ code }: { code: string }): React.ReactElement {
  return (
    <View style={styles.codeBox}>
      <Text testID="backup-code" variant="heading" style={styles.code} selectable accessibilityLabel={code.split('').join(' ')}>
        {code}
      </Text>
      <Button label={t('backup.copyCode')} icon="copy" size="sm" variant="secondary" onPress={() => void copyText(code)} />
    </View>
  );
}

function failureText(reason: SyncFailure | undefined): string {
  if (reason === 'too_large') return t('backup.tooLarge');
  if (reason === 'wrong_code') return t('backup.wrongCode');
  if (reason === 'not_found') return t('backup.notFound');
  return t('backup.failed');
}

function Backup(): React.ReactElement {
  const [cloud, setCloud] = useState<CloudInfo | null | undefined>(undefined);
  const [code, setCode] = useState<string | null | undefined>(undefined);
  const [lastAt, setLastAt] = useState<string | null>(null);
  const [draftCode, setDraftCode] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const status = useSyncStatus();

  const load = useCallback(async () => {
    const [i, c, at] = await Promise.all([cloudInfo().catch(() => null), savedCode().catch(() => null), lastSyncAt().catch(() => null)]);
    setCloud(i);
    setCode(c);
    setLastAt(at);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  // A sync that just ended (here or on its own) updates the line.
  useEffect(() => {
    if (status.at) setLastAt(status.at);
  }, [status.at]);

  const runSync = async () => {
    setBusy(true);
    // Whatever goes wrong (network, storage), the button never stays stuck on "loading".
    const res = await syncNow().catch(() => ({ ok: false as const, reason: 'network' as const }));
    setBusy(false);
    if (res.ok) {
      haptics.success();
      toast.success(t('backup.done'));
      void load();
    } else toast.error(failureText(res.reason));
  };

  const confirmNewCode = async () => {
    if (!draftCode) return;
    setBusy(true);
    const res = await startSync(draftCode).catch(() => ({ ok: false as const, reason: 'network' as const }));
    setBusy(false);
    if (!res.ok) return toast.error(failureText(res.reason));
    haptics.success();
    toast.success(t('backup.done'));
    setDraftCode(null);
    setCodeInput('');
    void load();
  };

  const askNewCode = async () => {
    // Replacing a copy other devices use: say what it means first.
    if (cloud) {
      const ok = await confirm({ title: t('backup.newCodeTitle'), message: t('backup.newCodeMessage'), confirmLabel: t('backup.newCodeConfirm'), destructive: true });
      if (!ok) return;
    }
    setDraftCode(newRecoveryCode());
  };

  const runJoin = async () => {
    if (!isValidCode(codeInput)) return toast.error(t('backup.invalidCode'));
    setBusy(true);
    const res = await joinWithCode(codeInput).catch(() => ({ ok: false as const, reason: 'network' as const }));
    setBusy(false);
    if (!res.ok) return toast.error(failureText(res.reason));
    haptics.success();
    toast.success(t('backup.restored'));
    setCodeInput('');
    void load();
    // Everything is here now (onboarding included, on a new device): straight into the app.
    router.replace('/');
  };

  if (cloud === undefined || code === undefined) return <Text variant="small" color="textTertiary">…</Text>;

  // A new code is being shown: the user must keep it before anything is uploaded.
  if (draftCode) {
    return (
      <Card level="elevated" glow={colors.warningSoft}>
        <View style={styles.form}>
          <Text variant="subheading">{t('backup.codeTitle')}</Text>
          <Text variant="small" color="textSecondary">
            {t('backup.codeExplain')}
          </Text>
          <CodeCard code={draftCode} />
          <Button testID="backup-code-saved" label={t('backup.codeSaved')} icon="check" full loading={busy} onPress={() => void confirmNewCode()} />
          <Button testID="backup-code-cancel" label={t('common.cancel')} variant="ghost" disabled={busy} onPress={() => setDraftCode(null)} />
        </View>
      </Card>
    );
  }

  // The account syncs from another device but this one doesn't have the code
  // (or it was changed there): ask for it.
  const codeChanged = !!code && status.reason === 'wrong_code';
  if ((cloud && !code) || codeChanged) {
    return (
      <View style={styles.form} testID="backup-join">
        <Text variant="subheading">{codeChanged ? t('backup.changedTitle') : t('backup.restoreTitle')}</Text>
        <Text variant="small" color="textSecondary">
          {codeChanged ? t('backup.changedExplain') : t('backup.restoreExplain')}
        </Text>
        <TextField
          testID="backup-code-input"
          label={t('backup.restoreCode')}
          placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
          value={codeInput}
          onChangeText={setCodeInput}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={() => void runJoin()}
        />
        <Button testID="backup-join-go" label={t('backup.restore')} icon="download-cloud" full loading={busy} disabled={!codeInput.trim()} onPress={() => void runJoin()} />
        <Button testID="backup-new-code" label={t('backup.newCode')} variant="ghost" disabled={busy} onPress={() => void askNewCode()} />
      </View>
    );
  }

  const failed = status.state === 'error';
  const line = !code
    ? t('backup.none')
    : status.state === 'syncing'
      ? t('backup.syncing')
      : failed
        ? status.reason === 'network'
          ? t('backup.offline')
          : failureText(status.reason)
        : lastAt
          ? t('backup.last', { when: relativeTime(lastAt) })
          : t('backup.syncing');
  return (
    <View style={styles.form}>
      <Text variant="small" color="textSecondary">
        {t('backup.explain')}
      </Text>
      <View style={styles.group}>
        <Row testID="backup-status" icon={failed ? 'cloud-off' : 'cloud'} label={line} iconTint={!code ? colors.textTertiary : failed ? colors.warning : colors.positive} />
        {code ? (
          <>
            <Divider inset={46} />
            <Row testID="backup-show-code" icon="key" label={showCode ? t('backup.hideCode') : t('backup.showCode')} onPress={() => setShowCode((v) => !v)} />
          </>
        ) : null}
      </View>
      {code && showCode ? <CodeCard code={code.replace(/(.{5})(?=.)/g, '$1-')} /> : null}
      {code ? (
        <>
          <Button testID="backup-now" label={t('backup.now')} icon="refresh-cw" full loading={busy || status.state === 'syncing'} onPress={() => void runSync()} />
          <Text variant="caption" color="textTertiary">
            {t('backup.auto')}
          </Text>
        </>
      ) : (
        <Button testID="backup-create" label={t('backup.create')} icon="shield" full onPress={() => void askNewCode()} />
      )}
    </View>
  );
}

export default function Account(): React.ReactElement {
  const session = useSession();
  const plan = usePlan();
  const username = useAccountStore((st) => st.username);
  const isAdmin = useAccountStore((st) => st.isAdmin);
  const aiBonus = useAccountStore((st) => st.aiBonus);
  const aiCredits = useAccountStore((st) => st.aiCredits);
  const [usage, setUsage] = useState<AIUsageCounts | null>(null);

  // Fresh each time the page comes into view: the plan and the day's use may have changed
  // meanwhile (upgrade, cancellation, AI used elsewhere).
  useFocusEffect(
    useCallback(() => {
      if (!session) return;
      let alive = true;
      void refreshAccount();
      void aiUsageCounts().then((n) => alive && setUsage(n));
      return () => {
        alive = false;
      };
    }, [session]),
  );

  const leave = async () => {
    const ok = await confirm({ title: t('account.signOutTitle'), message: t('account.signOutMessage'), confirmLabel: t('account.signOut') });
    if (!ok) return;
    await signOut();
    router.replace('/');
  };

  const [deleting, setDeleting] = useState(false);
  const removeAccount = async () => {
    setDeleting(true);
    const gone = await confirmDeleteAccount();
    if (!gone) setDeleting(false);
  };

  return (
    <Screen back keyboard title={t('account.title')} subtitle={t('account.subtitle')} testID="screen-account">
      {!supabase ? (
        <Text variant="small" color="textSecondary">
          {t('account.notConfigured')}
        </Text>
      ) : session === undefined ? null : !session ? (
        <SignIn />
      ) : (
        <>
          <View style={styles.group}>
            <Row icon="user" label={t('account.signedIn')} description={session.user.email ?? undefined} iconTint={colors.positive} />
            <Divider inset={46} />
            <Row icon="at-sign" label={t('account.username')} value={username ?? '—'} onPress={() => router.push('/pseudo')} />
            <Divider inset={46} />
            <Row icon="award" label={t('plans.current')} value={isAdmin ? t('admin.badge') : t(`plan.${plan}`)} onPress={() => router.push('/plans')} />
            <Divider inset={46} />
            <Row icon="cpu" label={t(aiIsTrial(plan) && !isAdmin ? 'account.usageTrial' : 'account.usage')} value={usageText(usedForPlan(usage, plan), plan, ' / ', aiQuota(plan, aiBonus, isAdmin))} />
            <Divider inset={46} />
            <Row testID="account-credits" icon="zap" label={t('credits.title')} value={String(aiCredits)} onPress={() => router.push('/plans')} />
            <Divider inset={46} />
            <Row testID="account-invite" icon="gift" label={t('invite.row')} description={t('invite.rowHint', { count: REFERRAL_CREDITS })} onPress={() => router.push('/invite')} />
          </View>
          <Section title={t('backup.title')}>
            <Backup />
          </Section>
          <Button label={t('account.signOut')} icon="log-out" variant="ghost" onPress={() => void leave()} />
          <View style={styles.group}>
            <Row testID="account-delete" icon="trash-2" label={t('account.delete')} description={t('account.deleteHint')} destructive onPress={deleting ? undefined : () => void removeAccount()} />
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: space.md },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: space.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  codeBox: { gap: space.sm, alignItems: 'flex-start', padding: space.lg, borderRadius: radius.md, backgroundColor: colors.surfaceHigh },
  code: { letterSpacing: 1.5, fontVariant: ['tabular-nums'] },
});
