import React, { useEffect } from 'react';
import { useDesktop } from '@/design/responsive';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { duration } from '@/design/motion';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Pressable';
import { Text } from './Text';

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  accent?: string;
  testID?: string;
}

/** Selectable chip with an animated fill. */
export function Chip({ label, selected = false, onPress, icon, accent = colors.primary, testID }: ChipProps): React.ReactElement {
  const t = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    t.value = withTiming(selected ? 1 : 0, { duration: duration.fast });
  }, [selected, t]);
  const animated = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(t.value, [0, 1], [colors.surface, colors.surfaceHigh]),
    borderColor: interpolateColor(t.value, [0, 1], [colors.border, accent]),
  }));
  return (
    <Pressable
      testID={testID}
      haptic="selection"
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={styles.hit}
    >
      <Animated.View style={[styles.chip, animated]}>
        {icon ? <Icon name={icon} size={15} tint={selected ? accent : colors.textSecondary} /> : null}
        <Text variant="label" tint={selected ? colors.textPrimary : colors.textSecondary} style={styles.label}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

export function ChipRow({ children, style, scroll = true }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; scroll?: boolean }): React.ReactElement {
  // A computer has room, and a mouse can't swipe sideways: the chips wrap onto lines.
  const desktop = useDesktop();
  if (!scroll || desktop) return <View style={[styles.wrap, style]}>{children}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.row, style]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  hit: { minHeight: 44, justifyContent: 'center', maxWidth: '100%' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    minHeight: 36,
    paddingVertical: space.xs + 2,
    paddingHorizontal: space.md + 2,
    maxWidth: '100%',
    borderRadius: radius.full,
    borderWidth: 1,
  },
  label: { flexShrink: 1 },
  row: { gap: space.sm, paddingHorizontal: space.xl },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
