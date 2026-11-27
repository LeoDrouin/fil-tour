import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';

interface FilBubbleProps {
  text: string;
  /** Where the tail points. */
  tail?: 'left' | 'bottom' | 'none';
  size?: 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
}

/** Fil's voice: serif italic in a soft bubble. Re-animates when the line changes. */
export function FilBubble({ text, tail = 'left', size = 'md', style }: FilBubbleProps): React.ReactElement {
  return (
    <Animated.View key={text} entering={FadeInDown.duration(320)} style={[styles.bubble, style]} accessibilityRole="text" accessibilityLabel={t('fil.says', { text })}>
      {tail === 'left' ? <View style={styles.tailLeft} /> : null}
      {tail === 'bottom' ? <View style={styles.tailBottom} /> : null}
      <Text variant="quote" style={size === 'md' ? styles.md : undefined}>
        {text}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  md: { fontSize: 19, lineHeight: 25 },
  tailLeft: {
    position: 'absolute',
    left: -5,
    top: 22,
    width: 12,
    height: 12,
    backgroundColor: colors.surfaceElevated,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    transform: [{ rotate: '45deg' }],
  },
  tailBottom: {
    position: 'absolute',
    bottom: -6,
    alignSelf: 'center',
    width: 12,
    height: 12,
    backgroundColor: colors.surfaceElevated,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    transform: [{ rotate: '45deg' }],
  },
});
