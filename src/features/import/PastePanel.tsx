import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, personColor } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { parseConversation, UNKNOWN_SPEAKER, type ParseResult } from '@/domain/parser';
import { pickChatFile } from '@/services/chatFile';
import { readClipboard } from '@/services/clipboard';
import { toast } from '@/state/toastStore';
import { Button } from '@/ui/Button';
import { Chip, ChipRow } from '@/ui/Chip';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { t } from '@/i18n';
import { newTurn, TurnsComposer, type Turn } from './TurnsComposer';

export interface PasteState {
  text: string;
  /** Which labeled speaker is the user. */
  me: string | null;
  /** Per-line overrides for unlabeled lines: index -> is me. */
  flips: Record<number, boolean>;
  /** Who wrote the lines that carry no name (pasted as is): them unless the user says otherwise. */
  unlabeled?: 'me' | 'them';
  /** Typed message by message (the default), or pasted in one block. */
  entry?: 'turns' | 'paste';
  turns?: Turn[];
}

/** Where a new conversation starts: shared text opens as pasted, anything else message by message. */
export function initialPaste(text: string): PasteState {
  return { text, me: null, flips: {}, entry: text ? 'paste' : 'turns', turns: [newTurn('them')] };
}

export function usePasteParse(state: PasteState): ParseResult {
  return useMemo(() => parseConversation(state.text), [state.text]);
}

/** Resolves who sent each parsed line, applying the user's choices. */
export function resolveSpeakers(parsed: ParseResult, state: PasteState): ('me' | 'them')[] {
  return parsed.lines.map((l, i) => {
    const flip = state.flips[i];
    if (flip !== undefined) return flip ? 'me' : 'them';
    if (l.speaker === UNKNOWN_SPEAKER) return state.unlabeled ?? 'them';
    return l.speaker === (state.me ?? parsed.guessedMe) ? 'me' : 'them';
  });
}

/** The messages as the user gave them, whichever way they were entered. */
export function pastedMessages(parsed: ParseResult, state: PasteState): { from: 'me' | 'them'; text: string; at?: string }[] {
  if (state.entry === 'turns') {
    return (state.turns ?? []).filter((tu) => tu.text.trim()).map((tu) => ({ from: tu.from, text: tu.text.trim() }));
  }
  const speakers = resolveSpeakers(parsed, state);
  return parsed.lines.map((l, i) => ({ from: speakers[i] ?? 'them', text: l.text, at: l.at }));
}

interface PastePanelProps {
  state: PasteState;
  onChange: (next: PasteState) => void;
  /** The other person's name, when known, for "who wrote this". */
  name?: string;
  /** Their photo and color, when they're already in Fil. */
  person?: { photoUri?: string; hue?: number };
}

