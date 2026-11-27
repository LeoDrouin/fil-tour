import React, { useEffect } from 'react';
import { type DimensionValue } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius } from '@/design/layout';
import { easing } from '@/design/motion';
import { useReducedMotion } from '@/hooks/useReducedMotion';

/** Soft pulsing placeholder, used inside contextual loading states. */
export function Skeleton({ width = '100%', height = 14, round = radius.sm }: { width?: DimensionValue; height?: number; round?: number }): React.ReactElement {
  const reduce = useReducedMotion();
  const o = useSharedValue(0.5);
  useEffect(() => {
    if (!reduce) o.value = withRepeat(withTiming(1, { duration: 900, easing: easing.breathe }), -1, true);
  }, [reduce, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width, height, borderRadius: round, backgroundColor: colors.surfaceHigh }, style]} />;
}
