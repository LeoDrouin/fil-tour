import React, { useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { colors, toneColor, type Tone } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { truncate } from '@/domain/text';
import type { Debrief } from '@/domain/types';
import { EmptyState, ErrorState } from '@/fil/States';
import { Fil } from '@/fil/Fil';
import { FilBubble } from '@/fil/FilBubble';
import { FilThinking, PHRASES } from '@/fil/FilThinking';
import { DateTicket } from '@/features/dates/DateTicket';
import { DebriefSheet } from '@/features/dates/DebriefSheet';
import { CATEGORY_META } from '@/features/person/MemoryEditor';
import { SuggestionDeck } from '@/features/replies/SuggestionDeck';
import { useAITask } from '@/hooks/useAITask';
import { PlanGate, useFeatureAllowed } from '@/features/plans/PlanGate';
import { useNow } from '@/hooks/useNow';
import { useReading } from '@/hooks/useReadings';
import { whenPhrase } from '@/domain/confirmMessages';
import { addToCalendar } from '@/services/calendar';
import { haptics } from '@/services/haptics';
import { shareText } from '@/services/share';
import { personContext, styleContext, transcriptOf } from '@/state/actions';
import { useDatesStore } from '@/state/datesStore';
import { useHistoryStore } from '@/state/historyStore';
import { useProfileStore } from '@/state/profileStore';
import { toast } from '@/state/toastStore';
import { dateCountdown, dateWhenLabel, isUpcomingDate } from '@/domain/dateWindow';
import { isDateModeOn } from '@/domain/safety';
import { clock, longDate } from '@/utils/time';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { confirm } from '@/ui/Confirm';
import { Icon, type IconName } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { RevealOnShow } from '@/ui/RevealOnShow';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { ToggleRow } from '@/ui/Toggle';
import { goBack } from '@/utils/nav';
import { atPlace, t, quote } from '@/i18n';

const vibeWord = (n: Debrief['vibe']) => t(`debrief.vibe${n}`);

function ActionTile({ icon, label, tone, onPress, disabled, testID }: { icon: IconName; label: string; tone: Tone; onPress: () => void; disabled?: boolean; testID?: string }): React.ReactElement {
  const c = toneColor[tone];
  return (
    <Pressable testID={testID} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} style={[styles.tile, { borderColor: `${c.fg}33` }, disabled && styles.disabled]}>
      <View style={[styles.tileIcon, { backgroundColor: c.bg }]}>
        <Icon name={icon} size={18} tint={c.fg} />
      </View>
      <Text variant="bodyStrong" numberOfLines={2} style={styles.flex}>
        {label}
      </Text>
    </Pressable>
  );
}

function CheckRow({ n, tone, title, hint, onPress, trailing, testID }: { n: number; tone: Tone; title: string; hint: string; onPress: () => void; trailing?: React.ReactNode; testID?: string }): React.ReactElement {
  const c = toneColor[tone];
  return (
    <Pressable testID={testID} depth="subtle" onPress={onPress} accessibilityLabel={`${title}. ${hint}`} style={styles.check}>
      <View style={[styles.checkNum, { backgroundColor: c.bg, borderColor: c.fg }]}>
        <Text variant="label" tint={c.fg}>
          {n}
        </Text>
      </View>
      <View style={styles.flex}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="small" color="textSecondary">
          {hint}
        </Text>
      </View>
      {trailing ?? <Icon name="chevron-right" size={18} color="textTertiary" />}
    </Pressable>
  );
}

