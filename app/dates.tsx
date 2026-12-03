import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { byDateAsc, dateCountdown, isUpcomingDate, needsDebrief } from '@/domain/dateWindow';
import { EmptyState } from '@/fil/States';
import { DateCard, PastDateRow } from '@/features/dates/DateCard';
import { DateTicket } from '@/features/dates/DateTicket';
import { useReadings } from '@/hooks/useReadings';
import { useDatesStore } from '@/state/datesStore';
import { clock, longDate } from '@/utils/time';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Divider, Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';
import { goBack } from '@/utils/nav';

export default function Dates(): React.ReactElement {
  const dates = useDatesStore((s) => s.dates);
  const [showPast, setShowPast] = useState(false);
  const { readings, now } = useReadings();
  const people = new Map(readings.map((r) => [r.person.id, r.person]));
  const visible = dates.filter((d) => people.has(d.personId));
  const upcoming = visible.filter((d) => isUpcomingDate(d, now)).sort(byDateAsc);
  const awaiting = visible.filter((d) => needsDebrief(d, now)).sort(byDateAsc);
  const past = visible.filter((d) => d.status !== 'planned').sort((a, b) => byDateAsc(b, a));
  const opportunities = readings.filter((r) => r.move.action === 'suggest_date' && !r.person.archived);
  const [next, ...later] = upcoming;
  const nextPerson = next ? people.get(next.personId) : undefined;

  const add = <IconButton icon="plus" label={t('dates.plan')} variant="filled" onPress={() => router.push('/date/plan')} testID="dates-add" />;

  return (
    <Screen back onBack={() => goBack('/radar')} title={t('dates.title')} subtitle={upcoming.length ? t('dates.subtitle', { count: upcoming.length }) : undefined} actions={add} testID="screen-dates">
      {next && nextPerson ? (
        <Animated.View entering={FadeInDown.duration(360)}>
          <Pressable
            testID={`date-card-${nextPerson.name}`}
            depth="subtle"
            onPress={() => router.push({ pathname: '/date/[id]', params: { id: next.id } })}
            accessibilityLabel={t('dateCard.a11y', { name: nextPerson.name, date: longDate(next.at), time: clock(next.at), details: [next.activity, next.place].filter(Boolean).join(' · ') })}
          >
            <DateTicket
              person={nextPerson}
              eyebrow={t('dates.next')}
              title={dateCountdown(next, now)}
              subtitle={`${longDate(next.at)} · ${clock(next.at)} · ${nextPerson.name}`}
              activity={next.activity || t('date.activityTbd')}
              place={next.place || t('date.placeTbd')}
            />
          </Pressable>
        </Animated.View>
      ) : null}

      {awaiting.length > 0 ? (
        <Section title={t('dates.howDidItGo')}>
          {awaiting.map((d) => (
            <DateCard key={d.id} date={d} person={people.get(d.personId)} now={now} />
          ))}
        </Section>
      ) : null}

      {later.length > 0 ? (
        <Section title={t('dates.comingUp')}>
          {later.map((d) => (
            <DateCard key={d.id} date={d} person={people.get(d.personId)} now={now} />
          ))}
        </Section>
      ) : null}

      {opportunities.length > 0 ? (
        <Section title={t('dates.goodMoment')}>
          {opportunities.map((r) => (
            <View key={r.person.id} style={styles.opp}>
              <View style={styles.oppHead}>
                <Avatar name={r.person.name} photoUri={r.person.photoUri} hue={r.person.hue} size={48} ring={colors.accent} />
                <View style={styles.flex}>
                  <Text variant="subheading">{t('dates.engaged', { name: r.person.name })}</Text>
                  <Text variant="small" color="textSecondary">{t('dates.engagedBody')}</Text>
                </View>
              </View>
              <View style={styles.oppActions}>
                <Button label={t('dates.askOut')} size="sm" icon="edit-3" style={styles.flex} onPress={() => router.push({ pathname: '/reply', params: { personId: r.person.id, purpose: 'ask_out' } })} />
                <Button label={t('dates.planIt')} size="sm" icon="calendar" variant="secondary" style={styles.flex} onPress={() => router.push({ pathname: '/date/plan', params: { personId: r.person.id } })} />
              </View>
            </View>
          ))}
        </Section>
      ) : null}

      {!next && awaiting.length === 0 ? (
        <EmptyState
          mood={opportunities.length ? 'excited' : 'curious'}
          title={t('dates.empty.title')}
          body={t('dates.empty.body')}
          action={{ label: t('dates.plan'), icon: 'calendar', onPress: () => router.push('/date/plan') }}
        />
      ) : null}

      {past.length > 0 ? (
        <View style={styles.past}>
          {/* Past and cancelled dates stay folded so the page leads with what's ahead. */}
          <Pressable
            testID="dates-past-toggle"
            depth="subtle"
            onPress={() => setShowPast((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showPast }}
            accessibilityLabel={`${t('dates.past')} · ${past.length}`}
            style={styles.pastToggle}
          >
            <View style={styles.pastIcon}>
              <Icon name="clock" size={16} color="textSecondary" />
            </View>
            <Text variant="bodyStrong" style={styles.flex}>
              {t('dates.past')} · {past.length}
            </Text>
            <Icon name={showPast ? 'chevron-up' : 'chevron-down'} size={18} color="textTertiary" />
          </Pressable>
          {showPast ? (
            <Animated.View entering={FadeInDown.duration(220)}>
              <Card padded={false}>
                {past.map((d, i) => (
                  <View key={d.id}>
                    {i > 0 ? <Divider inset={space.lg + 40 + space.md} /> : null}
                    <PastDateRow date={d} person={people.get(d.personId)} />
                  </View>
                ))}
              </Card>
            </Animated.View>
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  opp: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,143,184,0.25)',
  },
  oppHead: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  oppActions: { flexDirection: 'row', gap: space.sm },
  past: { gap: space.md },
  pastToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  pastIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
});
