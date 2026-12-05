import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { maxFontScale, type } from '@/design/typography';
import { ErrorState } from '@/fil/States';
import { Fil } from '@/fil/Fil';
import { FilThinking, PHRASES } from '@/fil/FilThinking';
import { MESSAGE_MAX, answerNow, draftOf, mentionedPeople, noteTyping, resumeChat, saveDraft, sendToFil, stopChat, unanswered, useAskThread, watchChat } from '@/features/ask/askEngine';
import { PlanGate, useFeatureAccess } from '@/features/plans/PlanGate';
import { useNow } from '@/hooks/useNow';
import { useScreenFocused } from '@/hooks/useScreenFocused';
import { usePeopleStore } from '@/state/peopleStore';
import { enterToSend } from '@/ui/enterToSend';
import { threadOf, useHistoryStore, type ChatTurn } from '@/state/historyStore';
import { copyText } from '@/services/clipboard';
import { haptics } from '@/services/haptics';
import { clock, isSameDay, longDate } from '@/utils/time';
import { Button } from '@/ui/Button';
import { Chip, ChipRow } from '@/ui/Chip';
import { confirm } from '@/ui/Confirm';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { MicButton } from '@/ui/MicButton';
import { useKeyboardDoneBar } from '@/ui/KeyboardDoneBar';
import { Loading } from '@/ui/Loading';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { t, type Key } from '@/i18n';

const STARTERS: Key[] = ['ask.starter1', 'ask.starter2', 'ask.starter3', 'ask.starter4'];
const PERSON_STARTERS: Key[] = ['ask.personStarter1', 'ask.personStarter2', 'ask.personStarter3'];
/** Scrolled this far up from the latest message, a button brings the user back down. */
const AWAY_PX = 320;

const dayOf = (iso: string) => new Date(iso);

