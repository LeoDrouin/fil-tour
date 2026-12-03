import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { stagger } from '@/design/motion';
import { byDateAsc, isUpcomingDate, needsDebrief } from '@/domain/dateWindow';
import { EmptyState } from '@/fil/States';
import { VerdictBadge } from '@/features/radar/RadarParts';
import { useRanking, useReadings } from '@/hooks/useReadings';
import { useDatesStore } from '@/state/datesStore';
import { clock, longDate } from '@/utils/time';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Icon, type IconName } from '@/ui/Icon';
import { Bar } from '@/ui/Meter';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { t, tn, type Key } from '@/i18n';

const SHOWN = 8;

interface Tool {
  key: string;
  icon: IconName;
  title: Key;
  body: Key;
  tint: string;
  href: Href;
}

const TOOLS: Tool[] = [
  { key: 'decode', icon: 'search', title: 'radar.tool.decode', body: 'radar.tool.decodeBody', tint: colors.primary, href: '/decode' },
  { key: 'practice', icon: 'play-circle', title: 'radar.tool.practice', body: 'radar.tool.practiceBody', tint: colors.accent, href: '/practice' },
  { key: 'wrapped', icon: 'gift', title: 'radar.tool.wrapped', body: 'radar.tool.wrappedBody', tint: colors.gold, href: '/wrapped' },
];

const scoreColor = (v: number | null) => (v === null ? colors.textTertiary : v >= 60 ? colors.positive : v >= 40 ? colors.primary : colors.warning);

/** The dates, one tap away: what's next, and what's waiting for a debrief. */
function DatesShortcut({ now }: { now: Date }): React.ReactElement {
  const dates = useDatesStore((s) => s.dates);
  const { readings } = useReadings();
  const people = new Map(readings.map((r) => [r.person.id, r.person]));
  const visible = dates.filter((d) => people.has(d.personId));
  const upcoming = visible.filter((d) => isUpcomingDate(d, now)).sort(byDateAsc);
  const awaiting = visible.filter((d) => needsDebrief(d, now)).length;
  const next = upcoming[0];
  const nextPerson = next ? people.get(next.personId) : undefined;
  const line = next && nextPerson ? t('radar.dates.next', { when: `${longDate(next.at)} · ${clock(next.at)}`, name: nextPerson.name }) : t('radar.dates.none');
  return (
    <Pressable testID="radar-dates" depth="subtle" onPress={() => router.push('/dates')} accessibilityRole="button" accessibilityLabel={`${t('radar.dates.title')}. ${line}`} style={styles.dates}>
      <View style={styles.datesIcon}>
        <Icon name="calendar" size={20} color="secondary" />
      </View>
      <View style={styles.flex}>
        <Text variant="subheading">{t('radar.dates.title')}</Text>
        <Text variant="small" color="textSecondary" numberOfLines={2}>
          {line}
        </Text>
        <View style={styles.datesBadges}>
          {upcoming.length > 1 ? <Badge label={tn('radar.dates.upcoming.one', 'radar.dates.upcoming.other', upcoming.length)} tone="secondary" dot={false} /> : null}
          {awaiting ? <Badge label={tn('radar.dates.debrief.one', 'radar.dates.debrief.other', awaiting)} tone="accent" /> : null}
        </View>
      </View>
      <Icon name="chevron-right" size={18} color="textTertiary" />
    </Pressable>
  );
}

