import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius } from '@/design/layout';
import { duration, easing } from '@/design/motion';
import { Text } from './Text';
import { useReducedMotion } from '@/hooks/useReducedMotion';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface RingProps {
  value: number | null;
  size?: number;
  stroke?: number;
  color?: string;
  label?: string;
  /** Text shown in the middle; defaults to the number. */
  center?: string;
}

/** Circular meter that draws itself in. Shows "—" when there is no evidence. */
export function Ring({ value, size = 72, stroke = 6, color = colors.primary, label, center }: RingProps): React.ReactElement {
  const reduce = useReducedMotion();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const progress = useSharedValue(0);
  useEffect(() => {
    const target = value === null ? 0 : Math.max(0, Math.min(100, value)) / 100;
    progress.value = reduce ? target : withTiming(target, { duration: duration.slow * 2, easing: easing.enter });
  }, [value, reduce, progress]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - progress.value) }));
  return (
    <View
      style={{ minWidth: size, alignItems: 'center', gap: 6 }}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={value === null ? { text: 'not enough data' } : { min: 0, max: 100, now: Math.round(value) }}
    >
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.surfaceHigh} strokeWidth={stroke} fill="none" />
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${c} ${c}`}
            animatedProps={props}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </Svg>
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <Text variant={size >= 80 ? 'number' : 'subheading'} maxFontSizeMultiplier={1.2}>
            {center ?? (value === null ? '—' : String(Math.round(value)))}
          </Text>
        </View>
      </View>
      {label ? (
        <Text variant="caption" color="textSecondary" numberOfLines={1}>
          {label}
        </Text>
      ) : null}
    </View>
  );
}

/** A thin bar that fills in when it appears and whenever the value changes. */
export function AnimatedBar({ value, color, height = 6, delay = 0 }: { value: number; color: string; height?: number; delay?: number }): React.ReactElement {
  const reduce = useReducedMotion();
  const w = useSharedValue(0);
  useEffect(() => {
    const target = Math.max(0, Math.min(1, value));
    w.value = reduce ? target : withDelay(delay, withTiming(target, { duration: 700, easing: Easing.out(Easing.cubic) }));
  }, [value, reduce, delay, w]);
  const fill = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View style={[styles.track, { height, borderRadius: height / 2 }]}>
      <Animated.View style={[{ height, borderRadius: height / 2, backgroundColor: color }, fill]} />
    </View>
  );
}

/** Thin horizontal meter. */
export function Bar({ value, color = colors.primary, height = 6 }: { value: number | null; color?: string; height?: number }): React.ReactElement {
  const w = value === null ? 0 : Math.max(2, Math.min(100, value));
  return (
    <View style={[styles.track, { height, borderRadius: height }]}>
      <View style={{ width: `${w}%`, height, borderRadius: height, backgroundColor: color }} />
    </View>
  );
}

interface SparklineProps {
  values: number[];
  width: number;
  height?: number;
  color?: string;
  /** 0..100 domain by default. */
  max?: number;
}

/** Smooth trend line with a soft fill. */
export function Sparkline({ values, width, height = 56, color = colors.primary, max = 100 }: SparklineProps): React.ReactElement | null {
  if (values.length < 2 || width <= 0) return null;
  const pad = 4;
  const pts = values.map((v, i) => ({
    x: pad + (i / (values.length - 1)) * (width - pad * 2),
    y: pad + (1 - Math.max(0, Math.min(max, v)) / max) * (height - pad * 2),
  }));
  let d = `M ${pts[0]?.x ?? 0} ${pts[0]?.y ?? 0}`;
  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    if (!p0 || !p1) continue;
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  const last = pts[pts.length - 1];
  const fill = `${d} L ${last?.x ?? 0} ${height} L ${pts[0]?.x ?? 0} ${height} Z`;
  return (
    <View aria-hidden>
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id="spark" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity={0.28} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Path d={fill} fill="url(#spark)" />
      <Path d={d} stroke={color} strokeWidth={2} fill="none" strokeLinecap="round" />
      {last ? <Circle cx={last.x} cy={last.y} r={3.5} fill={color} /> : null}
    </Svg>
    </View>
  );
}

/** Tiny vertical bars (e.g. activity per day). */
export function MiniBars({ values, labels, color = colors.primary, height = 64 }: { values: number[]; labels: string[]; color?: string; height?: number }): React.ReactElement {
  const max = Math.max(1, ...values);
  return (
    <View style={styles.bars} aria-hidden>
      {values.map((v, i) => (
        <View key={labels[i] ?? i} style={styles.barCol}>
          <View style={[styles.barTrack, { height }]}>
            <View style={{ height: `${Math.max(v > 0 ? 8 : 0, (v / max) * 100)}%`, backgroundColor: color, borderRadius: radius.sm, width: '100%' }} />
          </View>
          <Text variant="caption" color="textTertiary">
            {labels[i] ?? ''}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  track: { backgroundColor: colors.surfaceHigh, overflow: 'hidden', width: '100%' },
  bars: { flexDirection: 'row', gap: 8, alignItems: 'flex-end' },
  barCol: { flex: 1, alignItems: 'center', gap: 6 },
  barTrack: { width: '100%', justifyContent: 'flex-end', backgroundColor: colors.highlight, borderRadius: radius.sm, overflow: 'hidden' },
});
