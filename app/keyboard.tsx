import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { colors } from '@/design/colors';
import { space } from '@/design/layout';
import { Fil } from '@/fil/Fil';
import { t, type Key } from '@/i18n';
import { copyText } from '@/services/clipboard';
import { haptics } from '@/services/haptics';
import { connectKeyboard, disconnectKeyboard, savedKeyboardKey } from '@/services/keyboard';
import { supabase, useSession } from '@/services/supabase';
import { useProfileStore } from '@/state/profileStore';
import { toast } from '@/state/toastStore';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Icon } from '@/ui/Icon';
import { Loading } from '@/ui/Loading';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { goBack } from '@/utils/nav';
import { keyboardEnabled, keyboardSupported, openKeyboardSettings, showKeyboardPicker } from '../modules/fil-keyboard';

const IOS = Platform.OS === 'ios';

function Step({ n, done, title, body, children }: { n: number; done: boolean; title: string; body: string; children?: React.ReactNode }): React.ReactElement {
  return (
    <View style={styles.step} testID={`keyboard-step-${n}`}>
      <View style={[styles.num, done && styles.numDone]}>
        {done ? <Icon name="check" size={14} color="positive" /> : <Text variant="label">{String(n)}</Text>}
      </View>
      <View style={styles.flex}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="small" color="textSecondary">
          {body}
        </Text>
        {children ? <View style={styles.stepAction}>{children}</View> : null}
      </View>
    </View>
  );
}

/**
 * The Fil keyboard: replies to a copied message, right in Tinder, Hinge, Instagram,
 * WhatsApp… Three steps: turn it on in the phone's settings, connect it to the
 * account, then switch to it in any app. With a field to try it here.
 */
export default function KeyboardScreen(): React.ReactElement {
  const session = useSession();
  const profile = useProfileStore((s) => s.profile);
  const [enabled, setEnabled] = useState(false);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [trial, setTrial] = useState('');

  const check = useCallback(() => {
    setEnabled(keyboardEnabled());
    void savedKeyboardKey().then((k) => setConnected(k !== null));
  }, []);

  // Coming back from the phone's settings: the first step may be done now.
  useFocusEffect(check);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') check();
    });
    return () => sub.remove();
  }, [check]);

  const connect = async () => {
    setBusy(true);
    const res = await connectKeyboard(profile);
    setBusy(false);
    if (res === 'ok') {
      haptics.success();
      toast.success(t('keyboard.connected'));
      setConnected(true);
    } else toast.error(t(`keyboard.fail.${res}` as Key));
  };

  const disconnect = async () => {
    setBusy(true);
    await disconnectKeyboard();
    setBusy(false);
    setConnected(false);
    toast.info(t('keyboard.disconnected'));
  };

  const header = { back: true, onBack: () => goBack('/(tabs)/you'), keyboard: true, title: t('keyboard.title'), subtitle: t('keyboard.subtitle'), testID: 'screen-keyboard' } as const;

  if (!keyboardSupported) {
    return (
      <Screen {...header}>
        <Card>
          <Text variant="body" color="textSecondary" testID="keyboard-unsupported">
            {t('keyboard.unsupported')}
          </Text>
        </Card>
      </Screen>
    );
  }
  if (connected === null || session === undefined) {
    return (
      <Screen {...header}>
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen {...header}>
      <View style={styles.hero}>
        <Fil mood="excited" size={84} pose="peek" />
        <View style={styles.flex}>
          {(['keyboard.how1', 'keyboard.how2', 'keyboard.how3'] as const).map((k) => (
            <View key={k} style={styles.point}>
              <Icon name="check" size={14} color="positive" />
              <Text variant="small" color="textSecondary" style={styles.flex}>
                {t(k)}
              </Text>
            </View>
          ))}
        </View>
      </View>

      <Section title={t('keyboard.setup')}>
        <Card padded={false}>
          <View style={styles.steps}>
            <Step n={1} done={enabled} title={t(IOS ? 'keyboard.step1Ios' : 'keyboard.step1Android')} body={t(IOS ? 'keyboard.step1IosBody' : 'keyboard.step1AndroidBody')}>
              <Button testID="keyboard-settings" label={t('keyboard.openSettings')} icon="settings" size="sm" variant={enabled ? 'secondary' : 'primary'} onPress={() => void openKeyboardSettings()} />
            </Step>
            <View style={styles.divider} />
            <Step n={2} done={connected} title={t('keyboard.step2')} body={supabase && !session ? t('keyboard.step2SignedOut') : t('keyboard.step2Body')}>
              {supabase && !session ? (
                <Button label={t('account.signIn')} icon="log-in" size="sm" onPress={() => router.push('/account')} />
              ) : connected ? (
                <Badge label={t('keyboard.connectedBadge')} tone="positive" />
              ) : (
                <Button testID="keyboard-connect" label={t('keyboard.connect')} icon="link" size="sm" loading={busy} onPress={() => void connect()} />
              )}
            </Step>
            <View style={styles.divider} />
            <Step n={3} done={false} title={t('keyboard.step3')} body={t(IOS ? 'keyboard.step3Ios' : 'keyboard.step3Android')}>
              {!IOS ? <Button testID="keyboard-picker" label={t('keyboard.picker')} icon="globe" size="sm" variant="secondary" onPress={showKeyboardPicker} /> : null}
            </Step>
          </View>
        </Card>
      </Section>

      <Section title={t('keyboard.tryTitle')}>
        <Text variant="small" color="textSecondary">
          {t('keyboard.tryBody')}
        </Text>
        <Card style={styles.example}>
          <Text variant="body">{t('keyboard.tryExample')}</Text>
          <Button testID="keyboard-copy-example" label={t('keyboard.copyExample')} icon="copy" size="sm" variant="secondary" onPress={() => void copyText(t('keyboard.tryExample'))} />
        </Card>
        <TextField testID="keyboard-try" label={t('keyboard.tryLabel')} placeholder={t('keyboard.tryPlaceholder')} value={trial} onChangeText={setTrial} multiline minHeight={70} />
      </Section>

      <View style={styles.note}>
        <Icon name="lock" size={14} color="textTertiary" />
        <Text variant="caption" color="textTertiary" style={styles.flex}>
          {t(IOS ? 'keyboard.privacyIos' : 'keyboard.privacy')}
        </Text>
      </View>
      {connected ? <Button testID="keyboard-disconnect" label={t('keyboard.disconnect')} icon="x-circle" variant="ghost" loading={busy} onPress={() => void disconnect()} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  point: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, marginBottom: space.xs },
  steps: { paddingVertical: space.sm },
  step: { flexDirection: 'row', gap: space.md, padding: space.lg },
  stepAction: { marginTop: space.sm, alignItems: 'flex-start' },
  num: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  numDone: { backgroundColor: colors.positiveSoft },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 58 },
  note: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  example: { gap: space.sm, alignItems: 'flex-start' },
});
