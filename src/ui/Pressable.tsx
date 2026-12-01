import React, { useState } from 'react';
import { Platform, Pressable as RNPressable, type PressableProps as RNPressableProps, type StyleProp, type ViewStyle } from 'react-native';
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

const WEB_HOVER = { filter: 'brightness(1.12)' } as unknown as ViewStyle;
const WEB_CURSOR = (disabled: boolean | null | undefined): ViewStyle => ({ cursor: disabled ? 'auto' : 'pointer' });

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
  onHoverIn,
  onHoverOut,
  accessibilityState,
  ...rest
}: PressableProps): React.ReactElement {
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  const target = depth === 'subtle' ? press.scaleSubtle : depth === 'none' ? 1 : press.scale;

  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  // With a mouse: a light lift under the pointer, and the hand cursor.
  const [hovered, setHovered] = useState(false);
  const hover = Platform.OS === 'web' ? [WEB_CURSOR(disabled), hovered && !disabled ? WEB_HOVER : null] : null;

  return (
    <AnimatedPressable
      accessibilityRole={accessibilityRole}
      accessibilityState={{ ...accessibilityState, disabled: !!disabled }}
      // Browsers read these (react-native-web doesn't translate accessibilityState).
      aria-checked={accessibilityState?.checked}
      aria-selected={accessibilityState?.selected}
      aria-expanded={accessibilityState?.expanded}
      aria-busy={accessibilityState?.busy}
      aria-disabled={!!disabled}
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
      // A computer: right-click does what a long press does on a phone.
      {...(Platform.OS === 'web' && rest.onLongPress
        ? {
            onContextMenu: (e: { preventDefault: () => void }) => {
              e.preventDefault();
              rest.onLongPress?.(e as never);
            },
          }
        : null)}
      onHoverIn={(e) => {
        setHovered(true);
        onHoverIn?.(e);
      }}
      onHoverOut={(e) => {
        setHovered(false);
        onHoverOut?.(e);
      }}
      {...rest}
      style={[style, hover, animated]}
    />
  );
}
