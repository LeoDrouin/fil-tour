import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Linking, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { endDateMode, EXCUSE_DELAY, isDateModeOn, mapsLink, rescueTopics, snoozeCheckIn, SNOOZES, startDateMode } from '@/domain/safety';
import { EmptyState } from '@/fil/States';
import { Fil } from '@/fil/Fil';
import { TrustedContactCard } from '@/features/safety/TrustedContactCard';
import { useNow } from '@/hooks/useNow';
import { useReading } from '@/hooks/useReadings';
import { atPlace, t, type Key } from '@/i18n';
import { haptics } from '@/services/haptics';
import { requestNotificationPermission } from '@/services/notifications';
import { callContact, currentPosition, textContact } from '@/services/safety';
import { useDatesStore } from '@/state/datesStore';
import { useProfileStore } from '@/state/profileStore';
import { toast } from '@/state/toastStore';
import { Button } from '@/ui/Button';
import { confirm } from '@/ui/Confirm';
import { exactAlarmsAllowed, openExactAlarmSettings } from '../../../modules/fil-alarms';
import { Card } from '@/ui/Card';
import { Chip, ChipRow } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { clock } from '@/utils/time';
import { goBack } from '@/utils/nav';

/** Emergency services: 112 works from any mobile phone in Europe (and is passed on in many countries). */
const EMERGENCY = '112';

const SNOOZE_LABEL: Record<number, Key> = { [SNOOZES[0]]: 'live.snooze30', [SNOOZES[1]]: 'live.snooze60', [SNOOZES[2]]: 'live.snooze120' };

/**
 * Date mode: while the date is on, one screen for everything safety. Fil asks
 * "all good?" at a set time and again if nobody answers; an SOS text with the
 * position goes to the trusted contact in two taps; an exit excuse; topics for
 * a quiet moment; and "I'm home" to end it.
 */
