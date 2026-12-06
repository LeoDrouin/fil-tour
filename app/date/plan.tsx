import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { useDesktop } from '@/design/responsive';
import { ErrorState } from '@/fil/States';
import { FilBubble } from '@/fil/FilBubble';
import { FilThinking, PHRASES } from '@/fil/FilThinking';
import { DateTicket } from '@/features/dates/DateTicket';
import { DayTimePicker } from '@/features/dates/DayTimePicker';
import { SuggestionDeck } from '@/features/replies/SuggestionDeck';
import { useAITask } from '@/hooks/useAITask';
import { useConfirmDiscard } from '@/hooks/useConfirmDiscard';
import { useReadings } from '@/hooks/useReadings';
import { haptics } from '@/services/haptics';
import { personContext, styleContext, transcriptOf } from '@/state/actions';
import { useDatesStore } from '@/state/datesStore';
import { useHistoryStore } from '@/state/historyStore';
import { useProfileStore } from '@/state/profileStore';
import { toast } from '@/state/toastStore';
import { clock, longDate } from '@/utils/time';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Chip, ChipRow } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { RevealOnShow } from '@/ui/RevealOnShow';
import { Screen } from '@/ui/Screen';
import { Segmented } from '@/ui/Segmented';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { goBack } from '@/utils/nav';
import { t, type Key } from '@/i18n';

const VIBES: Key[] = ['plan.vibe.chill', 'plan.vibe.food', 'plan.vibe.active', 'plan.vibe.cultural', 'plan.vibe.adventurous', 'plan.vibe.romantic'];

/** One-tap plans; the emoji keeps the grid easy to scan. */
const KINDS: { emoji: string; label: Key }[] = [
  { emoji: '☕', label: 'plan.kind.coffee' },
  { emoji: '🍷', label: 'plan.kind.drinks' },
  { emoji: '🍽️', label: 'plan.kind.dinner' },
  { emoji: '🎬', label: 'plan.kind.movie' },
  { emoji: '🎨', label: 'plan.kind.expo' },
  { emoji: '🌳', label: 'plan.kind.walk' },
  { emoji: '🎳', label: 'plan.kind.activity' },
  { emoji: '🎶', label: 'plan.kind.concert' },
];

function defaultWhen(now: Date): Date {
  const d = new Date(now);
  d.setDate(d.getDate() + 2);
  d.setHours(19, 30, 0, 0);
  return d;
}

