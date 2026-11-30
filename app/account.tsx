import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { t } from '@/i18n';
import { backUpNow, backupInfo, isValidCode, newRecoveryCode, restore, saveCode, savedCode, type BackupInfo } from '@/services/backup';
import { copyText } from '@/services/clipboard';
import { haptics } from '@/services/haptics';
import { SignIn } from '@/features/account/SignIn';
import { usageText } from '@/features/plans/planInfo';
import { dailyQuota } from '@/domain/plans';
import { refreshAccount } from '@/services/account';
import { confirmDeleteAccount } from '@/features/account/confirmDeleteAccount';
import { useAccountStore } from '@/state/accountStore';
import { aiUsageToday, signOut, supabase, usePlan, useSession } from '@/services/supabase';
import { toast } from '@/state/toastStore';
import { relativeTime, shortDate } from '@/utils/time';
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
      <Text variant="heading" style={styles.code} selectable accessibilityLabel={code.split('').join(' ')}>
        {code}
      </Text>
      <Button label={t('backup.copyCode')} icon="copy" size="sm" variant="secondary" onPress={() => void copyText(code)} />
    </View>
  );
}

function Backup(): React.ReactElement {
  const [info, setInfo] = useState<BackupInfo | null | undefined>(undefined);
  const [code, setCode] = useState<string | null | undefined>(undefined);
  const [draftCode, setDraftCode] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [restoreInput, setRestoreInput] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [i, c] = await Promise.all([backupInfo().catch(() => null), savedCode().catch(() => null)]);
    setInfo(i);
    setCode(c);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const runBackup = async () => {
    setBusy(true);
    // Whatever goes wrong (network, storage), the button never stays stuck on "loading".
    const res = await backUpNow().catch(() => ({ ok: false as const }));
    setBusy(false);
    if (res.ok) {
      haptics.success();
      toast.success(t('backup.done'));
      void load();
    } else toast.error(t('backup.failed'));
  };

  const confirmNewCode = async () => {
    if (!draftCode) return;
    try {
      await saveCode(draftCode);
    } catch {
      toast.error(t('backup.failed'));
      return;
    }
    setDraftCode(null);
    setCode(draftCode);
    await runBackup();
  };

  const runRestore = async () => {
    if (!isValidCode(restoreInput)) return toast.error(t('backup.invalidCode'));
    const ok = await confirm({
      title: t('backup.restoreConfirmTitle'),
      message: t('backup.restoreConfirmMessage', { when: info ? shortDate(info.at) : '' }),
      confirmLabel: t('backup.restore'),
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    const res = await restore(restoreInput).catch(() => ({ ok: false as const, reason: 'failed' as const }));
    setBusy(false);
    if (res.ok) {
      haptics.success();
      toast.success(t('backup.restored'));
      setRestoreInput('');
      void load();
      // Everything is back (onboarding included, on a new phone): straight into the app.
      router.replace('/');
    } else toast.error(t(res.reason === 'wrong_code' ? 'backup.wrongCode' : res.reason === 'not_found' ? 'backup.notFound' : 'backup.failed'));
  };

  if (info === undefined || code === undefined) return <Text variant="small" color="textTertiary">…</Text>;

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
        </View>
      </Card>
    );
  }

  // A backup exists but this phone doesn't have its code: offer to restore it.
  if (info && !code) {
    return (
      <View style={styles.form}>
        <Text variant="subheading">{t('backup.restoreTitle')}</Text>
        <Text variant="small" color="textSecondary">
          {t('backup.restoreExplain')}
        </Text>
        <TextField label={t('backup.restoreCode')} placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX" value={restoreInput} onChangeText={setRestoreInput} autoCapitalize="characters" autoCorrect={false} />
        <Button label={t('backup.restore')} icon="download-cloud" full loading={busy} disabled={!restoreInput.trim()} onPress={() => void runRestore()} />
        <Button label={t('backup.create')} variant="ghost" onPress={() => setDraftCode(newRecoveryCode())} />
      </View>
    );
  }

  return (
    <View style={styles.form}>
      <Text variant="small" color="textSecondary">
        {t('backup.explain')}
      </Text>
      <View style={styles.group}>
        <Row icon="cloud" label={info ? t('backup.last', { when: relativeTime(info.at) }) : t('backup.none')} iconTint={info ? colors.positive : colors.textTertiary} />
        {code ? (
          <>
            <Divider inset={46} />
            <Row icon="key" label={showCode ? t('backup.hideCode') : t('backup.showCode')} onPress={() => setShowCode((v) => !v)} />
          </>
        ) : null}
      </View>
      {code && showCode ? <CodeCard code={code.replace(/(.{5})(?=.)/g, '$1-')} /> : null}
      {code ? (
        <>
          <Button testID="backup-now" label={t('backup.now')} icon="upload-cloud" full loading={busy} onPress={() => void runBackup()} />
          <Text variant="caption" color="textTertiary">
            {t('backup.auto')}
          </Text>
        </>
      ) : (
        <Button testID="backup-create" label={t('backup.create')} icon="shield" full onPress={() => setDraftCode(newRecoveryCode())} />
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
  const [usage, setUsage] = useState<number | null>(null);

  // Fresh each time the page comes into view: the plan and the day's use may have changed
  // meanwhile (upgrade, cancellation, AI used elsewhere).
  useFocusEffect(
    useCallback(() => {
      if (!session) return;
      let alive = true;
      void refreshAccount();
      void aiUsageToday().then((n) => alive && setUsage(n));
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
            <Row icon="cpu" label={t('account.usage')} value={usageText(usage, plan, ' / ', dailyQuota(plan, aiBonus, isAdmin))} />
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
