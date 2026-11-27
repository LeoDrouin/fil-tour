import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View, type TextInput } from 'react-native';
import { colors, personColor, theirHue } from '@/design/colors';
import { space } from '@/design/layout';
import type { Speaker } from '@/domain/types';
import { Avatar } from '@/ui/Avatar';
import { Chip, ChipRow } from '@/ui/Chip';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { makeId } from '@/utils/id';
import { t } from '@/i18n';

/** One message of a conversation typed by hand. */
export interface Turn {
  id: string;
  from: Speaker;
  text: string;
}

export const newTurn = (from: Speaker, text = ''): Turn => ({ id: makeId('t'), from, text });

const other = (s: Speaker): Speaker => (s === 'me' ? 'them' : 'me');

interface TurnsComposerProps {
  turns: Turn[];
  onChange: (turns: Turn[]) => void;
  /** The other person's name, when known. */
  name?: string;
  /** Their photo and color, when they're already in Fil. */
  person?: { photoUri?: string; hue?: number };
}

/**
 * The conversation typed message by message, as chat bubbles: each person has
 * a color, the user violet on the right, the other person theirs on the left
 * with their photo. "Next" on the keyboard opens the reply, from the other
 * person; each sender can be switched with a tap.
 */
export function TurnsComposer({ turns, onChange, name, person }: TurnsComposerProps): React.ReactElement {
  const inputs = useRef<Record<string, TextInput | null>>({});
  const [focusId, setFocusId] = useState<string | null>(null);
  const them = name || t('paste.them');
  const who = (s: Speaker) => (s === 'me' ? t('paste.you') : them);
  const hue = theirHue(person?.hue);
  const themColor = personColor(hue);
  const colorOf = (s: Speaker) => (s === 'me' ? colors.primary : themColor);

  // A new field gets the keyboard once it exists.
  useEffect(() => {
    if (!focusId) return;
    inputs.current[focusId]?.focus();
    setFocusId(null);
  }, [focusId, turns]);

  const set = (id: string, patch: Partial<Turn>) => onChange(turns.map((tu) => (tu.id === id ? { ...tu, ...patch } : tu)));

  const insertAfter = (index: number, from: Speaker) => {
    const turn = newTurn(from);
    onChange([...turns.slice(0, index + 1), turn, ...turns.slice(index + 1)]);
    setFocusId(turn.id);
  };

  /**
   * Adds a message at the end. An empty bubble waiting there (the reply "Next"
   * left, or the very first one) becomes this one and gets the keyboard,
   * instead of a second empty bubble piling up.
   */
  const addAtEnd = (from: Speaker) => {
    const last = turns[turns.length - 1];
    if (last && !last.text.trim() && (last.from !== from || turns.length === 1)) {
      if (last.from !== from) set(last.id, { from });
      setFocusId(last.id);
      return;
    }
    insertAfter(turns.length - 1, from);
  };

  /** Who wrote first: the first bubble takes that sender, and the keyboard if it's still empty. */
  const startWith = (from: Speaker) => {
    if (!first) return;
    if (first.from !== from) set(first.id, { from });
    if (!first.text.trim()) setFocusId(first.id);
  };

  const next = (index: number) => {
    const turn = turns[index];
    if (!turn || !turn.text.trim()) return;
    const following = turns[index + 1];
    if (following) setFocusId(following.id);
    else insertAfter(index, other(turn.from));
  };

  const remove = (id: string) => {
    const index = turns.findIndex((tu) => tu.id === id);
    const left = turns.filter((tu) => tu.id !== id);
    onChange(left.length > 0 ? left : [newTurn(turns[index]?.from ?? 'them')]);
  };

  const first = turns[0];

  return (
    <View style={styles.wrap} testID="turns">
      {/* Always there, so nothing jumps when the first message is typed. */}
      {first ? (
        <View style={styles.gap}>
          <Text variant="label" color="textSecondary">
            {t('turns.whoStarts')}
          </Text>
          <ChipRow scroll={false}>
            <Chip testID="turns-start-them" label={them} icon="user" accent={themColor} selected={first?.from !== 'me'} onPress={() => startWith('them')} />
            <Chip testID="turns-start-me" label={t('paste.whoMe')} icon="smile" selected={first?.from === 'me'} onPress={() => startWith('me')} />
          </ChipRow>
        </View>
      ) : null}

      {turns.map((turn, i) => {
        const mine = turn.from === 'me';
        // Corners facing the next message from the same sender tighten, like a chat.
        const run = turns[i + 1]?.from === turn.from;
        return (
          <View key={turn.id} testID={`turn-${i}`} style={[styles.line, mine ? styles.lineMine : styles.lineTheirs]}>
            {!mine ? (
              <View style={styles.avatar}>
                <Avatar name={them} photoUri={person?.photoUri} hue={hue} size={AVATAR} />
              </View>
            ) : null}
            <View style={styles.column}>
              <View style={[styles.head, mine && styles.headMine]}>
                <Pressable
                  testID={`turn-who-${i}`}
                  depth="subtle"
                  haptic="selection"
                  onPress={() => set(turn.id, { from: other(turn.from) })}
                  accessibilityLabel={t('turns.switchA11y', { who: who(turn.from) })}
                  hitSlop={8}
                  style={styles.who}
                >
                  <Text variant="caption" tint={colorOf(turn.from)}>
                    {who(turn.from)}
                  </Text>
                  <Icon name="repeat" size={11} color="textTertiary" />
                </Pressable>
                {turns.length > 1 ? <IconButton testID={`turn-remove-${i}`} icon="x" label={t('turns.remove')} color="textTertiary" onPress={() => remove(turn.id)} style={styles.remove} /> : null}
              </View>
              <TextField
                ref={(r) => {
                  inputs.current[turn.id] = r;
                }}
                testID={`turn-input-${i}`}
                value={turn.text}
                onChangeText={(text) => set(turn.id, { text })}
                placeholder={mine ? t('chat.logMine') : name ? t('chat.logTheirs', { name }) : t('turns.theirs')}
                accessibilityLabel={t('turns.inputA11y', { n: String(i + 1), who: who(turn.from) })}
                multiline
                minHeight={BUBBLE_MIN}
                // Long messages wrap; the keyboard's key moves on to the reply instead of a new line.
                submitBehavior="submit"
                // The web ignores submitBehavior: Enter only submits a multiline field with this.
                {...WEB_SUBMIT}
                returnKeyType="next"
                onSubmitEditing={() => next(i)}
                placeholderTextColor={PLACEHOLDER}
                selectionColor={colors.onPrimary}
                cursorColor={colors.onPrimary}
                style={[styles.bubble, { backgroundColor: colorOf(turn.from) }, mine ? styles.mine : styles.theirs, run && (mine ? styles.runMine : styles.runTheirs)]}
              />
            </View>
          </View>
        );
      })}

      <View style={styles.adds}>
        <AddButton testID="turns-add-them" label={t('turns.addThem', { name: them })} color={themColor} onPress={() => addAtEnd('them')} />
        <AddButton testID="turns-add-me" label={t('turns.addMe')} color={colors.primary} onPress={() => addAtEnd('me')} />
      </View>
      <Text variant="caption" color="textTertiary">
        {t('turns.hint')}
      </Text>
    </View>
  );
}