/** A numbered step title, so the page reads top to bottom. */
function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }): React.ReactElement {
  return (
    <View style={styles.step}>
      <View style={styles.stepHead}>
        <View style={styles.stepNum}>
          <Text variant="label" tint={colors.textInverse}>
            {n}
          </Text>
        </View>
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}

export default function PlanDate(): React.ReactElement {
  const params = useLocalSearchParams<{ personId?: string; dateId?: string }>();
  const desktop = useDesktop();
  const { readings, now } = useReadings();
  const existing = useDatesStore((s) => s.dates.find((d) => d.id === params.dateId));
  const addDate = useDatesStore((s) => s.addDate);
  const updateDate = useDatesStore((s) => s.updateDate);
  const profile = useProfileStore((s) => s.profile);
  const log = useHistoryStore((s) => s.log);
  const active = readings.filter((r) => !r.person.archived);

  const [personId, setPersonId] = useState<string | null>(existing?.personId ?? params.personId ?? active[0]?.person.id ?? null);
  const [when, setWhen] = useState<Date>(() => (existing ? new Date(existing.at) : defaultWhen(now)));
  const [activity, setActivity] = useState(existing?.activity ?? '');
  const [place, setPlace] = useState(existing?.place ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [ideasOpen, setIdeasOpen] = useState(false);
  const [city, setCity] = useState('');
  const [vibe, setVibe] = useState<Key>('plan.vibe.food');
  const [budget, setBudget] = useState<'low' | 'medium' | 'high'>('medium');
  const ideas = useAITask('dateIdeas');
  const reading = useMemo(() => readings.find((r) => r.person.id === personId) ?? null, [readings, personId]);
  // When the picked idea is meant to happen (e.g. "Sunday morning"), so the day can follow.
  const [ideaWhen, setIdeaWhen] = useState<string | null>(null);

  // Anything filled in, or ideas Fil found: closing (x, swipe, Android back) asks first.
  const [initial] = useState(() => ({ personId, when: when.getTime(), activity, place, notes }));
  const dirty =
    personId !== initial.personId ||
    when.getTime() !== initial.when ||
    activity.trim() !== initial.activity.trim() ||
    place.trim() !== initial.place.trim() ||
    notes.trim() !== initial.notes.trim() ||
    ideas.status === 'success';
  const allowLeave = useConfirmDiscard(dirty);

  const getIdeas = async () => {
    if (!reading) return;
    const out = await ideas.run({
      task: 'dateIdeas',
      person: personContext(reading.person, reading.stage),
      transcript: transcriptOf(reading.person, 30),
      city: city.trim(),
      vibe: t(vibe),
      budget,
      style: styleContext(profile),
    });
    if (out) log({ kind: 'date', title: t('log.dateIdeas', { name: reading.person.name }), personId: reading.person.id, texts: [out.askMessage, ...out.ideas.map((i) => i.title)] });
  };

  const save = () => {
    // The person may have been deleted while this screen was open: a date for
    // them would be saved but never shown anywhere.
    if (!personId || !reading) {
      toast.error(t('plan.chooseWho'));
      return;
    }
    const input = { at: when.toISOString(), activity: activity.trim(), place: place.trim(), notes: notes.trim() };
    // A new date is in the future; editing an old one (to fix its time) stays possible.
    if (!existing && when.getTime() <= Date.now()) {
      toast.error(t('plan.pastTime'));
      return;
    }
    allowLeave();
    if (existing) {
      updateDate(existing.id, input);
      toast.success(t('plan.updated'));
      haptics.success();
      goBack({ pathname: '/date/[id]', params: { id: existing.id } });
      return;
    }
    const id = addDate({ personId, ...input });
    haptics.success();
    toast.success(t('plan.planned'));
    router.replace({ pathname: '/date/[id]', params: { id } });
  };

  if (active.length === 0) {
    return (
      <Screen close title={t('plan.title')} testID="screen-plan-date">
        <Text variant="body" color="textSecondary">{t('plan.needPerson')}</Text>
        <Button label={t('plan.addSomeone')} icon="user-plus" onPress={() => router.replace('/person/new')} full />
      </Screen>
    );
  }

  const person = reading?.person;
  // Also offered when the chosen person is gone (deleted meanwhile), even with one left.
  const chooseWho = !existing && (active.length > 1 || !person);
  let n = 0;

  return (
    <Screen
      close
      keyboard
      title={existing ? t('plan.editTitle') : t('plan.title')}
      testID="screen-plan-date"
      footer={<Button testID="date-save" label={existing ? t('plan.saveChanges') : t('plan.save')} icon="check" size="lg" full onPress={save} />}
    >
      {person ? (
        <Animated.View entering={FadeInDown.duration(320)}>
          <DateTicket
            person={person}
            eyebrow={t('plan.preview')}
            title={longDate(when.toISOString())}
            subtitle={`${clock(when.toISOString())} · ${t('plan.with')} ${person.name}`}
            activity={activity.trim() || t('plan.tbd')}
            place={place.trim() || t('plan.placeTbd')}
          />
        </Animated.View>
      ) : null}

      {chooseWho ? (
        <Step n={++n} title={t('plan.step.with')}>
          <ScrollView horizontal={!desktop} showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.people, desktop && styles.peopleWrap]} style={desktop ? null : styles.bleed}>
            {active.map((r) => {
              const selected = personId === r.person.id;
              return (
                <Pressable
                  key={r.person.id}
                  haptic="selection"
                  onPress={() => {
                    setPersonId(r.person.id);
                    ideas.reset();
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={r.person.name}
                  style={styles.who}
                >
                  <Avatar name={r.person.name} photoUri={r.person.photoUri} hue={r.person.hue} size={56} ring={selected ? colors.accent : undefined} />
                  <Text variant="label" color={selected ? 'textPrimary' : 'textTertiary'} numberOfLines={1}>
                    {r.person.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </Step>
      ) : null}

      <Step n={++n} title={t('plan.step.when')}>
        <DayTimePicker value={when} onChange={setWhen} now={now} />
        {ideaWhen && activity ? (
          <View style={styles.ideaWhen} testID="date-idea-when">
            <Icon name="info" size={14} color="secondary" />
            <Text variant="caption" color="textSecondary" style={styles.flex}>
              {t('plan.ideaWhen', { when: ideaWhen })}
            </Text>
          </View>
        ) : null}
      </Step>

      <Step n={++n} title={t('plan.step.plan')}>
        <View style={styles.kinds} accessibilityLabel={t('plan.kinds')}>
          {KINDS.map((k) => {
            const label = t(k.label);
            const selected = activity === label;
            return (
              <Pressable key={k.label} haptic="selection" onPress={() => setActivity(selected ? '' : label)} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={label} style={[styles.kind, selected && styles.kindOn]}>
                <Text style={styles.emoji}>{k.emoji}</Text>
                <Text variant="caption" color={selected ? 'textPrimary' : 'textSecondary'} numberOfLines={1}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <TextField testID="date-activity" label={t('plan.what')} placeholder={t('plan.whatPlaceholder')} value={activity} onChangeText={setActivity} maxLength={120} />
        <TextField testID="date-place" label={t('plan.where')} placeholder={t('plan.wherePlaceholder')} value={place} onChangeText={setPlace} maxLength={120} />

        {reading && !existing ? (
          ideasOpen ? (
            <Animated.View entering={FadeIn.duration(200)} style={styles.ideasCard}>
              <View style={styles.ideasHead}>
                <Icon name="zap" size={16} color="primary" />
                <Text variant="small" color="textSecondary" style={styles.flex}>
                  {t('plan.ideasHint', { name: reading.person.name })}
                </Text>
              </View>
              <TextField placeholder={t('plan.city')} value={city} onChangeText={setCity} maxLength={80} accessibilityLabel={t('plan.cityA11y')} />
              <ChipRow scroll={false}>
                {VIBES.map((v) => (
                  <Chip key={v} label={t(v)} selected={vibe === v} onPress={() => setVibe(v)} accent={colors.secondary} />
                ))}
              </ChipRow>
              <Segmented accessibilityLabel={t('plan.budget')} value={budget} onChange={setBudget} options={[{ value: 'low', label: t('plan.budget.low') }, { value: 'medium', label: t('plan.budget.medium') }, { value: 'high', label: t('plan.budget.high') }]} />
              <Button testID="date-ideas" label={ideas.data ? t('plan.moreIdeas') : t('plan.ideasFor', { name: reading.person.name })} icon="zap" onPress={getIdeas} loading={ideas.status === 'loading'} full />
              <Button label={t('plan.ideasClose')} variant="ghost" size="sm" onPress={() => setIdeasOpen(false)} />
            </Animated.View>
          ) : (
            <Pressable testID="date-ideas-open" onPress={() => setIdeasOpen(true)} accessibilityLabel={t('plan.ideasCta')} style={styles.ideasCta}>
              <View style={styles.ideasIcon}>
                <Icon name="zap" size={18} color="primary" />
              </View>
              <View style={styles.flex}>
                <Text variant="bodyStrong" color="primary">
                  {t('plan.ideasCta')}
                </Text>
                <Text variant="caption" color="textTertiary">
                  {t('plan.ideasHint', { name: reading.person.name })}
                </Text>
              </View>
              <Icon name="chevron-right" size={18} color="primary" />
            </Pressable>
          )
        ) : null}

        {ideas.status === 'loading' ? <FilThinking phrases={PHRASES.dates} compact skeleton={false} /> : null}
        {ideas.status === 'error' && ideas.error ? <ErrorState error={ideas.error} onRetry={ideas.retry} /> : null}
        {ideas.data && ideas.status === 'success' && reading ? (
          <RevealOnShow key={ideas.data.askMessage}>
          <Animated.View entering={FadeIn} style={styles.ideas}>
            <FilBubble text={ideas.data.timingAdvice} tail="none" />
            {ideas.data.ideas.map((idea) => {
              const selected = activity === idea.title;
              return (
                <Pressable
                  key={idea.title}
                  depth="subtle"
                  onPress={() => {
                    setActivity(idea.title);
                    setPlace(idea.where);
                    // The idea may be for another moment than the one picked above: say so.
                    setIdeaWhen(idea.when.trim() || null);
                    if (idea.when.trim()) toast.info(t('plan.ideaPicked', { when: idea.when.trim() }));
                  }}
                  accessibilityState={{ selected }}
                  accessibilityLabel={t('plan.ideaA11y', { title: idea.title, why: idea.why })}
                  style={[styles.idea, selected && styles.ideaOn]}
                >
                  <View style={styles.ideaHead}>
                    <Text variant="subheading" style={styles.flex}>{idea.title}</Text>
                    {selected ? <Icon name="check-circle" size={18} color="secondary" /> : <Text variant="caption" color="textTertiary">{idea.type}</Text>}
                  </View>
                  <Text variant="small" color="textSecondary">{idea.why}</Text>
                  <Text variant="caption" color="textTertiary">{[idea.where, idea.when].filter(Boolean).join(' · ')}</Text>
                </Pressable>
              );
            })}
            <Text variant="metadata" color="textTertiary">{t('plan.howToAsk')}</Text>
            <SuggestionDeck suggestions={[{ style: 'bold', text: ideas.data.askMessage, why: t('plan.inviteWhy'), label: t('plan.invite') }, { style: 'safe', text: ideas.data.confirmMessage, why: t('plan.confirmationWhy'), label: t('plan.confirmation') }]} personId={reading.person.id} poll={false} />
          </Animated.View>
          </RevealOnShow>
        ) : null}
      </Step>

      <Step n={++n} title={t('plan.step.notes')}>
        <TextField testID="date-notes" placeholder={t('plan.notesPlaceholder')} value={notes} onChangeText={setNotes} multiline minHeight={80} maxLength={600} accessibilityLabel={t('plan.notes')} />
      </Step>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  ideaWhen: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  step: { gap: space.md },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stepNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  bleed: { marginHorizontal: -space.xl },
  people: { gap: space.lg, paddingHorizontal: space.xl },
  peopleWrap: { flexWrap: 'wrap', paddingHorizontal: 0 },
  who: { alignItems: 'center', gap: space.xs, width: 64 },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  kind: {
    flexBasis: '22%',
    flexGrow: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  kindOn: { backgroundColor: colors.secondarySoft, borderColor: colors.secondary },
  emoji: { fontSize: 24, lineHeight: 30 },
  ideasCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: 'rgba(183,148,255,0.3)',
  },
  ideasIcon: { width: 38, height: 38, borderRadius: radius.sm, backgroundColor: 'rgba(183,148,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  ideasCard: { gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'rgba(183,148,255,0.3)' },
  ideasHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  ideas: { gap: space.md },
  idea: { gap: space.xs, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 3, borderLeftColor: colors.secondary },
  ideaOn: { borderColor: colors.secondary, backgroundColor: colors.secondarySoft },
  ideaHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