export default function DateMode(): React.ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const date = useDatesStore((s) => s.dates.find((d) => d.id === id));
  const updateDate = useDatesStore((s) => s.updateDate);
  const reading = useReading(date?.personId);
  const contact = useProfileStore((s) => s.profile.trustedContact);
  const now = useNow();
  const [sosBusy, setSosBusy] = useState(false);
  const [topicsShift, setTopicsShift] = useState(0);
  const topics = useMemo(() => (reading ? rescueTopics(reading.person, 14) : []), [reading]);
  // Android may delay the check-in by up to an hour without "Alarms & reminders":
  // checked again on coming back from the settings.
  const [exact, setExact] = useState(exactAlarmsAllowed);
  const recheck = useCallback(() => setExact(exactAlarmsAllowed()), []);
  useFocusEffect(recheck);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') recheck();
    });
    return () => sub.remove();
  }, [recheck]);

  if (!date || !reading) {
    return (
      <Screen back onBack={() => goBack('/dates')} testID="screen-date-live">
        <EmptyState mood="worried" title={t('date.notFound')} body={t('date.maybeDeleted')} action={{ label: t('date.backToDates'), onPress: () => router.replace('/dates') }} />
      </Screen>
    );
  }
  const { person } = reading;
  const on = isDateModeOn(date, now);
  const safety = date.safety ?? { checkIn: false };
  const shown = [...topics.slice(topicsShift % Math.max(1, topics.length)), ...topics].slice(0, 3);

  const turnOn = async () => {
    const allowed = await requestNotificationPermission();
    updateDate(date.id, { safety: startDateMode(date, new Date()) });
    haptics.success();
    if (!allowed) return toast.info(t('live.noNotifications'));
    toast.success(t('live.started'));
    if (!exactAlarmsAllowed()) {
      const ok = await confirm({ title: t('live.exactTitle'), message: t('live.exactBody'), confirmLabel: t('live.exactAllow') });
      if (ok) openExactAlarmSettings();
    }
  };

  const snooze = (ms: number) => {
    updateDate(date.id, { safety: snoozeCheckIn(safety, ms, new Date()) });
    haptics.success();
    toast.success(t('live.snoozed', { time: clock(new Date(Date.now() + ms).toISOString()) }));
  };

  const sos = async () => {
    setSosBusy(true);
    const pos = await currentPosition();
    const where = pos.ok ? t('live.sosWhere', { link: mapsLink(pos.lat, pos.lng) }) : date.place ? t('live.sosPlace', { place: date.place }) : '';
    const message = t('live.sosMessage', { name: person.name, where });
    setSosBusy(false);
    if (!pos.ok) toast.info(t(`live.position.${pos.reason}`));
    await textContact(contact, message);
  };

  const excuse = async () => {
    const allowed = await requestNotificationPermission();
    if (!allowed) return toast.error(t('live.excuseNeedsNotifications'));
    updateDate(date.id, { safety: { ...safety, excuseAt: new Date(Date.now() + EXCUSE_DELAY).toISOString() } });
    haptics.success();
    toast.success(t('live.excuseSet'));
  };

  const home = async () => {
    updateDate(date.id, { safety: endDateMode(safety, new Date()) });
    haptics.success();
    if (contact) await textContact(contact, t('safety.homeMessage'));
    toast.success(t('live.ended'));
    goBack(`/date/${date.id}`);
  };

  return (
    <Screen back onBack={() => goBack(`/date/${date.id}`)} keyboard title={t('live.title')} subtitle={t('live.subtitle', { name: person.name, place: atPlace(date.place) })} testID="screen-date-live">
      {!on ? (
        <Animated.View entering={FadeInDown.duration(300)} style={styles.gap}>
          <View style={styles.intro}>
            <Fil mood="alert" size={84} pose="peek" />
            <View style={styles.flex}>
              {(['live.intro1', 'live.intro2', 'live.intro3'] as const).map((k) => (
                <View key={k} style={styles.point}>
                  <Icon name="check" size={14} color="positive" />
                  <Text variant="small" color="textSecondary" style={styles.flex}>
                    {t(k)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
          <TrustedContactCard />
          {safety.homeAt ? (
            <Text variant="small" color="textSecondary" testID="live-was-ended">
              {t('live.wasEnded', { time: clock(safety.homeAt) })}
            </Text>
          ) : null}
          <Button testID="live-start" label={t('live.start')} icon="shield" size="lg" full onPress={() => void turnOn()} />
        </Animated.View>
      ) : (
        <>
          <Card glow={colors.positiveSoft}>
            <View style={styles.gap} testID="live-status">
              <View style={styles.head}>
                <View style={[styles.badge, { backgroundColor: colors.positiveSoft }]}>
                  <Icon name="shield" size={18} color="positive" />
                </View>
                <View style={styles.flex}>
                  <Text variant="bodyStrong">{t('live.on')}</Text>
                  <Text variant="small" color="textSecondary" testID="live-next">
                    {safety.checkInAt ? t('live.next', { time: clock(safety.checkInAt) }) : t('live.noNext')}
                  </Text>
                </View>
              </View>
              <Text variant="caption" color="textSecondary">
                {t('live.allGood')}
              </Text>
              {!exact ? (
                <View style={styles.exact} testID="live-exact-warning">
                  <Icon name="alert-triangle" size={16} color="warning" />
                  <Text variant="caption" color="textSecondary" style={styles.flex}>
                    {t('live.exactWarning')}
                  </Text>
                  <Button testID="live-exact" label={t('live.exactAllow')} size="sm" variant="secondary" onPress={() => void openExactAlarmSettings()} />
                </View>
              ) : null}
              <ChipRow scroll={false}>
                {SNOOZES.map((ms) => (
                  <Chip key={ms} testID={`live-snooze-${ms / 60000}`} label={t(SNOOZE_LABEL[ms] ?? 'live.snooze60')} icon="clock" onPress={() => snooze(ms)} />
                ))}
              </ChipRow>
            </View>
          </Card>

          <Section title={t('live.helpTitle')}>
            <Pressable testID="live-sos" onPress={sosBusy ? undefined : () => void sos()} accessibilityRole="button" accessibilityLabel={t('live.sos')} accessibilityHint={t('live.sosHint')} style={styles.sos}>
              <Icon name="alert-octagon" size={26} tint="#FFFFFF" />
              <View style={styles.flex}>
                <Text variant="heading" tint="#FFFFFF">
                  {sosBusy ? t('live.sosLocating') : t('live.sos')}
                </Text>
                <Text variant="caption" tint="rgba(255,255,255,0.85)">
                  {contact ? t('live.sosTo', { contact: contact.name }) : t('live.sosNoContact')}
                </Text>
              </View>
            </Pressable>
            <View style={styles.row}>
              {contact ? (
                <Button testID="live-call" label={t('live.call', { contact: contact.name })} icon="phone" variant="secondary" style={styles.flex} onPress={() => void callContact(contact)} />
              ) : null}
              <Button testID="live-emergency" label={t('live.emergency', { number: EMERGENCY })} icon="phone-call" variant="danger" style={styles.flex} onPress={() => void Linking.openURL(`tel:${EMERGENCY}`)} />
            </View>
            <TrustedContactCard />
          </Section>

          <Section title={t('live.excuseTitle')}>
            <View style={styles.tool}>
              <Text variant="small" color="textSecondary">
                {t('live.excuseBody', { contact: contact?.name ?? t('notif.excuse.from') })}
              </Text>
              <Button testID="live-excuse" label={safety.excuseAt && new Date(safety.excuseAt).getTime() > now.getTime() ? t('live.excuseSoon') : t('live.excuse')} icon="bell" variant="secondary" size="sm" onPress={() => void excuse()} />
            </View>
          </Section>

          <Section title={t('live.topicsTitle')} action={topics.length > 3 ? { label: t('live.topicsMore'), onPress: () => setTopicsShift((n) => n + 3) } : undefined}>
            <View style={styles.gapSm} testID="live-topics">
              {shown.map((topic) => (
                <View key={topic.id} style={styles.topic}>
                  <Text variant="smallStrong">{topic.label}</Text>
                  <Text variant="small" color="textSecondary">
                    {t(`rescue.q.${topic.id}` as Key)}
                  </Text>
                  {topic.quote ? (
                    <Text variant="caption" color="textTertiary" numberOfLines={2}>
                      {t('live.theySaid', { name: person.name, quote: topic.quote })}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          </Section>

          <Button testID="live-home" label={t('live.home')} icon="home" size="lg" full onPress={() => void home()} />
          <Text variant="caption" color="textTertiary" align="center">
            {t('live.privacy')}
          </Text>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  exact: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.sm, borderRadius: radius.md, backgroundColor: colors.surface },
  flex: { flex: 1 },
  gap: { gap: space.md },
  gapSm: { gap: space.sm },
  intro: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  point: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, marginBottom: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  badge: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  sos: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.negative },
  row: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  tool: { gap: space.sm, alignItems: 'flex-start' },
  topic: { gap: 2, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
});