export default function AskFil(): React.ReactElement {
  const params = useLocalSearchParams<{ personId?: string; q?: string }>();
  const chat = useHistoryStore((s) => s.chat);
  const clearChat = useHistoryStore((s) => s.clearChat);
  const people = usePeopleStore((s) => s.people);
  const [selectedId, setSelectedId] = useState<string | null>(params.personId ?? null);
  // Opened with a question ready (from the Radar): it waits in the box, for the user to send or change.
  const [draft, setDraftState] = useState(() => draftOf(params.personId ?? null) || (params.q ?? '').slice(0, MESSAGE_MAX));
  const [away, setAway] = useState(false);
  const doneBar = useKeyboardDoneBar();
  const access = useFeatureAccess('ask');
  const allowed = access === 'allowed';
  const focused = useScreenFocused();
  const now = useNow();
  const list = useRef<FlatList<ChatTurn>>(null);
  // Turns already there when the screen opened appear in place; a new one fades in, once.
  const openedAt = useRef(Date.now());
  const animated = useRef(new Set<string>());

  // A person deleted meanwhile falls back to the general chat.
  const person = selectedId ? people.find((p) => p.id === selectedId) : undefined;
  const personId = person ? person.id : null;
  const thread = useAskThread(personId);
  const turns = useMemo(() => threadOf(chat, personId), [chat, personId]);
  // Newest first: the list is inverted, so it opens on the latest message with no scrolling.
  const data = useMemo(() => [...turns].reverse(), [turns]);
  const pending = unanswered(turns);
  const busy = thread.status === 'waiting' || thread.status === 'loading';
  const last = turns[turns.length - 1];
  const choices = people.filter((p) => !p.archived || p.id === personId);
  // In the general chat, someone saved who was just named gets a shortcut to their own chat,
  // where Fil knows their messages and profile.
  const named = useMemo(() => {
    if (personId !== null || last?.role !== 'fil') return [];
    const asked: string[] = [];
    for (let i = turns.length - 2; i >= 0 && turns[i]?.role === 'user'; i--) asked.push(turns[i]?.text ?? '');
    return mentionedPeople(asked.join('\n'), choices).slice(0, 3);
  }, [personId, last, turns, choices]);

  // Each chat keeps its own unsent text, also when the user leaves the screen.
  const setDraft = (text: string) => {
    setDraftState(text);
    saveDraft(personId, text);
  };
  const shownDraftFor = useRef(personId);
  useEffect(() => {
    if (shownDraftFor.current === personId) return;
    shownDraftFor.current = personId;
    setDraftState(draftOf(personId));
  }, [personId]);

  useEffect(() => {
    if (allowed) resumeChat(personId);
  }, [personId, allowed]);

  // While this chat is on screen, its answers aren't announced with a toast.
  useEffect(() => {
    if (!focused || !allowed) return;
    return watchChat(personId, (id) => setSelectedId(id));
  }, [focused, allowed, personId]);

  // Another chat starts at its latest message.
  useEffect(() => {
    setAway(false);
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [personId]);

  const toLatest = () => list.current?.scrollToOffset({ offset: 0, animated: true });

  const send = (text: string) => {
    if (!allowed || !text.trim()) return;
    setDraft('');
    sendToFil(personId, text);
    toLatest();
  };

  const clear = async () => {
    const ok = await confirm({
      title: t('ask.clearTitle'),
      message: person ? t('ask.clearMessagePerson', { name: person.name }) : t('ask.clearMessage'),
      confirmLabel: t('ask.clearConfirm'),
      destructive: true,
    });
    if (!ok) return;
    stopChat(personId);
    clearChat(personId);
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const isAway = e.nativeEvent.contentOffset.y > AWAY_PX;
    if (isAway !== away) setAway(isAway);
  };

  // Without the plan (never had it, or cancelled), past conversations stay readable:
  // only asking something new needs Gold.
  const locked = access === 'blocked';
  if (access === 'loading' || (locked && chat.length === 0)) {
    return (
      <Screen back title={t('ask.title')} testID="screen-ask">
        {access === 'loading' ? <Loading /> : <PlanGate task="ask">{null}</PlanGate>}
      </Screen>
    );
  }

  const starters = person ? PERSON_STARTERS.map((k) => t(k, { name: person.name })) : STARTERS.map((k) => t(k));

  const renderTurn = ({ item, index }: { item: ChatTurn; index: number }) => {
    const prev = data[index + 1];
    const next = data[index - 1];
    const newDay = !prev || !isSameDay(dayOf(prev.at), dayOf(item.at));
    const mine = item.role === 'user';
    // The time shows under the last message of a run from the same side.
    const showTime = !next || next.role !== item.role || !isSameDay(dayOf(next.at), dayOf(item.at));
    const fresh = Date.parse(item.at) >= openedAt.current && !animated.current.has(item.id);
    if (fresh) animated.current.add(item.id);
    return (
      <View>
        {newDay ? (
          <Text variant="caption" color="textSecondary" align="center" style={styles.day}>
            {isSameDay(dayOf(item.at), now) ? t('time.today') : longDate(item.at)}
          </Text>
        ) : null}
        <Animated.View entering={fresh ? FadeIn.duration(240) : undefined} style={[styles.side, mine ? styles.sideUser : styles.sideFil, prev?.role === item.role && !newDay ? styles.tight : styles.loose]}>
          <Pressable
            testID={`ask-turn-${item.role}`}
            depth="subtle"
            haptic="none"
            delayLongPress={280}
            onLongPress={() => {
              haptics.press();
              void copyText(item.text, t('chat.copied'));
            }}
            accessibilityRole="text"
            accessibilityLabel={`${mine ? t('bubble.you') : 'Fil'}: ${item.text}${t('bubble.at', { time: clock(item.at) })}`}
            accessibilityHint={t('ask.copyHint')}
            style={[styles.turn, mine ? styles.user : item.notice ? styles.notice : styles.fil]}
          >
            <Text variant="body" tint={mine ? colors.onPrimary : item.notice ? colors.textSecondary : colors.textPrimary}>
              {item.text}
            </Text>
          </Pressable>
          {item.remembered?.length && person ? (
            <Pressable testID="ask-remembered" depth="subtle" onPress={() => router.push({ pathname: '/person/[id]', params: { id: person.id } })} accessibilityRole="link" style={styles.remembered}>
              <Icon name="bookmark" size={12} color="secondary" />
              <Text variant="caption" color="textSecondary" style={styles.rememberedText}>
                {t('ask.remembered', { name: person.name, facts: item.remembered.join(' · ') })}
              </Text>
            </Pressable>
          ) : null}
          {showTime ? (
            <Text variant="caption" color="textTertiary" style={styles.time}>
              {clock(item.at)}
            </Text>
          ) : null}
        </Animated.View>
      </View>
    );
  };

  return (
    <Screen
      back
      scroll={false}
      keyboard
      navTitle={t('ask.nav')}
      navSubtitle={person ? t('ask.about', { name: person.name }) : undefined}
      testID="screen-ask"
      actions={turns.length ? <IconButton testID="ask-clear" icon="trash-2" label={t('ask.clear')} variant="filled" onPress={() => void clear()} /> : null}
      footer={
        <View style={styles.composer}>
          {choices.length ? (
            <View style={styles.bleed}>
              <ChipRow style={styles.pad}>
                <Chip testID="ask-thread-general" label={t('ask.general')} selected={personId === null} onPress={() => setSelectedId(null)} />
                {choices.map((p) => (
                  <Chip key={p.id} testID={`ask-thread-${p.id}`} label={t('ask.about', { name: p.name })} selected={personId === p.id} onPress={() => setSelectedId(p.id)} />
                ))}
              </ChipRow>
            </View>
          ) : null}
          {locked ? (
            <View style={styles.locked} testID="ask-locked">
              <Icon name="lock" size={16} tint={colors.gold} />
              <Text variant="small" color="textSecondary" style={styles.lockedText}>
                {t('ask.locked')}
              </Text>
              <Button testID="ask-locked-plans" label={t('plans.see')} icon="star" size="sm" onPress={() => router.push('/plans')} />
            </View>
          ) : (
            <View style={styles.inputRow}>
              <TextInput
                testID="ask-input"
                value={draft}
                onChangeText={(text) => {
                  setDraft(text);
                  if (text.trim()) noteTyping(personId);
                }}
                placeholder={person ? t('ask.placeholderPerson', { name: person.name }) : t('ask.placeholder')}
                placeholderTextColor={colors.textTertiary}
                selectionColor={colors.primary}
                multiline
                maxLength={MESSAGE_MAX}
                maxFontSizeMultiplier={maxFontScale}
                // The placeholder ("Ask Fil about Maya…") is read after this label: naming the person here too read it twice.
                accessibilityLabel={t('ask.inputA11y')}
                inputAccessoryViewID={doneBar.id}
                {...enterToSend(() => {
                  if (draft.trim()) send(draft);
                })}
                style={styles.input}
              />
              {doneBar.bar}
              <MicButton
                testID="ask-mic"
                value={draft}
                onChange={(text) => {
                  setDraft(text);
                  if (text.trim()) noteTyping(personId);
                }}
              />
              <IconButton testID="ask-send" icon="arrow-up" label={t('ask.send')} variant="filled" tint={draft.trim() ? colors.primary : colors.textTertiary} disabled={!draft.trim()} onPress={() => send(draft)} />
            </View>
          )}
        </View>
      }
    >
      <View style={styles.fill}>
        <FlatList
          ref={list}
          testID="ask-list"
          inverted
          data={data}
          extraData={now}
          keyExtractor={(turn) => turn.id}
          renderItem={renderTurn}
          contentContainerStyle={[styles.list, turns.length === 0 && styles.listEmpty]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          initialNumToRender={20}
          onScroll={onScroll}
          scrollEventThrottle={64}
          // Inverted: the header sits under the latest message, the footer above the oldest.
          ListHeaderComponent={
            locked ? null : (
            <View style={styles.below}>
              {busy ? <FilThinking phrases={PHRASES.ask} compact skeleton={false} /> : null}
              {thread.status === 'error' && thread.error && pending.length ? <ErrorState error={thread.error} onRetry={() => answerNow(personId)} /> : null}
              {thread.status === 'idle' && pending.length ? (
                <View style={styles.unanswered} testID="ask-unanswered">
                  <Text variant="small" color="textSecondary">
                    {t('ask.unanswered')}
                  </Text>
                  <Button label={t('ask.answerNow')} icon="refresh-cw" size="sm" variant="secondary" onPress={() => answerNow(personId)} />
                </View>
              ) : null}
              {named.length && !busy ? (
                <View style={styles.starters}>
                  {named.map((p) => (
                    <Chip key={p.id} testID={`ask-open-${p.id}`} icon="message-square" label={t('ask.openAbout', { name: p.name })} onPress={() => setSelectedId(p.id)} />
                  ))}
                </View>
              ) : null}
              {last?.role === 'fil' && !last.notice && last.suggestions?.length && !busy ? (
                <View style={styles.starters}>
                  {last.suggestions.map((s) => (
                    <Chip key={s} label={s} onPress={() => send(s)} />
                  ))}
                </View>
              ) : null}
            </View>
            )
          }
          ListFooterComponent={
            <View style={styles.hero}>
              <Fil mood={thread.status === 'loading' ? 'thinking' : 'happy'} size={84} />
              <Text variant="title" align="center">
                {t('ask.title')}
              </Text>
              <Text variant="body" color="textSecondary" align="center">
                {person ? t('ask.bodyPerson', { name: person.name }) : t('ask.body')}
              </Text>
              {turns.length === 0 && !busy && !locked ? (
                <View style={styles.starters}>
                  {starters.map((s) => (
                    <Chip key={s} label={s} onPress={() => send(s)} />
                  ))}
                </View>
              ) : null}
            </View>
          }
        />
        {away ? (
          <View style={styles.jump} pointerEvents="box-none">
            <IconButton testID="ask-latest" icon="arrow-down" label={t('ask.latest')} variant="filled" onPress={toLatest} />
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { paddingVertical: space.md },
  listEmpty: { flexGrow: 1, justifyContent: 'center' },
  hero: { alignItems: 'center', gap: space.sm, paddingBottom: space.md },
  starters: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center', marginTop: space.md },
  day: { marginTop: space.lg, marginBottom: space.xs },
  side: { maxWidth: '86%', gap: 4 },
  sideUser: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  sideFil: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  loose: { marginTop: space.md },
  tight: { marginTop: 4 },
  turn: { paddingHorizontal: space.lg, paddingVertical: space.md, borderRadius: radius.lg },
  user: { backgroundColor: colors.primary, borderBottomRightRadius: 6 },
  fil: { backgroundColor: colors.surfaceElevated, borderBottomLeftRadius: 6 },
  notice: { backgroundColor: colors.surface, borderBottomLeftRadius: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  time: { paddingHorizontal: space.xs },
  remembered: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.xs },
  rememberedText: { flexShrink: 1 },
  locked: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'rgba(242,196,109,0.35)' },
  lockedText: { flex: 1 },
  below: { gap: space.md, marginTop: space.md },
  unanswered: { alignItems: 'center', gap: space.sm },
  jump: { position: 'absolute', right: 0, bottom: space.sm },
  composer: { gap: space.sm, paddingBottom: space.xs },
  bleed: { marginHorizontal: -space.xl },
  pad: { paddingHorizontal: space.xl },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  input: { ...type.body, flex: 1, color: colors.textPrimary, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md, maxHeight: 120, minHeight: 48 },
});
