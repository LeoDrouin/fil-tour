import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { spring } from '@/design/motion';
import { haptics } from '@/services/haptics';
import { Text } from './Text';
import { t } from '@/i18n';

interface SliderProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  /** Left and right end labels. */
  ends?: [string, string];
  steps?: number;
  accent?: string;
  testID?: string;
}

const THUMB = 26;

/** Gesture-driven slider (drag or tap), stepped with haptic ticks, fully adjustable by screen readers. */
export function Slider({ label, value, onChange, ends, steps = 10, accent = colors.primary, testID }: SliderProps): React.ReactElement {
  const [width, setWidth] = useState(0);
  const x = useSharedValue(0);
  const scale = useSharedValue(1);
  const lastStep = useRef(Math.round(value * steps));

  useEffect(() => {
    if (width > 0) x.value = withSpring(value * width, spring.snappy);
  }, [value, width, x]);

  const commit = useCallback(
    (ratio: number) => {
      const step = Math.round(Math.max(0, Math.min(1, ratio)) * steps);
      if (step !== lastStep.current) {
        lastStep.current = step;
        haptics.selection();
      }
      onChange(step / steps);
    },
    [onChange, steps],
  );

  // Only a sideways drag moves the slider: a page scrolled with a finger that
  // happens to start on it scrolls, and doesn't change the setting.
  const pan = Gesture.Pan()
    .activeOffsetX([-6, 6])
    .failOffsetY([-10, 10])
    .onStart((e) => {
      scale.value = withSpring(1.15, spring.snappy);
      if (width > 0) runOnJS(commit)(e.x / width);
    })
    .onUpdate((e) => {
      if (width > 0) runOnJS(commit)(e.x / width);
    })
    .onFinalize(() => {
      scale.value = withSpring(1, spring.snappy);
    });
  // A tap still jumps to that spot.
  const tap = Gesture.Tap()
    .maxDistance(10)
    .onEnd((e, success) => {
      if (success && width > 0) runOnJS(commit)(e.x / width);
    });
  const gesture = Gesture.Race(pan, tap);

  const fill = useAnimatedStyle(() => ({ width: Math.max(0, x.value) }));
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value - THUMB / 2 }, { scale: scale.value }] }));

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const pct = Math.round(value * 100);

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text variant="smallStrong">{label}</Text>
        {ends ? (
          <Text variant="caption" color="textTertiary">
            {value < 0.34 ? ends[0] : value > 0.66 ? ends[1] : t('common.balanced')}
          </Text>
        ) : null}
      </View>
      <GestureDetector gesture={gesture}>
        <View
          testID={testID}
          style={styles.hit}
          onLayout={onLayout}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ min: 0, max: 100, now: pct, text: `${pct}%` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => {
            const delta = e.nativeEvent.actionName === 'increment' ? 1 / steps : -1 / steps;
            onChange(Math.max(0, Math.min(1, Math.round((value + delta) * steps) / steps)));
          }}
        >
          <View style={styles.track}>
            <Animated.View style={[styles.fill, { backgroundColor: accent }, fill]} />
          </View>
          <Animated.View style={[styles.thumb, thumb]}>
            <View style={[styles.thumbCore, { backgroundColor: accent }]} />
          </Animated.View>
        </View>
      </GestureDetector>
      {ends ? (
        <View style={styles.ends}>
          <Text variant="caption" color="textTertiary">
            {ends[0]}
          </Text>
          <Text variant="caption" color="textTertiary">
            {ends[1]}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  hit: { height: 44, justifyContent: 'center' },
  track: { height: 6, borderRadius: radius.full, backgroundColor: colors.surfaceHigh, overflow: 'hidden' },
  fill: { height: 6, borderRadius: radius.full },
  thumb: {
    position: 'absolute',
    left: 0,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbCore: { width: 10, height: 10, borderRadius: 5 },
  ends: { flexDirection: 'row', justifyContent: 'space-between' },
});
