import React from 'react';
import { StyleSheet, View } from 'react-native';
import { toneColor, type Tone } from '@/design/colors';
import { fonts } from '@/design/typography';
import { radius, space } from '@/design/layout';
import { Text } from './Text';

/** Small status pill. Always carries a word, so color is never the only signal. */
export function Badge({ label, tone = 'muted', dot = true }: { label: string; tone?: Tone; dot?: boolean }): React.ReactElement {
  const c = toneColor[tone];
  return (
    <View style={[styles.badge, { backgroundColor: c.bg }]}>
      {dot ? <View style={[styles.dot, { backgroundColor: c.fg }]} /> : null}
      <Text variant="caption" tint={c.fg} style={styles.text} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space.xs + 2,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  text: { fontFamily: fonts.medium },
});
