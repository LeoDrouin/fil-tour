import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, personColor, toneColor, type Tone } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { STAGE_LABEL, STAGE_TONE } from '@/domain/stage';
import { buildTimeline } from '@/domain/timeline';
import { APP_LABEL, type Memory } from '@/domain/types';
import { EmptyState } from '@/fil/States';
import { ConversationPreview } from '@/features/person/ConversationPreview';
import { MemoryEditor } from '@/features/person/MemoryEditor';
import { MemoryList } from '@/features/person/MemoryList';
import { NextMoveCard } from '@/features/person/NextMoveCard';
import { PersonMenu } from '@/features/person/PersonMenu';
import { PulseCard } from '@/features/person/PulseCard';
import { RadarCard } from '@/features/radar/RadarCard';
import { StartCard } from '@/features/person/StartCard';
import { TimelineList } from '@/features/person/TimelineList';
import { useReading } from '@/hooks/useReadings';
import { haptics } from '@/services/haptics';
import { deleteStoredPhoto, pickAvatar } from '@/services/images';
import { useDatesStore } from '@/state/datesStore';
import { usePeopleStore } from '@/state/peopleStore';
import { toast } from '@/state/toastStore';
import { dateWhenLabel } from '@/domain/dateWindow';
import { useNow } from '@/hooks/useNow';
import { t, quote } from '@/i18n';
import { RevealOnChange } from '@/ui/RevealOnShow';
import { Avatar } from '@/ui/Avatar';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Icon, type IconName } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { Text } from '@/ui/Text';

type Tab = 'reading' | 'memories' | 'story';

const MEMORIES_SHOWN = 6;

