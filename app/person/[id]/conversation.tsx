import React, { useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { colors, personColor } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { maxFontScale, type } from '@/design/typography';
import { APP_LABEL, type Message, type Speaker } from '@/domain/types';
import { EmptyState } from '@/fil/States';
import { MessageBubble } from '@/features/conversation/MessageBubble';
import { DoubleTextNote } from '@/features/radar/RadarParts';
import { doubleTextAdvice } from '@/domain/doubleText';
import { analyzeSignals } from '@/domain/signals';
import { useNow } from '@/hooks/useNow';
import { copyText } from '@/services/clipboard';
import { haptics } from '@/services/haptics';
import { usePeopleStore, usePerson } from '@/state/peopleStore';
import { enterToSend } from '@/ui/enterToSend';
import { toast } from '@/state/toastStore';
import { makeId } from '@/utils/id';
import { isSameDay, longDate } from '@/utils/time';
import { Text } from '@/ui/Text';
import { t, tn } from '@/i18n';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { useKeyboardDoneBar } from '@/ui/KeyboardDoneBar';
import { Screen } from '@/ui/Screen';
import { Divider, Row } from '@/ui/Section';
import { Sheet } from '@/ui/Sheet';
import { TextField } from '@/ui/TextField';

export default function ConversationScreen(): React.ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const person = usePerson(id);
  const addMessages = usePeopleStore((s) => s.addMessages);
  const updateMessage = usePeopleStore((s) => s.updateMessage);
  const removeMessage = usePeopleStore((s) => s.removeMessage);
  const restoreMessage = usePeopleStore((s) => s.restoreMessage);
  // A new message scrolls the list down, and so does any growth while the
  // latest messages are in view (first render, keyboard, batches still
  // rendering). Editing or starring an old one higher up keeps the place.
  const shownCount = useRef(-1);
  const atEnd = useRef(true);
  const [from, setFrom] = useState<Speaker>('them');
  const [draft, setDraft] = useState('');
  const doneBar = useKeyboardDoneBar();
  const [selected, setSelected] = useState<Message | null>(null);
  const [editText, setEditText] = useState('');
  const [editing, setEditing] = useState(false);
  const list = useRef<FlatList<Message>>(null);
  const now = useNow();
  const messages = person?.messages;
  // Before the user logs another message of their own: is the last one still waiting?
  const guard = useMemo(() => (person && messages ? doubleTextAdvice(analyzeSignals(messages, now), person.name) : null), [messages, now, person]);

  if (!person)
    return (
      <Screen back>
        <EmptyState mood="worried" title={t('common.personNotFound')} body={t('common.maybeDeleted')} />
      </Screen>
    );

  const log = () => {
    const text = draft.trim();
    if (!text) return;
    const msg: Message = { id: makeId('m'), from, text, at: new Date().toISOString(), timeKnown: true, source: 'manual' };
    const added = addMessages(person.id, [msg]);
    if (added === 0) toast.info(t('chat.duplicate'));
    haptics.tap();
    setDraft('');
    // Most people log their reply right after the other person's message.
    setFrom(from === 'them' ? 'me' : 'them');
  };

  const newDayAt = (i: number): boolean => {
    const m = person.messages[i];
    const prev = person.messages[i - 1];
    return !!m && m.timeKnown && (!prev || !prev.timeKnown || !isSameDay(new Date(prev.at), new Date(m.at)));
  };
  const theirs = from === 'them';

  const composer = (
    <View style={styles.composer}>
      {!theirs && guard && (guard.state === 'wait' || guard.state === 'stop') ? <DoubleTextNote dt={guard} testID="double-text-guard" /> : null}
      <View style={styles.tools}>
        <Button
          label={t('chat.writeWithFil')}
          icon="feather"
          variant="soft"
          size="sm"
          onPress={() => router.push({ pathname: '/reply', params: { personId: person.id, purpose: 'reply' } })}
        />
        <Button
          label={t('person.import')}
          icon="image"
          variant="ghost"
          size="sm"
          onPress={() => router.push({ pathname: '/import', params: { personId: person.id, mode: 'screenshot' } })}
        />
      </View>
      <View style={styles.inputRow}>
        <Pressable
          testID="composer-who"
          haptic="selection"
          onPress={() => setFrom(theirs ? 'me' : 'them')}
          accessibilityLabel={t('chat.switchWho', { who: theirs ? person.name : t('chat.me') })}
          style={[styles.who, theirs ? [styles.whoTheirs, { backgroundColor: personColor(person.hue), borderColor: personColor(person.hue) }] : styles.whoMine]}
        >
          <Text variant="label" tint={colors.onPrimary} numberOfLines={1} style={styles.whoLabel}>
            {theirs ? person.name : t('chat.me')}
          </Text>
          <Icon name="repeat" size={12} tint={colors.onPrimary} />
        </Pressable>
        <TextInput
          testID="composer-input"
          value={draft}
          onChangeText={setDraft}
          placeholder={theirs ? t('chat.logTheirs', { name: person.name }) : t('chat.logMine')}
          placeholderTextColor={colors.textTertiary}
          selectionColor={colors.primary}
          multiline
          maxFontSizeMultiplier={maxFontScale}
          accessibilityLabel={t('chat.inputA11y')}
          inputAccessoryViewID={doneBar.id}
          {...enterToSend(log)}
          style={styles.input}
        />
        {doneBar.bar}
        <IconButton
          testID="composer-send"
          icon="arrow-up"
          label={t('chat.add')}
          variant="filled"
          color={draft.trim() ? 'onPrimary' : 'textTertiary'}
          onPress={log}
          disabled={!draft.trim()}
          style={draft.trim() ? styles.sendActive : undefined}
        />
      </View>
    </View>
  );

  return (
    <Screen
      back
      scroll={false}
      keyboard
      navTitle={person.name}
      navSubtitle={person.messages.length ? t('chat.navSub', { count: tn('preview.count_one', 'preview.count_other', person.messages.length), app: APP_LABEL[person.channel] }) : APP_LABEL[person.channel]}
      testID="screen-conversation"
      // Always there: the very first message can be typed in, not only imported.
      footer={composer}
    >
      {person.messages.length === 0 ? (
        <EmptyState
          compact
          title={t('chat.empty.title')}
          body={t('chat.empty.body')}
          action={{
            label: t('chat.empty.add'),
            icon: 'image',
            onPress: () => router.push({ pathname: '/import', params: { personId: person.id, mode: 'screenshot' } }),
          }}
          secondary={{ label: t('chat.empty.paste'), onPress: () => router.push({ pathname: '/import', params: { personId: person.id, mode: 'paste' } }) }}
        />
      ) : (
        <FlatList
          ref={list}
          data={person.messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            atEnd.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 120;
          }}
          scrollEventThrottle={64}
          onLayout={() => {
            if (atEnd.current) requestAnimationFrame(() => list.current?.scrollToEnd({ animated: false }));
          }}
          onContentSizeChange={() => {
            const count = person.messages.length;
            const added = count > shownCount.current;
            if (added || atEnd.current) {
              const animated = added && shownCount.current >= 0;
              atEnd.current = true;
              requestAnimationFrame(() => list.current?.scrollToEnd({ animated }));
            }
            shownCount.current = count;
          }}
          renderItem={({ item, index }) => {
            const next = person.messages[index + 1];
            const newDay = newDayAt(index);
            const first = newDay || index === 0 || person.messages[index - 1]?.from !== item.from;
            const last = !next || next.from !== item.from || newDayAt(index + 1);
            return (
              <>
                {newDay ? (
                  <View style={styles.day}>
                    <Text variant="caption" color="textSecondary">
                      {isSameDay(new Date(item.at), new Date()) ? t('time.today') : longDate(item.at)}
                    </Text>
                  </View>
                ) : null}
                <MessageBubble
                  message={item}
                  name={person.name}
                  photoUri={person.photoUri}
                  hue={person.hue}
                  first={first}
                  last={last}
                  onLongPress={() => {
                    haptics.press();
                    setSelected(item);
                    setEditText(item.text);
                    setEditing(false);
                  }}
                />
              </>
            );
          }}
        />
      )}
      <Sheet visible={!!selected} onClose={() => setSelected(null)} title={editing ? t('chat.editMessage') : t('chat.message')}>
        {selected && editing ? (
          <View style={styles.editGap}>
            <TextField value={editText} onChangeText={setEditText} multiline minHeight={100} autoFocus accessibilityLabel={t('chat.textA11y')} />
            <Button
              label={t('common.save')}
              full
              onPress={() => {
                if (editText.trim()) updateMessage(person.id, selected.id, { text: editText.trim() });
                setSelected(null);
              }}
            />
          </View>
        ) : selected ? (
          <View>
            <Row
              icon="copy"
              label={t('common.copy')}
              onPress={() => {
                void copyText(selected.text, t('chat.copied'));
                setSelected(null);
              }}
            />
            {selected.from === 'them' ? (
              <>
                <Divider inset={46} />
                <Row
                  testID="chat-decode"
                  icon="search"
                  label={t('chat.decode')}
                  description={t('chat.decodeHint')}
                  onPress={() => {
                    const text = selected.text;
                    setSelected(null);
                    router.push({ pathname: '/decode', params: { personId: person.id, text } });
                  }}
                />
              </>
            ) : null}
            <Divider inset={46} />
            <Row
              icon={selected.starred ? 'star' : 'star'}
              label={selected.starred ? t('chat.unstar') : t('chat.star')}
              onPress={() => {
                updateMessage(person.id, selected.id, { starred: !selected.starred });
                setSelected(null);
              }}
            />
            <Divider inset={46} />
            <Row
              icon="repeat"
              label={selected.from === 'me' ? t('chat.sentBy', { name: person.name }) : t('chat.sentByMe')}
              description={t('chat.fixWho')}
              onPress={() => {
                updateMessage(person.id, selected.id, { from: selected.from === 'me' ? 'them' : 'me' });
                setSelected(null);
              }}
            />
            <Divider inset={46} />
            <Row icon="edit-2" label={t('chat.editText')} onPress={() => setEditing(true)} />
            <Divider inset={46} />
            <Row
              icon="trash-2"
              label={t('chat.delete')}
              destructive
              onPress={() => {
                const removed = selected;
                const at = person.messages.findIndex((m) => m.id === removed.id);
                removeMessage(person.id, removed.id);
                setSelected(null);
                toast.info(t('chat.deleted'), { label: t('menu.undo'), onPress: () => restoreMessage(person.id, removed, at) });
              }}
            />
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: space.lg },
  composer: { gap: space.sm, paddingBottom: space.xs },
  tools: { flexDirection: 'row', gap: space.xs, alignItems: 'center' },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  who: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 44,
    maxWidth: 116,
    paddingLeft: space.sm,
    paddingRight: space.md,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  // Their color says who it is: no photo needed (it would vanish on the same color).
  whoTheirs: { paddingLeft: space.md },
  whoMine: { backgroundColor: colors.primary, borderColor: colors.primary, paddingLeft: space.md },
  whoLabel: { flexShrink: 1 },
  input: {
    ...type.body,
    flex: 1,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
    paddingTop: 11,
    paddingBottom: 11,
    maxHeight: 120,
    minHeight: 44,
  },
  sendActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  editGap: { gap: space.md },
  day: {
    alignSelf: 'center',
    marginTop: space.xl,
    marginBottom: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
  },
});
