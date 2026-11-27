import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { stagger } from '@/design/motion';
import { TIMELINE_LABEL, type TimelineEntry } from '@/domain/timeline';
import type { TimelineKind } from '@/domain/types';
import { longDate, relativeFuture, relativeTime } from '@/utils/time';
import { Icon, type IconName } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

const KIND: Record<TimelineKind, { icon: IconName; color: string }> = {
  matched: { icon: 'zap', color: colors.primary },
  first_message: { icon: 'message-circle', color: colors.primary },
  moved_platform: { icon: 'shuffle', color: colors.accent },
  number_shared: { icon: 'phone', color: colors.accent },
  date: { icon: 'heart', color: colors.secondary },
  planned: { icon: 'calendar', color: colors.secondary },
  slowdown: { icon: 'trending-down', color: colors.warning },
  notable: { icon: 'star', color: colors.warning },
  note: { icon: 'edit-3', color: colors.textSecondary },
};

interface TimelineListProps {
  entries: TimelineEntry[];
  now: Date;
  onLongPressEntry?: (entry: TimelineEntry) => void;
}

/** A vertical story of the relationship, newest first; the future glows. */
export function TimelineList({ entries, now, onLongPressEntry }: TimelineListProps): React.ReactElement {
  return (
    <View>
      {entries.map((e, i) => {
        const k = KIND[e.kind];
        const last = i === entries.length - 1;
        return (
          <Animated.View key={e.id} entering={FadeInDown.delay(Math.min(i, 8) * stagger).duration(300)}>
            <Pressable
              depth="none"
              haptic={onLongPressEntry && !e.derived ? 'tap' : 'none'}
              onLongPress={onLongPressEntry && !e.derived ? () => onLongPressEntry(e) : undefined}
              accessibilityRole="text"
              accessibilityLabel={`${TIMELINE_LABEL[e.kind]}: ${e.title}. ${e.note ?? ''} ${longDate(e.at)}`}
              style={styles.row}
            >
              <View style={styles.rail}>
                <View style={[styles.node, { borderColor: k.color }, e.future && { backgroundColor: `${k.color}33` }]}>
                  <Icon name={k.icon} size={13} tint={k.color} />
                </View>
                {!last ? <View style={styles.line} /> : null}
              </View>
              <View style={styles.body}>
                <Text variant="caption" color="textTertiary">
                  {e.future ? relativeFuture(e.at, now) : relativeTime(e.at, now)} · {longDate(e.at)}
                </Text>
                <Text variant="subheading">{e.title}</Text>
                {e.note ? (
                  <Text variant="small" color="textSecondary">
                    {e.note}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md },
  rail: { alignItems: 'center', width: 30 },
  node: { width: 30, height: 30, borderRadius: radius.full, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  line: { flex: 1, width: 1.5, backgroundColor: colors.border, marginVertical: 2 },
  body: { flex: 1, gap: 2, paddingBottom: space.xl },
});
