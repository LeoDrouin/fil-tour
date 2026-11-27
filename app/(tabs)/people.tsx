import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { colors, toneColor, type Tone } from '@/design/colors';
import { radius, space } from '@/design/layout';
import type { PersonReading } from '@/domain/reading';
import type { StageId } from '@/domain/types';
import { EmptyState } from '@/fil/States';
import { PersonRow } from '@/features/people/PersonRow';
import { useReadings } from '@/hooks/useReadings';
import { addSamplePerson } from '@/state/actions';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { t, tn, type Key } from '@/i18n';

type Filter = 'turn' | 'warm' | 'dates';

const yourTurn = (r: PersonReading) => r.signals.whoseTurn === 'me' && r.signals.count > 0;

const TILES: { value: Filter; label: Key; tone: Tone; test: (r: PersonReading) => boolean }[] = [
  { value: 'turn', label: 'people.tile.turn', tone: 'accent', test: yourTurn },
  { value: 'warm', label: 'people.tile.warm', tone: 'primary', test: (r) => r.stage === 'warming' },
  { value: 'dates', label: 'people.tile.dates', tone: 'secondary', test: (r) => r.stage === 'date_planned' || r.stage === 'dating' },
];

/** Stages grouped the way you think about them, most advanced first. */
const GROUPS: { label: Key; stages: StageId[] }[] = [
  { label: 'people.group.dates', stages: ['date_planned', 'dating'] },
  { label: 'people.group.warm', stages: ['warming'] },
  { label: 'people.group.talking', stages: ['talking', 'new'] },
  { label: 'people.group.cooling', stages: ['cooling', 'quiet'] },
];

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Search appears once the list is long enough to need it. */
const SEARCH_FROM = 5;

function PeopleCard({ readings, now }: { readings: PersonReading[]; now: Date }): React.ReactElement {
  return (
    <View style={styles.stack}>
      {readings.map((r) => (
        <PersonRow key={r.person.id} reading={r} now={now} />
      ))}
    </View>
  );
}

export default function People(): React.ReactElement {
  const { readings, now } = useReadings();
  const [filter, setFilter] = useState<Filter | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [query, setQuery] = useState('');

  const active = useMemo(() => readings.filter((r) => !r.person.archived).sort((a, b) => b.move.urgency - a.move.urgency), [readings]);
  const archived = readings.filter((r) => r.person.archived);
  const waiting = active.filter(yourTurn).length;

  // Case and accents don't matter: "ines" finds Inès.
  const q = fold(query.trim());
  const matches = (r: PersonReading) => !q || fold(r.person.name).includes(q) || r.person.memories.some((m) => fold(m.text).includes(q));
  const tile = TILES.find((x) => x.value === filter);
  const filtered = active.filter((r) => matches(r) && (!tile || tile.test(r)));

  const add = <IconButton icon="plus" label={t('people.add')} variant="filled" onPress={() => router.push('/person/new')} testID="people-add" />;

  if (readings.length === 0) {
    return (
      <Screen tab title={t('people.title')} actions={add} testID="screen-people">
        <EmptyState
          title={t('people.empty.title')}
          body={t('people.empty.body')}
          action={{ label: t('home.empty.add'), icon: 'plus', onPress: () => router.push('/person/new') }}
          secondary={{ label: t('home.empty.example'), onPress: () => addSamplePerson() }}
        />
      </Screen>
    );
  }

  const subtitle = tn('people.count_one', 'people.count_other', active.length) + (waiting ? tn('people.waiting_one', 'people.waiting_other', waiting) : '');

  return (
    <Screen tab title={t('people.title')} subtitle={subtitle} actions={add} testID="screen-people">
      <View style={styles.tiles} accessibilityRole="tablist" accessibilityLabel={t('people.tilesA11y')}>
        {TILES.map((x) => {
          const count = active.filter(x.test).length;
          const selected = filter === x.value;
          const c = toneColor[x.tone];
          return (
            <Pressable
              key={x.value}
              testID={`people-tile-${x.value}`}
              haptic="selection"
              onPress={() => setFilter(selected ? null : x.value)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={t('people.tileA11y', { label: t(x.label), count })}
              style={[styles.tile, selected && { backgroundColor: c.bg, borderColor: c.fg }]}
            >
              <Text variant="number" tint={count ? c.fg : colors.textTertiary}>
                {count}
              </Text>
              <Text variant="caption" color={selected ? 'textPrimary' : 'textSecondary'} numberOfLines={2}>
                {t(x.label)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {readings.length >= SEARCH_FROM ? (
        <TextField placeholder={t('people.search')} value={query} onChangeText={setQuery} returnKeyType="search" accessibilityLabel={t('people.searchA11y')} />
      ) : null}

      <Animated.View key={`${filter ?? 'all'}-${q ? 'q' : ''}`} entering={FadeIn.duration(200)} style={styles.groups}>
        {tile || q ? (
          <Section title={tile ? t(tile.label) : undefined} action={tile ? { label: t('people.showAll'), onPress: () => setFilter(null) } : undefined}>
            {filtered.length ? (
              <PeopleCard readings={filtered} now={now} />
            ) : (
              <Text variant="body" color="textSecondary" align="center" style={styles.none}>
                {t('people.none')}
              </Text>
            )}
          </Section>
        ) : active.length === 0 ? (
          <Text variant="body" color="textSecondary" align="center" style={styles.none} testID="people-all-archived">
            {t('people.allArchived')}
          </Text>
        ) : (
          GROUPS.map((g) => {
            const inGroup = filtered.filter((r) => g.stages.includes(r.stage));
            if (!inGroup.length) return null;
            return (
              <Section key={g.label} title={`${t(g.label)} · ${inGroup.length}`}>
                <PeopleCard readings={inGroup} now={now} />
              </Section>
            );
          })
        )}

        {archived.length ? (
          <View style={styles.archived}>
            <Button
              label={showArchived ? t('people.hideArchived') : t('people.showArchived', { count: archived.length })}
              icon="archive"
              variant="ghost"
              size="sm"
              onPress={() => setShowArchived(!showArchived)}
            />
            {showArchived ? <PeopleCard readings={archived} now={now} /> : null}
          </View>
        ) : null}
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: space.sm },
  tile: {
    flex: 1,
    gap: 2,
    minHeight: 84,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  groups: { gap: space.xxl },
  stack: { gap: space.md },
  archived: { gap: space.md, alignItems: 'stretch' },
  none: { paddingVertical: space.x3 },
});
