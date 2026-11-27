import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, personColor } from '@/design/colors';
import { radius, space } from '@/design/layout';
import type { Message } from '@/domain/types';
import { clock } from '@/utils/time';
import { Avatar } from '@/ui/Avatar';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';

const AVATAR = 28;
const TIGHT = 6;

interface MessageBubbleProps {
  message: Message;
  name: string;
  photoUri?: string;
  hue?: number;
  /** First of a run from the same sender (adds spacing above). */
  first: boolean;
  /** Last of a run (shows the time and their avatar). */
  last: boolean;
  onLongPress?: () => void;
}

export function MessageBubble({ message, name, photoUri, hue, first, last, onLongPress }: MessageBubbleProps): React.ReactElement {
  const mine = message.from === 'me';
  // Corners facing the rest of the run tighten so a run reads as one block.
  const shape = mine
    ? { borderTopRightRadius: first ? radius.lg - 4 : TIGHT, borderBottomRightRadius: last ? radius.lg - 4 : TIGHT }
    : { borderTopLeftRadius: first ? radius.lg - 4 : TIGHT, borderBottomLeftRadius: last ? radius.lg - 4 : TIGHT };
  return (
    <View style={[styles.line, mine ? styles.right : styles.left, first ? styles.first : styles.next]}>
      {!mine ? <View style={[styles.avatarSlot, last && message.timeKnown && styles.avatarAboveTime]}>{last ? <Avatar name={name} photoUri={photoUri} hue={hue} size={AVATAR} /> : null}</View> : null}
      <View style={[styles.wrap, mine && styles.wrapMine]}>
        <Pressable
          depth="subtle"
          haptic="none"
          onLongPress={onLongPress}
          delayLongPress={280}
          accessibilityRole="text"
          accessibilityLabel={`${mine ? t('bubble.you') : name}: ${message.text}${message.timeKnown ? t('bubble.at', { time: clock(message.at) }) : ''}`}
          accessibilityHint={onLongPress ? t('bubble.hint') : undefined}
          style={[styles.bubble, { backgroundColor: mine ? colors.primary : personColor(hue) }, shape]}
        >
          <Text variant="body" tint={colors.onPrimary}>
            {message.text}
          </Text>
          {message.starred ? (
            <View style={[styles.star, mine ? styles.starMine : styles.starTheirs]}>
              <Icon name="star" size={10} tint={colors.onPrimary} />
            </View>
          ) : null}
        </Pressable>
        {last && message.timeKnown ? (
          <Text variant="caption" color="textTertiary" style={[styles.time, mine && styles.timeMine]}>
            {clock(message.at)}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  first: { marginTop: space.lg },
  next: { marginTop: 3 },
  left: { justifyContent: 'flex-start', paddingRight: space.x4 },
  right: { justifyContent: 'flex-end', paddingLeft: space.x5 },
  avatarSlot: { width: AVATAR },
  avatarAboveTime: { marginBottom: 21 },
  wrap: { flexShrink: 1, alignItems: 'flex-start', gap: 4 },
  wrapMine: { alignItems: 'flex-end' },
  bubble: { paddingHorizontal: space.md + 2, paddingVertical: space.sm + 2, borderRadius: radius.lg - 4 },
  star: { position: 'absolute', top: -7, width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.bg, backgroundColor: colors.warning, alignItems: 'center', justifyContent: 'center' },
  starMine: { left: -6 },
  starTheirs: { right: -6 },
  time: { paddingHorizontal: space.xs },
  timeMine: { textAlign: 'right' },
});
