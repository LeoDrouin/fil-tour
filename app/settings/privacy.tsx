import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { cancelAllNotifications } from '@/services/notifications';
import { useSession } from '@/services/supabase';
import { confirmDeleteAccount } from '@/features/account/confirmDeleteAccount';
import { deleteAllData, removeSamplePeople } from '@/state/actions';
import { useHistoryStore } from '@/state/historyStore';
import { usePeopleStore } from '@/state/peopleStore';
import { toast } from '@/state/toastStore';
import { confirm } from '@/ui/Confirm';
import { Icon, type IconName } from '@/ui/Icon';
import { Screen } from '@/ui/Screen';
import { Divider, Row, Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';

function Fact({ icon, text }: { icon: IconName; text: string }): React.ReactElement {
  return (
    <View style={styles.fact}>
      <Icon name={icon} size={16} color="positive" />
      <Text variant="small" color="textSecondary" style={styles.flex}>
        {text}
      </Text>
    </View>
  );
}

export default function Privacy(): React.ReactElement {
  const people = usePeopleStore((s) => s.people);
  const hasSample = people.some((p) => p.isSample);
  const entries = useHistoryStore((s) => s.entries.length + s.favorites.length + s.chat.length);
  const session = useSession();

  const ask = (title: string, message: string, confirmLabel: string) => confirm({ title, message, confirmLabel, destructive: true });

  return (
    <Screen back title={t('privacy.title')} subtitle={t('privacy.subtitle')} testID="screen-privacy">
      <View style={styles.card}>
        <Fact icon="smartphone" text={t('privacy.f1')} />
        <Fact icon="image" text={t('privacy.f2')} />
        <Fact icon="send" text={t('privacy.f3')} />
        <Fact icon="eye-off" text={t('privacy.f4')} />
        <Fact icon="bar-chart-2" text={t('privacy.f5')} />
        <Fact icon="users" text={t('privacy.f6')} />
        <Fact icon="shield" text={t('privacy.f7')} />
        {Platform.OS !== 'web' ? <Fact icon="type" text={t('privacy.f8')} /> : null}
      </View>

      <Section title={t('privacy.delete')}>
        <View style={styles.group}>
          {hasSample ? (
            <>
              <Row icon="user-x" label={t('you.removeExample')} onPress={() => { removeSamplePeople(); toast.info(t('you.exampleRemoved')); }} />
              <Divider inset={46} />
            </>
          ) : null}
          <Row
            icon="clock"
            label={t('privacy.clearAi')}
            description={t('privacy.clearAiHint', { count: entries })}
            onPress={async () => {
              if (await ask(t('privacy.clearAiTitle'), t('privacy.clearAiMessage'), t('privacy.clearAiConfirm'))) {
                useHistoryStore.getState().reset();
                usePeopleStore.getState().clearReadings();
                toast.info(t('privacy.aiCleared'));
              }
            }}
          />
          <Divider inset={46} />
          <Row
            icon="message-square"
            label={t('privacy.deleteConvs')}
            description={t('privacy.deleteConvsHint')}
            onPress={async () => {
              if (await ask(t('privacy.deleteConvsTitle'), t('privacy.deleteConvsMessage', { count: people.length }), t('privacy.deleteConvsConfirm'))) {
                usePeopleStore.getState().clearAllConversations();
                toast.info(t('privacy.convsDeleted'));
              }
            }}
          />
          <Divider inset={46} />
          <Row
            testID="delete-everything"
            icon="trash-2"
            label={t('privacy.deleteAll')}
            description={t('privacy.deleteAllHint')}
            destructive
            onPress={async () => {
              if (await ask(t('privacy.deleteAllTitle'), t('privacy.deleteAllMessage'), t('privacy.deleteAll'))) {
                await cancelAllNotifications();
                await deleteAllData();
                router.replace('/');
              }
            }}
          />
          {session ? (
            <>
              <Divider inset={46} />
              <Row testID="privacy-delete-account" icon="user-minus" label={t('account.delete')} description={t('account.deleteHint')} destructive onPress={() => void confirmDeleteAccount()} />
            </>
          ) : null}
        </View>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  fact: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: space.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
});