export default function RadarTab(): React.ReactElement {
  const { ranked, alerts, now } = useRanking();
  const [all, setAll] = useState(false);
  const shown = all ? ranked : ranked.slice(0, SHOWN);

  return (
    <Screen tab title={t('radar.title')} subtitle={t('radar.subtitle')} testID="screen-radar">
      <DatesShortcut now={now} />

      {ranked.length === 0 ? (
        <EmptyState
          mood="curious"
          title={t('radar.empty.title')}
          body={t('radar.empty.body')}
          action={{ label: t('home.hero.title'), icon: 'image', onPress: () => router.push({ pathname: '/import', params: { mode: 'screenshot' } }) }}
          secondary={{ label: t('home.manual'), onPress: () => router.push('/person/new') }}
          testID="radar-empty"
        />
      ) : (
        <Section title={t('radar.rank.title')}>
          <Text variant="small" color="textSecondary">
            {t('radar.rank.hint')}
          </Text>
          <View style={styles.rank}>
            {shown.map(({ reading, radar }, i) => {
              const p = reading.person;
              const color = scoreColor(radar.score);
              return (
                <Animated.View key={p.id} entering={FadeInDown.delay(Math.min(i, 6) * stagger).duration(300)}>
                  <Pressable
                    testID={`rank-${p.name}`}
                    depth="subtle"
                    onPress={() => router.push({ pathname: '/person/[id]/radar', params: { id: p.id } })}
                    accessibilityRole="button"
                    accessibilityLabel={t('radar.rank.a11y', { rank: i + 1, name: p.name, verdict: radar.friendzone.title, score: radar.score === null ? t('radar.rank.tooEarly') : t('reading.outOf', { value: radar.score }) })}
                    style={styles.rankRow}
                  >
                    <Text variant="subheading" color="textTertiary" style={styles.rankNo}>
                      {i + 1}
                    </Text>
                    <Avatar name={p.name} photoUri={p.photoUri} hue={p.hue} size={44} />
                    <View style={styles.flex}>
                      <View style={styles.nameRow}>
                        <Text variant="bodyStrong" numberOfLines={1} style={styles.shrink}>
                          {p.name}
                        </Text>
                        <VerdictBadge verdict={radar.friendzone.verdict} />
                      </View>
                      {radar.score !== null ? <Bar value={radar.score} color={color} height={5} /> : (
                        <Text variant="caption" color="textTertiary">
                          {t('radar.rank.tooEarly')}
                        </Text>
                      )}
                    </View>
                    <Text variant="subheading" tint={color} style={styles.score}>
                      {radar.score === null ? '—' : radar.score}
                    </Text>
                    <Icon name="chevron-right" size={16} color="textTertiary" />
                  </Pressable>
                </Animated.View>
              );
            })}
          </View>
          {ranked.length > SHOWN ? (
            <Button testID="radar-rank-more" label={all ? t('radar.rank.less') : t('radar.rank.all', { count: ranked.length })} variant="ghost" size="sm" icon={all ? 'chevron-up' : 'chevron-down'} onPress={() => setAll((v) => !v)} />
          ) : null}
        </Section>
      )}

      {alerts.length > 0 ? (
        <Section title={t('radar.alerts.title')}>
          <View style={styles.rank}>
            {alerts.slice(0, 4).map(({ reading, flag }, i) => (
              <Pressable
                key={`${reading.person.id}-${flag.id}`}
                testID={`radar-alert-${i}`}
                depth="subtle"
                onPress={() => router.push({ pathname: '/person/[id]/radar', params: { id: reading.person.id } })}
                accessibilityRole="button"
                accessibilityLabel={`${reading.person.name}: ${flag.title}`}
                style={[styles.alert, { borderLeftColor: flag.id === 'money' || flag.id === 'pressure' ? colors.negative : colors.warning }]}
              >
                <Avatar name={reading.person.name} photoUri={reading.person.photoUri} hue={reading.person.hue} size={32} />
                <View style={styles.flex}>
                  <Text variant="smallStrong" numberOfLines={1}>
                    {reading.person.name} · {flag.title}
                  </Text>
                  <Text variant="caption" color="textSecondary" numberOfLines={2}>
                    {flag.detail}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        </Section>
      ) : null}

      <Section title={t('radar.tools.title')}>
        <View style={styles.tools}>
          {TOOLS.map((tool) => (
            <Pressable key={tool.key} testID={`radar-tool-${tool.key}`} depth="subtle" onPress={() => router.push(tool.href)} accessibilityRole="button" accessibilityLabel={`${t(tool.title)}. ${t(tool.body)}`} style={styles.tool}>
              <View style={[styles.toolIcon, { backgroundColor: `${tool.tint}22` }]}>
                <Icon name={tool.icon} size={19} tint={tool.tint} />
              </View>
              <View style={styles.flex}>
                <Text variant="bodyStrong">{t(tool.title)}</Text>
                <Text variant="small" color="textSecondary">
                  {t(tool.body)}
                </Text>
              </View>
              <Icon name="chevron-right" size={16} color="textTertiary" />
            </Pressable>
          ))}
        </View>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  dates: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,181,156,0.25)',
  },
  datesIcon: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.secondarySoft, alignItems: 'center', justifyContent: 'center' },
  datesBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.xs },
  rank: { gap: space.sm },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  rankNo: { width: 20, textAlign: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: 6, flexWrap: 'wrap' },
  score: { minWidth: 30, textAlign: 'right' },
  alert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderLeftWidth: 3,
  },
  tools: { gap: space.sm },
  tool: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  toolIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
