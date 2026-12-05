/**
 * Reply suggestions as a swipeable deck. Tap to copy, long-press for Fil's
 * reasoning, edit inline, favorite, thumbs up or down. Copying and voting teach
 * Fil the user's style; copying also offers to log the message as sent (which
 * powers timing signals).
 */
import React, { useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, size, space } from '@/design/layout';
import { useDesktop } from '@/design/responsive';
import { fonts, maxFontScale, type } from '@/design/typography';
import type { ReplyStyle } from '@/domain/types';
import { copyText } from '@/services/clipboard';
import { haptics } from '@/services/haptics';
import { useHistoryStore } from '@/state/historyStore';
import { usePeopleStore } from '@/state/peopleStore';
import { usePollsStore } from '@/state/pollsStore';
import { router } from 'expo-router';
import { useProfileStore } from '@/state/profileStore';
import { toast } from '@/state/toastStore';
import { makeId } from '@/utils/id';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { useKeyboardDoneBar } from '@/ui/KeyboardDoneBar';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';
import { cardAfterDrag } from './deckSnap';

export interface Suggestion {
  style: ReplyStyle | string;
  text: string;
  why: string;
  /** Optional label override (e.g. an opener's hook). */
  label?: string;
}

const STYLE_META: Record<string, { label: string; color: string }> = {
  safe: { get label() { return t('deck.safe'); }, color: colors.positive },
  playful: { get label() { return t('deck.playful'); }, color: colors.secondary },
  bold: { get label() { return t('deck.bold'); }, color: colors.accent },
};

interface DeckProps {
  suggestions: Suggestion[];
  personId?: string;
  /** Offer "log as sent" after copy (only for messages meant for this person). */
  logToConversation?: boolean;
  /** `list` stacks every card so all options are visible at once. */
  layout?: 'carousel' | 'list';
  /** Called on a thumbs down, so the screen can avoid that text next time. */
  onDislike?: (text: string) => void;
  /** Fresh suggestions, offered right after a thumbs down. */
  onMore?: () => void;
  /** Offer "ask my friends" (a poll on which one to send); on unless the cards aren't alternatives. */
  poll?: boolean;
}

/** "Ask my friends": opens the poll screen with these cards and the message they answer. */
function AskFriends({ suggestions, personId }: { suggestions: Suggestion[]; personId?: string }): React.ReactElement {
  const open = () => {
    const person = personId ? usePeopleStore.getState().people.find((p) => p.id === personId) : undefined;
    const last = person ? [...person.messages].reverse().find((m) => m.from === 'them' && m.text.trim()) : undefined;
    usePollsStore.getState().setDraft({ options: suggestions.map((s) => s.text), context: last?.text ?? '', personId });
    router.push('/poll/new');
  };
  return <Button testID="deck-ask-friends" label={t('poll.ask')} icon="users" variant="ghost" size="sm" onPress={open} />;
}

