/**
 * The social map: you (with Fil) at the center, people on three orbits.
 * Closer orbits mean further along. A living picture instead of a CRM table.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Image, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { router } from 'expo-router';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { colors, toneColor } from '@/design/colors';
import { easing } from '@/design/motion';
import { STAGE_LABEL, STAGE_ORBIT, STAGE_TONE } from '@/domain/stage';
import type { PersonReading } from '@/domain/reading';
import { Avatar } from '@/ui/Avatar';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { t } from '@/i18n';

const FIL_PEEK = require('../../../assets/fil/fil-peek.png');
const RINGS = [0.36, 0.64, 0.9] as const;
const MAX_PER_RING = [5, 7, 9] as const;

interface Node {
  reading: PersonReading;
  x: number;
  y: number;
  size: number;
  index: number;
}

function Floating({ children, index }: { children: React.ReactNode; index: number }): React.ReactElement {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (!reduce) t.value = withDelay(index * 220, withRepeat(withTiming(1, { duration: 2600 + (index % 3) * 500, easing: easing.breathe }), -1, true));
  }, [reduce, index, t]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: (t.value - 0.5) * 4 }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

export function SocialMap({ readings }: { readings: PersonReading[] }): React.ReactElement {
  const [width, setWidth] = useState(0);
  const height = Math.min(width, 420);
  const cx = width / 2;
  const cy = height / 2;
  const maxR = Math.min(cx, cy) - 26;

  const nodes = useMemo<Node[]>(() => {
    if (width === 0) return [];
    const byRing: PersonReading[][] = [[], [], []];
    for (const r of readings) byRing[STAGE_ORBIT[r.stage]]?.push(r);
    const out: Node[] = [];
    byRing.forEach((ring, ri) => {
      const shown = ring.slice(0, MAX_PER_RING[ri] ?? 6);
      const radiusPx = maxR * (RINGS[ri] ?? 0.9);
      const offset = ri * 0.7 + 0.35;
      shown.forEach((r, i) => {
        const a = offset + (i / Math.max(1, shown.length)) * Math.PI * 2;
        out.push({ reading: r, x: cx + Math.cos(a) * radiusPx, y: cy + Math.sin(a) * radiusPx * 0.92, size: ri === 0 ? 50 : ri === 1 ? 44 : 38, index: out.length });
      });
    });
    return out;
  }, [readings, width, cx, cy, maxR]);

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  return (
    <View onLayout={onLayout} style={[styles.wrap, { height: height || 320 }]} accessibilityLabel={t('people.map.a11y')}>
      {width > 0 ? (
        <>
          <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
            {RINGS.map((r, i) => (
              <Circle key={r} cx={cx} cy={cy} r={maxR * r} stroke={i === 0 ? 'rgba(183,148,255,0.22)' : colors.border} strokeWidth={1} strokeDasharray={i === 2 ? '2 6' : undefined} fill="none" />
            ))}
            <Circle cx={cx} cy={cy} r={maxR * 0.2} fill="rgba(183,148,255,0.07)" />
          </Svg>
          <View style={[styles.center, { left: cx - 30, top: cy - 30 }]} accessibilityLabel={t('people.map.center')} accessible>
            <Image source={FIL_PEEK} style={styles.centerImg} resizeMode="contain" />
          </View>
          {nodes.map((n) => {
            const tone = toneColor[STAGE_TONE[n.reading.stage]];
            const yourTurn = n.reading.signals.whoseTurn === 'me' && n.reading.signals.count > 0;
            return (
              <Animated.View key={n.reading.person.id} entering={FadeIn.delay(n.index * 50)} style={[styles.node, { left: n.x - 40, top: n.y - n.size / 2 }]}>
                <Floating index={n.index}>
                  <Pressable
                    depth="normal"
                    onPress={() => router.push({ pathname: '/person/[id]', params: { id: n.reading.person.id } })}
                    accessibilityLabel={`${n.reading.person.name}, ${STAGE_LABEL[n.reading.stage]}`}
                    style={styles.nodeInner}
                  >
                    <View>
                      <Avatar name={n.reading.person.name} photoUri={n.reading.person.photoUri} hue={n.reading.person.hue} size={n.size} ring={tone.fg} />
                      {yourTurn ? <View style={styles.dot} /> : null}
                    </View>
                    <Text variant="caption" numberOfLines={1} style={styles.name} maxFontSizeMultiplier={1.1}>
                      {n.reading.person.name}
                    </Text>
                  </Pressable>
                </Floating>
              </Animated.View>
            );
          })}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%' },
  center: { position: 'absolute', width: 60, height: 60, borderRadius: 30, backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: 'rgba(183,148,255,0.45)', overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' },
  centerImg: { width: 56, height: 53 },
  node: { position: 'absolute', width: 80, alignItems: 'center' },
  nodeInner: { alignItems: 'center', gap: 4, minWidth: 48, minHeight: 48 },
  name: { maxWidth: 76, color: colors.textSecondary },
  dot: { position: 'absolute', top: 0, right: 0, width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.bg },
});