/** One of the four main actions: a colored icon and a label at reading size, two per row. */
function ActionTile({ icon, label, onPress, tone, testID }: { icon: IconName; label: string; onPress: () => void; tone: Tone; testID?: string }): React.ReactElement {
  const c = toneColor[tone];
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[styles.tile, { borderColor: `${c.fg}33` }]}>
      <View style={[styles.tileIcon, { backgroundColor: c.bg }]}>
        <Icon name={icon} size={18} tint={c.fg} />
      </View>
      {/* Shrinks a little rather than cut a word in two with large system text. */}
      <Text variant="bodyStrong" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.tileLabel}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function PersonScreen(): React.ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const reading = useReading(id);
  const dates = useDatesStore((s) => s.dates);
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState<Memory | null>(null);
  const [memoryOpen, setMemoryOpen] = useState(false);
  // The stats at the top open a tab far below: the page scrolls to it, or nothing would seem to happen.
  const [tabsAsked, setTabsAsked] = useState(0);
  // Someone just added has nothing to analyze yet: open on what can be filled in.
  const [tab, setTab] = useState<Tab>(() => (reading && reading.person.messages.length === 0 ? 'memories' : 'reading'));
  const updatePerson = usePeopleStore((s) => s.updatePerson);
  const now = useNow();

  if (!reading) {
    return (
      <Screen wide back>
        <EmptyState mood="worried" title={t('common.personNotFound')} body={t('common.maybeDeleted')} action={{ label: t('common.backToPeople'), onPress: () => router.replace('/(tabs)/people') }} />
      </Screen>
    );
  }

  const { person, stage, move, upcomingDate, signals } = reading;
  const tone = toneColor[STAGE_TONE[stage]];
  const timeline = buildTimeline(person, dates, reading.ghost, now).slice(0, 4);
  const memories = [...person.memories].sort((a, b) => Number(b.important) - Number(a.important)).slice(0, MEMORIES_SHOWN);
  const openMemory = (m: Memory | null) => {
    setEditing(m);
    setMemoryOpen(true);
  };
  const hue = personColor(person.hue);
  const dateCount = dates.filter((d) => d.personId === person.id && d.status !== 'cancelled').length;
  const fresh = person.messages.length === 0;
  const editProfile = () => router.push({ pathname: '/person/[id]/edit', params: { id: person.id } });
  const showTab = (next: Tab) => {
    setTab(next);
    setTabsAsked((n) => n + 1);
  };
  const openChat = () => router.push({ pathname: '/person/[id]/conversation', params: { id: person.id } });
  const changePhoto = async () => {
    try {
      const uri = await pickAvatar();
      if (!uri) return;
      if (person.photoUri && person.photoUri !== uri) deleteStoredPhoto(person.photoUri);
      updatePerson(person.id, { photoUri: uri });
      haptics.success();
      toast.success(t('person.photoSaved'));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('images.permission'));
    }
  };
  const met = person.channel !== person.source ? t('person.metNow', { app: APP_LABEL[person.source], channel: APP_LABEL[person.channel] }) : t('person.met', { app: APP_LABEL[person.source] });

  return (
    <Screen wide
      back
      navTitle={person.name}
      testID="screen-person"
      actions={
        <>
          <IconButton icon="edit-2" label={t('person.editProfile')} variant="filled" onPress={editProfile} testID="person-edit" />
          <IconButton icon="more-horizontal" label={t('common.moreActions')} variant="filled" onPress={() => setMenu(true)} testID="person-menu" />
        </>
      }
    >
      <Animated.View entering={FadeInDown.duration(360)} style={styles.hero}>
        <LinearGradient colors={[`${hue}40`, `${hue}10`, 'rgba(0,0,0,0)']} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <Pressable testID="person-photo" onPress={changePhoto} accessibilityLabel={t(person.photoUri ? 'person.photoA11y' : 'person.addPhotoA11y', { name: person.name })} style={styles.photo}>
          <Avatar name={person.name} photoUri={person.photoUri} hue={person.hue} size={104} ring={tone.fg} />
          <View style={styles.camera}>
            <Icon name="camera" size={15} color="onPrimary" />
          </View>
        </Pressable>
        <Text variant="hero" align="center" numberOfLines={2} accessibilityRole="header">
          {person.name}
        </Text>
        <View style={styles.badges}>
          <Badge label={STAGE_LABEL[stage]} tone={STAGE_TONE[stage]} />
          {person.isSample ? <Badge label={t('common.example')} tone="muted" dot={false} /> : null}
        </View>
        <Text variant="small" color="textSecondary" align="center">
          {met}
        </Text>
        <View style={styles.stats}>
          {[
            { n: person.messages.length, label: person.messages.length === 1 ? t('person.stat.message') : t('person.stat.messages'), onPress: openChat },
            { n: person.memories.length, label: person.memories.length === 1 ? t('person.stat.memory') : t('person.stat.memories'), onPress: () => showTab('memories') },
            { n: dateCount, label: dateCount === 1 ? t('person.stat.date') : t('person.stat.dates'), onPress: () => showTab('story') },
          ].map((x, i) => (
            <React.Fragment key={i}>
              {i > 0 ? <View style={styles.statDivider} /> : null}
              <Pressable onPress={x.onPress} accessibilityLabel={`${x.n} ${x.label}`} style={styles.stat}>
                <Text variant="subheading">{x.n}</Text>
                <Text variant="caption" color="textTertiary">
                  {x.label}
                </Text>
              </Pressable>
            </React.Fragment>
          ))}
        </View>
      </Animated.View>

      <View style={styles.actions}>
        <ActionTile testID="qa-reply" icon="send" tone="primary" label={t('person.write')} onPress={() => router.push({ pathname: '/reply', params: { personId: person.id, purpose: 'reply' } })} />
        <ActionTile testID="qa-import" icon="upload" tone="accent" label={t('person.import')} onPress={() => router.push({ pathname: '/import', params: { personId: person.id, mode: 'screenshot' } })} />
        <ActionTile testID="qa-date" icon="calendar" tone="secondary" label={t('person.planDate')} onPress={() => router.push({ pathname: '/date/plan', params: { personId: person.id } })} />
        <ActionTile testID="qa-ask" icon="zap" tone="positive" label={t('person.askFil')} onPress={() => router.push({ pathname: '/ask', params: { personId: person.id } })} />
      </View>

      {upcomingDate ? (
        <Card glow={colors.secondarySoft} onPress={() => router.push({ pathname: '/date/[id]', params: { id: upcomingDate.id } })} accessibilityLabel={t('person.openDateA11y')}>
          <View style={styles.dateRow}>
            <View style={styles.dateIcon}>
              <Icon name="calendar" size={20} color="secondary" />
            </View>
            <View style={styles.flex}>
              <Text variant="metadata" color="secondary">
                {t('person.upcomingDate')}
              </Text>
              <Text variant="subheading">{dateWhenLabel(upcomingDate, now)}</Text>
              <Text variant="small" color="textSecondary" numberOfLines={1}>
                {[upcomingDate.activity, upcomingDate.place].filter(Boolean).join(' · ') || t('person.openBriefing')}
              </Text>
            </View>
            <Icon name="chevron-right" size={18} color="textTertiary" />
          </View>
        </Card>
      ) : null}

      {fresh ? (
        <StartCard
          name={person.name}
          steps={[
            { icon: 'message-circle', tone: 'primary', title: t('person.start.chat'), hint: t('person.start.chatHint'), done: false, onPress: openChat, testID: 'qa-conversation' },
            { icon: 'camera', tone: 'accent', title: t('person.start.photo'), hint: t('person.start.photoHint'), done: !!person.photoUri, onPress: () => void changePhoto(), testID: 'start-photo' },
            { icon: 'bookmark', tone: 'secondary', title: t('person.start.memory'), hint: t('person.start.memoryHint'), done: person.memories.length > 0, onPress: () => openMemory(null), testID: 'start-memory' },
          ]}
        />
      ) : (
        <>
          <NextMoveCard move={move} personId={person.id} />
          <Section title={t('person.conversation')}>
            <ConversationPreview person={person} whoseTurn={signals.whoseTurn} now={now} />
          </Section>
        </>
      )}

      <RevealOnChange token={tabsAsked} style={styles.tabs}>
        <Segmented
          accessibilityLabel={t('person.tabs')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'reading', label: t('person.tab.reading') },
            { value: 'memories', label: person.memories.length ? `${t('person.tab.memories')} · ${person.memories.length}` : t('person.tab.memories') },
            { value: 'story', label: t('person.tab.story') },
          ]}
        />

        <Animated.View key={tab} entering={FadeIn.duration(220)} style={styles.tabBody}>
          {tab === 'reading' ? (
            person.messages.length > 0 ? (
              <>
                <RadarCard reading={reading} />
                <PulseCard reading={reading} />
                {person.reading ? (
                  <Card>
                    <Text variant="metadata" color="textTertiary" style={styles.cardLabel}>
                      {t('person.lastRead')}
                    </Text>
                    <Text variant="quote" style={styles.readQuote}>
                      {quote(person.reading.summary)}
                    </Text>
                    {person.reading.opportunities[0] ? (
                      <View style={styles.opp}>
                        <Icon name="zap" size={14} color="accent" />
                        <Text variant="small" color="textSecondary" style={styles.flex}>
                          {person.reading.opportunities[0]}
                        </Text>
                      </View>
                    ) : null}
                  </Card>
                ) : null}
              </>
            ) : (
              <Card>
                <View style={styles.noteHead}>
                  <Icon name="activity" size={16} color="textTertiary" />
                  <Text variant="small" color="textSecondary" style={styles.flex}>
                    {t('person.readingEmpty')}
                  </Text>
                </View>
              </Card>
            )
          ) : tab === 'memories' ? (
            <>
              <MemoryList memories={memories} onOpen={openMemory} onAdd={() => openMemory(null)} />
              {person.memories.length > MEMORIES_SHOWN ? (
                <Button label={t('common.seeAll')} variant="ghost" iconRight="arrow-right" onPress={() => router.push({ pathname: '/person/[id]/memories', params: { id: person.id } })} />
              ) : null}
            </>
          ) : (
            <>
              <Card>
                <TimelineList entries={timeline} now={now} />
                <Button label={t('person.fullStory')} variant="secondary" size="sm" iconRight="arrow-right" onPress={() => router.push({ pathname: '/person/[id]/timeline', params: { id: person.id } })} />
              </Card>
              <Card testID="person-notes" onPress={() => router.push({ pathname: '/person/[id]/edit', params: { id: person.id } })} accessibilityLabel={person.notes ? t('person.notesA11y', { notes: person.notes }) : t('person.addNote')}>
                <View style={styles.noteHead}>
                  <Icon name="edit-3" size={15} color="textTertiary" />
                  <Text variant="metadata" color="textTertiary" style={styles.flex}>
                    {t('person.notes')}
                  </Text>
                </View>
                <Text variant="body" color={person.notes ? 'textSecondary' : 'textTertiary'}>
                  {person.notes || t('person.addNote')}
                </Text>
              </Card>
            </>
          )}
        </Animated.View>
      </RevealOnChange>

      <PersonMenu person={person} visible={menu} onClose={() => setMenu(false)} />
      <MemoryEditor personId={person.id} memory={editing} visible={memoryOpen} onClose={() => setMemoryOpen(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    gap: space.sm,
    paddingTop: space.xl,
    paddingHorizontal: space.lg,
    paddingBottom: space.lg,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  photo: { width: 104, height: 104, marginBottom: space.xs },
  camera: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary,
    borderWidth: 3,
    borderColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stats: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    marginTop: space.sm,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: 'rgba(0,0,0,0.22)',
  },
  stat: { flex: 1, alignItems: 'center', paddingVertical: space.xs },
  statDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.borderStrong, marginVertical: space.sm },
  badges: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 64,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
  },
  tileIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { flex: 1 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  dateIcon: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.secondarySoft, alignItems: 'center', justifyContent: 'center' },
  tabs: { gap: space.lg },
  tabBody: { gap: space.md },
  cardLabel: { marginBottom: space.sm },
  readQuote: { fontSize: 19, lineHeight: 25 },
  opp: { flexDirection: 'row', gap: space.sm, marginTop: space.md, alignItems: 'flex-start' },
  noteHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm },
  flex: { flex: 1 },
});
