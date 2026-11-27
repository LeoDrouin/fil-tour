import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { confirmMessages } from '@/domain/confirmMessages';
import { dateCountdown } from '@/domain/dateWindow';
import { APP_LABEL } from '@/domain/types';
import { EmptyState } from '@/fil/States';
import { DateTicket } from '@/features/dates/DateTicket';
import { SuggestionDeck } from '@/features/replies/SuggestionDeck';
import { useNow } from '@/hooks/useNow';
import { useReading } from '@/hooks/useReadings';
import { useDatesStore } from '@/state/datesStore';
import { useProfileStore } from '@/state/profileStore';
import { clock, longDate } from '@/utils/time';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';

/** Confirm a planned date: when to send it, and three messages ready to copy. */
export default function ConfirmDate(): React.ReactElement {
  const { dateId } = useLocalSearchParams<{ dateId: string }>();
  const date = useDatesStore((s) => s.dates.find((d) => d.id === dateId));
  const reading = useReading(date?.personId);
  const notif = useProfileStore((s) => s.profile.notifications);
  const now = useNow();

  if (!date || !reading) {
    return (
      <Screen back>
        <EmptyState mood="worried" title={t('date.notFound')} body={t('date.maybeDeleted')} action={{ label: t('date.backToDates'), onPress: () => router.replace('/(tabs)/dates') }} />
      </Screen>
    );
  }

  const { person } = reading;
  const messages = confirmMessages(person.name, date, now);
  const remindersOn = notif.enabled && notif.dateReminders;

  return (
    <Screen back title={t('confirm.title')} subtitle={t('confirm.subtitle')} navTitle={t('confirm.title')} testID="screen-confirm-date">
      <Animated.View entering={FadeInDown.duration(320)}>
        <DateTicket
          person={person}
          eyebrow={dateCountdown(date, now)}
          title={person.name}
          subtitle={`${longDate(date.at)} · ${clock(date.at)}`}
          activity={date.activity || t('date.activityTbd')}
          place={date.place || t('date.placeTbd')}
        />
      </Animated.View>

      <View style={styles.when}>
        <View style={styles.whenIcon}>
          <Icon name="clock" size={18} color="secondary" />
        </View>
        <View style={styles.flex}>
          <Text variant="bodyStrong">{t('confirm.whenTitle')}</Text>
          <Text variant="small" color="textSecondary">
            {t('confirm.whenBody')}
          </Text>
        </View>
      </View>
      <View style={[styles.remind, { backgroundColor: remindersOn ? colors.positiveSoft : colors.warningSoft }]}>
        <Icon name={remindersOn ? 'bell' : 'bell-off'} size={15} color={remindersOn ? 'positive' : 'warning'} />
        <Text variant="small" color={remindersOn ? 'positive' : 'warning'} style={styles.flex}>
          {remindersOn ? t('confirm.remindOn') : t('confirm.remindOff')}
        </Text>
        {!remindersOn ? <Button testID="confirm-reminders" label={t('confirm.turnOn')} size="sm" onPress={() => router.push('/settings/notifications')} /> : null}
      </View>

      <Section title={t('confirm.pick')}>
        <View style={styles.paste}>
          <Icon name="copy" size={14} color="textTertiary" />
          <Text variant="small" color="textSecondary" style={styles.flex}>
            {t('confirm.pasteIn', { app: APP_LABEL[person.channel] })}
          </Text>
        </View>
        <SuggestionDeck suggestions={messages} personId={person.id} layout="list" />
      </Section>

      <View style={styles.more}>
        <Button testID="confirm-custom" label={t('confirm.custom')} icon="zap" variant="secondary" full onPress={() => router.push({ pathname: '/reply', params: { personId: person.id, purpose: 'confirm_date' } })} />
        <Button label={t('confirm.openChat')} icon="message-circle" variant="ghost" onPress={() => router.push({ pathname: '/person/[id]/conversation', params: { id: person.id } })} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  when: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,181,156,0.25)',
  },
  whenIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.secondarySoft, alignItems: 'center', justifyContent: 'center' },
  remind: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md, marginTop: -space.sm },
  paste: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  more: { gap: space.xs },
});
