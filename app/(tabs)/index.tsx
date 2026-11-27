import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { space } from '@/design/layout';
import { Fil } from '@/fil/Fil';
import { FilBubble } from '@/fil/FilBubble';
import { WeekRing } from '@/features/goals/WeekRing';
import { ActionHub, NeedsYouList, NextDateCard } from '@/features/home/HomeParts';
import { useBrief, useWeekGoals } from '@/hooks/useReadings';
import { addSamplePerson } from '@/state/actions';
import { useProfileStore } from '@/state/profileStore';
import { longDate } from '@/utils/time';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';

export default function Home(): React.ReactElement {
  const { brief, presence, readings, now } = useBrief();
  const week = useWeekGoals();
  const name = useProfileStore((s) => s.profile.name);
  const people = useMemo(() => new Map(readings.map((r) => [r.person.id, r.person])), [readings]);
  const active = readings.filter((r) => !r.person.archived);

  return (
    <Screen
      tab
      navTitle={t('home.nav')}
      testID="screen-home"
      actions={<IconButton icon="bar-chart-2" label={t('home.insights')} variant="filled" onPress={() => router.push('/insights')} />}
    >
      <View style={styles.hello}>
        <View style={styles.helloText}>
          <Text variant="metadata" color="textTertiary">
            {longDate(now.toISOString())}
          </Text>
          <Text variant="hero" accessibilityRole="header">
            {brief.greeting}
            {name ? `,\n${name}` : ''}
          </Text>
        </View>
        <WeekRing week={week} />
      </View>

      <Animated.View entering={FadeInDown.duration(420)} style={styles.filRow}>
        <Fil mood={presence.mood} size={96} onPress={() => router.push('/(tabs)/fil')} />
        <View style={styles.bubble}>
          <FilBubble text={presence.line} />
        </View>
      </Animated.View>

      {brief.nextDate ? <NextDateCard date={brief.nextDate.date} person={brief.nextDate.person} label={brief.nextDate.label} /> : null}
      {active.length > 0 && brief.items.length > 0 ? (
        <Section title={brief.headline} action={{ label: t('home.dailyBrief'), onPress: () => router.push('/brief') }}>
          <NeedsYouList items={brief.items} people={people} />
        </Section>
      ) : null}

      <Section title={t('home.tools')}>
        <ActionHub />
        {active.length === 0 ? (
          <View style={styles.start} testID="home-empty">
            <Button label={t('home.manual')} icon="user-plus" variant="ghost" size="sm" onPress={() => router.push('/person/new')} />
            <Button
              label={t('home.empty.example')}
              icon="eye"
              variant="ghost"
              size="sm"
              onPress={() => {
                const id = addSamplePerson();
                router.push({ pathname: '/person/[id]', params: { id } });
              }}
            />
          </View>
        ) : null}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hello: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingTop: space.sm },
  helloText: { flex: 1, gap: space.xs },
  filRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: -space.md },
  bubble: { flex: 1 },
  start: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.xs },
});