export default function DateDetail(): React.ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const date = useDatesStore((s) => s.dates.find((d) => d.id === id));
  const cancelDate = useDatesStore((s) => s.cancelDate);
  const restoreDate = useDatesStore((s) => s.restoreDate);
  const completeDate = useDatesStore((s) => s.completeDate);
  const removeDate = useDatesStore((s) => s.removeDate);
  const updateDate = useDatesStore((s) => s.updateDate);
  const reading = useReading(date?.personId);
  const profile = useProfileStore((s) => s.profile);
  const log = useHistoryStore((s) => s.log);
  const [debriefOpen, setDebriefOpen] = useState(false);
  const followUp = useAITask('debrief');
  const prep = useAITask('dateIdeas');
  // The shared clock: the countdown and "upcoming vs. to debrief" follow the time.
  const now = useNow();
  const followUpsAllowed = useFeatureAllowed('debrief');
  // Once deleted, the page goes blank while it slides away (no "not found" flash).
  const deleting = useRef(false);

  if (deleting.current) return <Screen back testID="screen-date">{null}</Screen>;
  if (!date || !reading) {
    return (
      <Screen back>
        <EmptyState mood="worried" title={t('date.notFound')} body={t('date.maybeDeleted')} action={{ label: t('date.backToDates'), onPress: () => router.replace('/dates') }} />
      </Screen>
    );
  }

  const { person } = reading;
  const future = isUpcomingDate(date, now);
  const planned = date.status === 'planned';
  const memories = [...person.memories].sort((a, b) => Number(b.important) - Number(a.important)).slice(0, 8);
  const recentTheirs = person.messages.filter((m) => m.from === 'them').slice(-3);
  const remindersOn = profile.notifications.enabled && profile.notifications.dateReminders;

  const runFollowUp = async (d: NonNullable<typeof date.debrief>) => {
    if (!followUpsAllowed) return;
    const out = await followUp.run({
      task: 'debrief',
      person: personContext(person, reading.stage),
      date: { activity: date.activity || t('date.aDate'), place: date.place || t('date.unspecified'), vibe: d.vibe, again: d.again, notes: d.notes },
      transcript: transcriptOf(person, 20),
      style: styleContext(profile),
    });
    if (out) log({ kind: 'date', title: t('log.afterDate', { name: person.name }), personId: person.id, texts: out.followUps.map((f) => f.text) });
  };

  const runPrep = () =>
    prep.run({ task: 'dateIdeas', person: personContext(person, reading.stage), transcript: transcriptOf(person, 30), city: '', vibe: date.activity || 'any', budget: 'medium', style: styleContext(profile) });

  const onCancel = async () => {
    const ok = await confirm({ title: t('date.cancelTitle'), message: t('date.cancelMessage'), confirmLabel: t('date.cancel'), cancelLabel: t('date.keep'), destructive: true });
    if (ok) {
      cancelDate(date.id);
      haptics.warning();
      toast.info(t('date.cancelled'), { label: t('date.undo'), onPress: () => restoreDate(date.id) });
    }
  };

  const onDelete = async () => {
    const ok = await confirm({ title: t('date.deleteTitle'), message: t('date.deleteMessage'), confirmLabel: t('common.delete'), destructive: true });
    if (ok) {
      deleting.current = true;
      goBack('/dates');
      removeDate(date.id);
      toast.info(t('date.deleted'));
    }
  };

  const shared = !!date.safety?.sharedAt;
  const modeOn = isDateModeOn(date, now);
  const openDateMode = () => router.push({ pathname: '/date/live/[id]', params: { id: date.id } });
  const tellFriend = async () => {
    const message = t('safety.message', { name: person.name, when: whenPhrase(date.at, now), place: atPlace(date.place) });
    if (await shareText(message)) {
      updateDate(date.id, { safety: { checkIn: true, ...date.safety, sharedAt: new Date().toISOString() } });
      haptics.success();
    }
  };
  const saveToCalendar = async () => {
    const start = new Date(date.at);
    const result = await addToCalendar({
      title: t('date.title', { name: person.name }),
      start,
      end: new Date(start.getTime() + 2 * 60 * 60 * 1000),
      location: date.place,
      notes: [date.activity, date.notes].filter(Boolean).join('\n'),
    });
    // Android can't tell whether the event was saved: ask rather than claim it.
    const saved = result === 'saved' || (result === 'unknown' && (await confirm({ title: t('calendar.askTitle'), message: t('calendar.askBody'), confirmLabel: t('calendar.askYes'), cancelLabel: t('calendar.askNo') })));
    if (saved) {
      updateDate(date.id, { calendarAt: new Date().toISOString() });
      haptics.success();
      toast.success(t('calendar.added'));
    } else if (result === 'error') {
      toast.error(t('calendar.error'));
    }
  };
  const writeConfirm = () => router.push({ pathname: '/date/confirm', params: { dateId: date.id } });
  // The phone's own maps: Apple Maps on iPhone (a Google link would open a web page in Safari).
  const openMaps = () =>
    void Linking.openURL(Platform.OS === 'ios' ? `https://maps.apple.com/?q=${encodeURIComponent(date.place)}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(date.place)}`);

  const eyebrow =
    date.status === 'cancelled' ? t('dateCard.cancelled') : date.status === 'done' ? t('dateCard.done') : future ? dateWhenLabel(date, now) : t('dateCard.debriefWaiting');

  return (
    <Screen back navTitle={t('date.nav', { name: person.name })} testID="screen-date">
      <Animated.View entering={FadeInDown.duration(360)}>
        <DateTicket
          person={person}
          eyebrow={eyebrow}
          title={planned && future ? dateCountdown(date, now) : t('date.title', { name: person.name })}
          subtitle={`${longDate(date.at)} · ${clock(date.at)}`}
          activity={date.activity || t('date.activityTbd')}
          place={date.place || t('date.placeTbd')}
          muted={date.status === 'cancelled'}
        />
      </Animated.View>

      {modeOn ? (
        <Pressable testID="date-mode-banner" onPress={openDateMode} accessibilityRole="button" accessibilityLabel={t('live.open')} style={styles.modeBanner}>
          <Icon name="shield" size={18} color="positive" />
          <Text variant="bodyStrong" style={styles.flex}>
            {t('live.on')}
          </Text>
          <Text variant="label" color="positive">
            {t('live.open')}
          </Text>
          <Icon name="chevron-right" size={16} color="positive" />
        </Pressable>
      ) : null}

      {date.notes ? (
        <View style={styles.note}>
          <Icon name="file-text" size={15} color="textTertiary" />
          <Text variant="small" color="textSecondary" style={styles.flex}>
            {date.notes}
          </Text>
        </View>
      ) : null}

      {planned && future ? (
        <>
          <View style={styles.tiles} accessibilityLabel={t('date.quick')}>
            <ActionTile testID="date-confirm" icon="message-circle" label={t('date.action.confirm')} tone="primary" onPress={writeConfirm} />
            <ActionTile testID="date-edit" icon="edit-2" label={t('date.action.edit')} tone="secondary" onPress={() => router.push({ pathname: '/date/plan', params: { dateId: date.id } })} />
            <ActionTile testID="date-directions" icon="navigation" label={t('date.action.directions')} tone="positive" onPress={openMaps} disabled={!date.place.trim()} />
            <ActionTile testID="date-cancel" icon="x" label={t('date.action.cancel')} tone="negative" onPress={onCancel} />
          </View>

          <Section title={t('date.checklist')}>
            <Card padded={false}>
              <CheckRow n={1} tone="primary" title={t('date.confirmDayBefore')} hint={t('date.check.confirmHint')} onPress={writeConfirm} />
              <View style={styles.divider} />
              <CheckRow
                testID="date-calendar"
                n={2}
                tone={date.calendarAt ? 'positive' : 'secondary'}
                title={date.calendarAt ? t('calendar.done') : t('calendar.add')}
                hint={t('calendar.addHint')}
                onPress={() => void saveToCalendar()}
                trailing={date.calendarAt ? <Icon name="check-circle" size={18} color="positive" /> : <Icon name="calendar" size={18} color="secondary" />}
              />
              <View style={styles.divider} />
              <CheckRow
                n={3}
                tone={remindersOn ? 'positive' : 'warning'}
                title={t('date.check.remind')}
                hint={remindersOn ? t('date.remindOn') : t('date.remindOff')}
                onPress={() => router.push('/settings/notifications')}
                trailing={<Badge label={remindersOn ? t('date.remindBadgeOn') : t('date.remindBadgeOff')} tone={remindersOn ? 'positive' : 'warning'} dot={false} />}
              />
              <View style={styles.divider} />
              <CheckRow
                testID="date-prep"
                n={4}
                tone="accent"
                title={t('date.check.prep')}
                hint={t('date.check.prepHint', { name: person.name })}
                onPress={() => void runPrep()}
                trailing={prep.data ? <Icon name="check-circle" size={18} color="positive" /> : <Icon name="zap" size={18} color="accent" />}
              />
            </Card>
            {prep.status === 'loading' ? <FilThinking phrases={PHRASES.dates} compact skeleton={false} /> : null}
            {prep.status === 'error' && prep.error ? <ErrorState error={prep.error} onRetry={prep.retry} /> : null}
            {prep.data && prep.status === 'success' ? (
              <RevealOnShow key={prep.data.timingAdvice}>
              <Animated.View entering={FadeIn} style={styles.gap}>
                {prep.data.prepTips.map((tip, i) => (
                  <View key={`${i}-${tip}`} style={styles.tip}>
                    <Icon name="check" size={15} color="positive" />
                    <Text variant="small" style={styles.flex}>{tip}</Text>
                  </View>
                ))}
                <FilBubble text={prep.data.timingAdvice} tail="none" />
              </Animated.View>
              </RevealOnShow>
            ) : null}
          </Section>

          <Section title={t('safety.title')}>
            <View style={styles.safety} testID="date-safety">
              <View style={styles.safetyHead}>
                <View style={[styles.safetyIcon, { backgroundColor: shared ? colors.positiveSoft : colors.secondarySoft }]}>
                  <Icon name={shared ? 'shield' : 'share-2'} size={18} color={shared ? 'positive' : 'secondary'} />
                </View>
                <View style={styles.flex}>
                  <Text variant="bodyStrong">{shared ? t('safety.shared') : t('safety.share')}</Text>
                  <Text variant="small" color="textSecondary">
                    {t('safety.shareHint')}
                  </Text>
                </View>
              </View>
              <Button testID="safety-share" label={shared ? t('safety.shareAgain') : t('safety.share')} icon="send" variant={shared ? 'secondary' : 'primary'} size="sm" onPress={() => void tellFriend()} />
              <View style={styles.divider0} />
              <ToggleRow testID="safety-checkin" label={t('safety.checkIn')} description={t('safety.checkInHint')} value={!!date.safety?.checkIn} onChange={(checkIn) => updateDate(date.id, { safety: { ...date.safety, checkIn } })} />
              <View style={styles.divider0} />
              <View style={styles.safetyHead}>
                <View style={[styles.safetyIcon, { backgroundColor: modeOn ? colors.positiveSoft : colors.primarySoft }]}>
                  <Icon name="shield" size={18} color={modeOn ? 'positive' : 'primary'} />
                </View>
                <View style={styles.flex}>
                  <Text variant="bodyStrong">{modeOn ? t('live.on') : t('live.title')}</Text>
                  <Text variant="small" color="textSecondary">
                    {t('live.entryHint')}
                  </Text>
                </View>
              </View>
              <Button testID="date-mode" label={modeOn ? t('live.open') : t('live.entry')} icon="shield" variant={modeOn ? 'primary' : 'secondary'} size="sm" onPress={openDateMode} />
            </View>
          </Section>

          <Section title={t('date.briefing')}>
            <Card>
              <View style={styles.briefHead}>
                <Fil mood="excited" size={52} pose="peek" aura={false} particles={false} />
                <Text variant="quote" style={[styles.flex, styles.briefQuote]}>
                  {memories.length ? t('date.knowAbout', { name: person.name }) : t('date.knowLittle', { name: person.name })}
                </Text>
              </View>
              {memories.length ? (
                <View style={styles.facts}>
                  {memories.map((m) => (
                    <View key={m.id} style={[styles.fact, m.important && styles.factImportant]}>
                      <Icon name={m.important ? 'star' : CATEGORY_META[m.category].icon} size={13} tint={m.important ? colors.warning : colors.textTertiary} />
                      <Text variant="small" style={styles.factText}>
                        {m.text}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </Card>
          </Section>

          {recentTheirs.length ? (
            <Section title={t('date.mentioned')}>
              <View style={styles.gapSm}>
                {recentTheirs.map((m) => (
                  <View key={m.id} style={styles.bubble}>
                    <Text variant="small">{truncate(m.text, 160)}</Text>
                  </View>
                ))}
              </View>
            </Section>
          ) : null}

          <Button label={t('date.happened')} icon="check" variant="secondary" onPress={() => setDebriefOpen(true)} full />
        </>
      ) : null}

      {planned && !future ? (
        <View style={styles.debriefCard}>
          <View style={styles.briefHead}>
            <Fil mood="curious" size={64} pose="peek" aura={false} />
            <View style={styles.flex}>
              <Text variant="heading">{t('date.howDidItGo')}</Text>
              <Text variant="small" color="textSecondary">{t('date.howBody')}</Text>
            </View>
          </View>
          <View style={styles.hearts} aria-hidden>
            {[1, 2, 3, 4, 5].map((n) => (
              <Icon key={n} name="heart" size={22} tint={colors.accent} />
            ))}
          </View>
          <Button testID="debrief-open" label={t('date.debrief')} icon="edit-3" onPress={() => setDebriefOpen(true)} full size="lg" />
        </View>
      ) : null}

      {shared && !future && date.status !== 'cancelled' ? (
        <View style={styles.home} testID="safety-home-card">
          <Icon name="home" size={18} color="positive" />
          <View style={styles.flex}>
            <Text variant="bodyStrong">{t('safety.home')}</Text>
            <Text variant="caption" color="textSecondary">
              {t('safety.homeHint')}
            </Text>
          </View>
          <Button testID="safety-home" label={t('safety.homeSend')} icon="send" size="sm" variant="secondary" onPress={() => void shareText(t('safety.homeMessage'), { ask: false })} />
        </View>
      ) : null}

      {date.status === 'done' && date.debrief ? (
        <>
          <Section title={t('date.yourDebrief')}>
            <Card>
              <View style={styles.vibeRow} accessibilityLabel={t('dateCard.vibeA11y', { vibe: date.debrief.vibe })}>
                <View style={styles.hearts}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Icon key={n} name="heart" size={20} tint={n <= (date.debrief?.vibe ?? 0) ? colors.accent : colors.surfaceHigh} />
                  ))}
                </View>
                <Text variant="bodyStrong" color="accent">
                  {vibeWord(date.debrief.vibe)}
                </Text>
              </View>
              <Badge label={t(`date.again.${date.debrief.again}`)} tone={date.debrief.again === 'yes' ? 'positive' : date.debrief.again === 'maybe' ? 'primary' : 'muted'} />
              {date.debrief.notes ? (
                <Text variant="quote" color="textSecondary" style={styles.debriefNotes}>
                  {quote(date.debrief.notes)}
                </Text>
              ) : null}
            </Card>
          </Section>
          <Section title={t('date.whatNext')}>
            {followUp.status === 'loading' ? <FilThinking phrases={PHRASES.debrief} compact skeleton={false} /> : null}
            {followUp.status === 'error' && followUp.error ? <ErrorState error={followUp.error} onRetry={followUp.retry} /> : null}
            {followUp.data && followUp.status === 'success' ? (
              <RevealOnShow key={followUp.data.read}>
              <Animated.View entering={FadeIn} style={styles.gap}>
                <FilBubble text={followUp.data.read} tail="none" />
                <Card>
                  <Text variant="heading">{followUp.data.nextMove.headline}</Text>
                  <Text variant="small" color="textSecondary" style={styles.top}>{followUp.data.nextMove.why}</Text>
                </Card>
                <SuggestionDeck suggestions={followUp.data.followUps} personId={person.id} />
              </Animated.View>
              </RevealOnShow>
            ) : followUp.status !== 'loading' ? (
              <PlanGate task="debrief">
                <Button testID="followup-run" label={t('date.getFollowUps')} icon="zap" onPress={() => date.debrief && void runFollowUp(date.debrief)} full />
              </PlanGate>
            ) : null}
          </Section>
        </>
      ) : null}

      {date.status === 'cancelled' ? <Button label={t('date.restore')} icon="rotate-ccw" onPress={() => restoreDate(date.id)} full /> : null}
      <Button label={t('date.delete')} icon="trash-2" variant="ghost" onPress={onDelete} />

      <DebriefSheet
        name={person.name}
        visible={debriefOpen}
        onClose={() => setDebriefOpen(false)}
        onSave={(d) => {
          completeDate(date.id, d);
          setDebriefOpen(false);
          haptics.success();
          toast.success(d.vibe >= 4 ? t('date.wentWell') : t('date.thanks'));
          void runFollowUp({ ...d, at: new Date().toISOString() });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  modeBanner: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: colors.positiveSoft },
  flex: { flex: 1 },
  gap: { gap: space.md },
  gapSm: { gap: space.sm },
  top: { marginTop: space.md },
  disabled: { opacity: 0.4 },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingHorizontal: space.xs },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 60,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
  },
  tileIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  check: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  checkNum: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  safety: { gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  safetyHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  safetyIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  divider0: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  home: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.positiveSoft, borderWidth: 1, borderColor: 'rgba(110,226,174,0.3)' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: space.lg + 30 + space.md },
  tip: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  briefHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  briefQuote: { fontSize: 19, lineHeight: 25 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  fact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceHigh,
  },
  factImportant: { backgroundColor: colors.warningSoft },
  factText: { flexShrink: 1 },
  bubble: {
    alignSelf: 'flex-start',
    maxWidth: '90%',
    paddingHorizontal: space.md + 2,
    paddingVertical: space.sm + 2,
    borderRadius: radius.lg - 4,
    borderBottomLeftRadius: 6,
    backgroundColor: colors.surfaceHigh,
  },
  debriefCard: {
    gap: space.lg,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(255,143,184,0.35)',
  },
  hearts: { flexDirection: 'row', gap: 6, justifyContent: 'center' },
  vibeRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.md },
  debriefNotes: { fontSize: 18, lineHeight: 24, marginTop: space.md },
});
