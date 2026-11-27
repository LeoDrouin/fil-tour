import React from 'react';
import { Pressable as RNPressable, type PressableProps as RNPressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { press, spring } from '@/design/motion';
import { haptics } from '@/services/haptics';
import { useReducedMotion } from '@/hooks/useReducedMotion';

const AnimatedPressable = Animated.createAnimatedComponent(RNPressable);

export interface PressableProps extends Omit<RNPressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  /** Scale on press. `subtle` for large surfaces. */
  depth?: 'normal' | 'subtle' | 'none';
  haptic?: 'tap' | 'selection' | 'press' | 'none';
}

/** Every tappable surface: spring press depth, haptic, button semantics. */
export function Pressable({
  depth = 'normal',
  haptic = 'tap',
  style,
  onPressIn,
  onPressOut,
  onPress,
  accessibilityRole = 'button',
  disabled,
  ...rest
}: PressableProps): React.ReactElement {
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  const target = depth === 'subtle' ? press.scaleSubtle : depth === 'none' ? 1 : press.scale;

  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <AnimatedPressable
      accessibilityRole={accessibilityRole}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPressIn={(e) => {
        if (!reduce) scale.value = withSpring(target, spring.snappy);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.value = withSpring(1, spring.snappy);
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic !== 'none') haptics[haptic]();
        onPress?.(e);
      }}
      style={[style, animated]}
      {...rest}
    />
  );
}