const WEB_SUBMIT = Platform.OS === 'web' ? { blurOnSubmit: true } : {};
/** "+ Message from …", in that person's color. */
function AddButton({ label, color, onPress, testID }: { label: string; color: string; onPress: () => void; testID: string }): React.ReactElement {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} haptic="tap" onPress={onPress} hitSlop={4} style={[styles.add, { borderColor: color, backgroundColor: `${color}22` }]}>
      <Icon name="plus" size={16} tint={color} />
      <Text variant="label" tint={color} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const AVATAR = 28;
const BUBBLE_MIN = 44;
// Dark text reads on every person color, the user's violet included.
const PLACEHOLDER = 'rgba(21,10,42,0.55)';

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  gap: { gap: space.sm },
  // Like a chat app: their messages on the left in grey with their photo, mine on the right in violet.
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  lineMine: { justifyContent: 'flex-end', paddingLeft: space.x5 },
  lineTheirs: { justifyContent: 'flex-start', paddingRight: space.x4 },
  avatar: { paddingBottom: 8 },
  column: { flex: 1, gap: 2 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 24, paddingHorizontal: space.sm },
  headMine: { flexDirection: 'row-reverse' },
  who: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 },
  remove: { width: 24, height: 24 },
  bubble: {
    borderRadius: 22,
    borderWidth: 0,
    paddingHorizontal: space.lg,
    paddingTop: space.md - 1,
    paddingBottom: space.md - 1,
    minHeight: BUBBLE_MIN,
  },
  mine: { color: colors.onPrimary, borderBottomRightRadius: 6 },
  theirs: { color: colors.onPrimary, borderBottomLeftRadius: 6 },
  runMine: { borderBottomRightRadius: 22 },
  runTheirs: { borderBottomLeftRadius: 22 },
  adds: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  add: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2, minHeight: 40, paddingHorizontal: space.md + 2, borderRadius: 999, borderWidth: 1, maxWidth: '100%' },
});