export function SuggestionDeck({ suggestions, personId, logToConversation = true, layout = 'carousel', onDislike, onMore, poll = true }: DeckProps): React.ReactElement {
  const askFriends = poll && suggestions.filter((s) => s.text.trim()).length >= 2 ? <AskFriends suggestions={suggestions.filter((s) => s.text.trim())} personId={personId} /> : null;
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(width - space.xl * 2, size.contentMax) - 24;
  const [page, setPage] = useState(0);
  const interval = cardWidth + space.md;
  const scroller = useRef<ScrollView>(null);
  const dragFrom = useRef(0);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const p = Math.round(e.nativeEvent.contentOffset.x / interval);
    if (p !== page) {
      setPage(p);
      haptics.selection();
    }
  };

  // Android went back to the same card after a thumb swipe (measured: it ignored
  // the swipe's speed and took the nearest card). The card is chosen here instead.
  const turn =
    Platform.OS === 'android'
      ? {
          onScrollBeginDrag: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
            dragFrom.current = Math.round(e.nativeEvent.contentOffset.x / interval);
          },
          onScrollEndDrag: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
            const to = cardAfterDrag(dragFrom.current, e.nativeEvent.contentOffset.x, interval, suggestions.length);
            // Once the list has started its own landing, so that this one wins.
            requestAnimationFrame(() => scroller.current?.scrollTo({ x: to * interval, animated: true }));
          },
        }
      : { snapToInterval: interval, decelerationRate: 'fast' as const };

  // A computer shows them all, one under the other: no swiping with a mouse.
  if (layout === 'list' || desktop) {
    return (
      <View style={styles.list} accessibilityLabel={t('deck.a11y')}>
        {suggestions.map((s, i) => (
          <Animated.View key={`${s.style}-${i}-${s.text.slice(0, 12)}`} entering={FadeInDown.delay(i * 70).duration(320)}>
            <SuggestionCard suggestion={s} width="100%" personId={personId} logToConversation={logToConversation} index={i} onDislike={onDislike} onMore={onMore} />
          </Animated.View>
        ))}
        {askFriends}
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <ScrollView
        ref={scroller}
        horizontal
        {...turn}
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={32}
        contentContainerStyle={styles.row}
        style={styles.bleed}
        keyboardShouldPersistTaps="handled"
        accessibilityLabel={t('deck.a11y')}
      >
        {suggestions.map((s, i) => (
          <Animated.View key={`${s.style}-${i}-${s.text.slice(0, 12)}`} entering={FadeInDown.delay(i * 70).duration(320)}>
            <SuggestionCard suggestion={s} width={cardWidth} personId={personId} logToConversation={logToConversation} index={i} onDislike={onDislike} onMore={onMore} />
          </Animated.View>
        ))}
      </ScrollView>
      {suggestions.length > 1 ? (
        <View style={styles.dots} aria-hidden>
          {suggestions.map((s, i) => (
            <View key={`dot-${i}-${s.style}`} style={[styles.dot, i === page && styles.dotActive]} />
          ))}
        </View>
      ) : null}
      {askFriends}
    </View>
  );
}

interface CardProps extends Pick<DeckProps, 'personId' | 'onDislike' | 'onMore'> {
  suggestion: Suggestion;
  width: number | '100%';
  logToConversation: boolean;
  index: number;
}

