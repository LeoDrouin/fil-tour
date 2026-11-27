import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { Pressable } from './Pressable';

interface CardProps {
  children: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  level?: 'surface' | 'elevated';
  /** Adds a faint colored wash, for the one card that matters most. */
  glow?: string;
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

export function Card({ children, onPress, onLongPress, level = 'surface', glow, padded = true, style, accessibilityLabel, accessibilityHint, testID }: CardProps): React.ReactElement {
  const content = (
    <>
      {glow ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glow, { backgroundColor: glow }]} /> : null}
      {children}
    </>
  );
  const base = [styles.card, level === 'elevated' && styles.elevated, padded && styles.padded, style];
  if (onPress || onLongPress) {
    return (
      <Pressable
        testID={testID}
        depth="subtle"
        onPress={onPress}
        onLongPress={onLongPress}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        style={base}
      >
        {content}
      </Pressable>
    );
  }
  return (
    <View testID={testID} style={base} accessibilityLabel={accessibilityLabel}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  elevated: { backgroundColor: colors.surfaceElevated },
  padded: { padding: space.lg },
  glow: { opacity: 1 },
});