export function PastePanel({ state, onChange, name, person }: PastePanelProps): React.ReactElement {
  const parsed = usePasteParse(state);
  const speakers = resolveSpeakers(parsed, state);
  const me = state.me ?? parsed.guessedMe;
  const hasUnknown = parsed.lines.some((l) => l.speaker === UNKNOWN_SPEAKER);

  if (state.entry === 'turns') {
    return (
      <View style={styles.wrap}>
        <TurnsComposer turns={state.turns?.length ? state.turns : [newTurn('them')]} onChange={(turns) => onChange({ ...state, turns })} name={name} person={person} />
        <Button testID="turns-paste" label={t('turns.pasteInstead')} icon="clipboard" variant="ghost" size="sm" style={styles.start} onPress={() => onChange({ ...state, entry: 'paste' })} />
      </View>
    );
  }

  // Back to one field per message: what was pasted comes along, as bubbles to edit.
  const typeInstead = () => {
    const typed = (state.turns ?? []).some((tu) => tu.text.trim());
    const turns = !typed && parsed.lines.length > 0 ? parsed.lines.map((l, i) => newTurn(speakers[i] ?? 'them', l.text)) : state.turns;
    onChange({ ...state, entry: 'turns', turns });
  };

  return (
    <View style={styles.wrap}>
      <Button testID="paste-turns" label={t('turns.typeInstead')} icon="message-circle" variant="ghost" size="sm" style={styles.start} onPress={typeInstead} />
      <TextField
        testID="paste-input"
        label={t('paste.label')}
        placeholder={t('paste.placeholder')}
        value={state.text}
        onChangeText={(text) => onChange({ ...state, text, flips: {} })}
        multiline
        minHeight={160}
        autoCorrect={false}
        hint={t('paste.hint')}
      />
      {hasUnknown ? (
        // Pasted as is, without names: one tap says who wrote it; bubbles can still be switched one by one.
        <View style={styles.gap} testID="paste-who">
          <Text variant="label" color="textSecondary">
            {t('paste.whoWrote')}
          </Text>
          <ChipRow scroll={false}>
            <Chip testID="paste-who-them" label={name || t('paste.them')} icon="user" selected={(state.unlabeled ?? 'them') === 'them'} onPress={() => onChange({ ...state, unlabeled: 'them', flips: {} })} />
            <Chip testID="paste-who-me" label={t('paste.whoMe')} icon="smile" selected={state.unlabeled === 'me'} onPress={() => onChange({ ...state, unlabeled: 'me', flips: {} })} />
          </ChipRow>
        </View>
      ) : null}
      <Button
        label={t('paste.fromClipboard')}
        icon="clipboard"
        variant="secondary"
        size="sm"
        style={styles.start}
        onPress={async () => {
          const text = await readClipboard();
          if (text) onChange({ ...state, text, flips: {} });
        }}
      />
      <View style={styles.file}>
        <Button
          testID="paste-file"
          label={t('paste.fromFile')}
          icon="file-text"
          variant="soft"
          size="sm"
          style={styles.start}
          onPress={async () => {
            const picked = await pickChatFile();
            if (picked.ok) {
              onChange({ ...state, text: picked.text, me: null, flips: {} });
              toast.success(t('paste.fileLoaded', { name: picked.name }));
            } else if (picked.reason === 'unreadable') {
              toast.error(t('paste.fileError'));
            }
          }}
        />
        <Text variant="caption" color="textTertiary">
          {t('paste.fileHint')}
        </Text>
      </View>
      {parsed.speakers.length > 0 ? (
        <View style={styles.gap}>
          <Text variant="label" color="textSecondary">
            {t('paste.whichYou')}
          </Text>
          <View style={styles.bleed}>
            <ChipRow style={styles.pad}>
              {parsed.speakers.map((s) => (
                <Chip key={s} label={s} selected={me === s} onPress={() => onChange({ ...state, me: s, flips: {} })} />
              ))}
            </ChipRow>
          </View>
        </View>
      ) : null}
      {parsed.lines.length > 0 ? (
        <View style={styles.gap}>
          <Text variant="label" color="textSecondary">
            {t('paste.count', { count: parsed.lines.length })}{parsed.timed ? t('paste.withTimes') : ''}.{hasUnknown || parsed.speakers.length === 0 ? t('paste.tapSwitch') : ''}
          </Text>
          <View style={styles.preview}>
            {parsed.lines.slice(0, 40).map((l, i) => {
              const mine = speakers[i] === 'me';
              return (
                <Pressable
                  key={`${i}-${l.text.slice(0, 10)}`}
                  depth="subtle"
                  haptic="selection"
                  onPress={() => onChange({ ...state, flips: { ...state.flips, [i]: !mine } })}
                  accessibilityLabel={t('paste.bubbleA11y', { who: mine ? t('paste.you') : t('paste.them'), text: l.text })}
                  style={[styles.bubble, mine ? styles.mine : [styles.theirs, { backgroundColor: personColor(person?.hue) }]]}
                >
                  <Text variant="small" tint={colors.onPrimary} numberOfLines={3}>
                    {l.text}
                  </Text>
                </Pressable>
              );
            })}
            {parsed.lines.length > 40 ? (
              <Text variant="caption" color="textTertiary" align="center">
                {t('paste.more', { count: parsed.lines.length - 40 })}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.lg },
  file: { gap: space.xs },
  start: { alignSelf: 'flex-start' },
  gap: { gap: space.sm },
  bleed: { marginHorizontal: -space.xl },
  pad: { paddingHorizontal: space.xl },
  preview: { gap: space.xs + 2, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.bgDeep, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  bubble: { maxWidth: '84%', paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surfaceElevated },
});