function SuggestionCard({ suggestion, width, personId, logToConversation, index, onDislike, onMore }: CardProps): React.ReactElement {
  const meta = STYLE_META[suggestion.style] ?? { label: suggestion.style, color: colors.primary };
  const [text, setText] = useState(suggestion.text);
  const [editing, setEditing] = useState(false);
  const [showWhy, setShowWhy] = useState(false);
  const doneBar = useKeyboardDoneBar();
  const isFav = useHistoryStore((s) => s.favorites.some((f) => f.text === text));
  const toggleFavorite = useHistoryStore((s) => s.toggleFavorite);
  const recordPick = useProfileStore((s) => s.recordPick);
  const recordDislike = useProfileStore((s) => s.recordDislike);
  const [vote, setVote] = useState<'up' | 'down' | null>(null);
  const addMessages = usePeopleStore((s) => s.addMessages);
  const personName = usePeopleStore((s) => s.people.find((p) => p.id === personId)?.name);

  const style = suggestion.style === 'safe' || suggestion.style === 'playful' || suggestion.style === 'bold' ? suggestion.style : undefined;

  const like = () => {
    if (vote) return;
    setVote('up');
    if (style) recordPick(style);
    toast.success(t('deck.liked'));
  };

  const dislike = () => {
    if (vote) return;
    setVote('down');
    if (style) recordDislike(style);
    onDislike?.(text);
    toast.success(t('deck.disliked'), onMore ? { label: t('deck.more'), onPress: onMore } : undefined);
  };

  const copy = async () => {
    const ok = await copyText(text, personName && logToConversation ? t('deck.copied') : t('clipboard.copied'));
    if (!ok) return;
    if (style) recordPick(style, text, personId);
    if (personId && personName && logToConversation) {
      toast.success(t('deck.sentIt'), {
        label: t('deck.logSent'),
        onPress: () => {
          addMessages(personId, [{ id: makeId('m'), from: 'me', text, at: new Date().toISOString(), timeKnown: true, source: 'manual', fil: style }]);
          toast.success(t('deck.logged', { name: personName }));
        },
      });
    }
  };

  return (
    <View style={[styles.card, { width }]} testID={`suggestion-${index}`}>
      <View style={styles.cardHead}>
        <View style={[styles.stylePill, { backgroundColor: `${meta.color}22` }]}>
          <Text variant="caption" tint={meta.color} style={styles.pillText}>
            {suggestion.label ?? meta.label}
          </Text>
        </View>
        <View style={styles.flex} />
        <IconButton testID={`like-${index}`} icon="thumbs-up" label={t('deck.like')} tint={vote === 'up' ? colors.positive : colors.textTertiary} onPress={like} disabled={vote === 'down'} />
        <IconButton testID={`dislike-${index}`} icon="thumbs-down" label={t('deck.dislike')} tint={vote === 'down' ? colors.negative : colors.textTertiary} onPress={dislike} disabled={vote === 'up'} />
        <IconButton testID={`fav-${index}`} icon="star" label={isFav ? t('deck.unfav') : t('deck.fav')} tint={isFav ? colors.warning : colors.textTertiary} onPress={() => { const on = toggleFavorite(text, personId); toast.success(on ? t('deck.saved') : t('deck.removed')); }} />
        <IconButton testID={`edit-${index}`} icon={editing ? 'check' : 'edit-2'} label={editing ? t('deck.doneEditing') : t('common.edit')} color="textSecondary" onPress={() => setEditing((e) => !e)} />
      </View>
      {editing ? (
        <>
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            autoFocus
            selectionColor={colors.primary}
            maxFontSizeMultiplier={maxFontScale}
            accessibilityLabel={t('deck.editA11y')}
            inputAccessoryViewID={doneBar.id}
            style={styles.editor}
          />
          {doneBar.bar}
        </>
      ) : (
        <Pressable
          depth="subtle"
          haptic="none"
          onPress={copy}
          onLongPress={() => {
            haptics.press();
            setShowWhy((v) => !v);
          }}
          accessibilityLabel={t('deck.cardA11y', { style: meta.label, text })}
          accessibilityHint={t('deck.cardHint')}
          style={styles.textArea}
        >
          <Text variant="body" style={styles.text}>
            {text}
          </Text>
        </Pressable>
      )}
      {showWhy ? (
        <Animated.View entering={FadeIn} style={styles.why}>
          <Text variant="small" color="textSecondary">
            {suggestion.why}
          </Text>
        </Animated.View>
      ) : null}
      <View style={styles.cardFoot}>
        <Button testID={`why-${index}`} label={showWhy ? t('deck.hideWhy') : t('deck.why')} variant="ghost" size="sm" onPress={() => setShowWhy((v) => !v)} />
        <View style={styles.flex} />
        <Button testID={`copy-${index}`} label={t('common.copy')} icon="copy" size="sm" onPress={copy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.md },
  wrap: { gap: space.md },
  bleed: { marginHorizontal: -space.xl },
  row: { paddingHorizontal: space.xl, gap: space.md },
  card: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    minHeight: 220,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: -space.xs, marginRight: -space.sm },
  stylePill: { paddingHorizontal: space.sm + 2, paddingVertical: 3, borderRadius: radius.full },
  pillText: { fontFamily: fonts.semibold, letterSpacing: 0.6, textTransform: 'uppercase', fontSize: 11 },
  flex: { flex: 1 },
  textArea: { flexGrow: 1 },
  text: { fontSize: 17, lineHeight: 25 },
  editor: { ...type.body, fontSize: 17, lineHeight: 25, color: colors.textPrimary, minHeight: 90, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary, textAlignVertical: 'top' },
  why: { padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface },
  cardFoot: { flexDirection: 'row', alignItems: 'center', marginLeft: -space.md },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.surfaceHigh },
  dotActive: { backgroundColor: colors.primary, width: 18 },
});
