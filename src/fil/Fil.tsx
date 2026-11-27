/**
 * Fil — the companion. Rendered from the original artwork (never redrawn),
 * brought to life with breathing, floating, tilt, a mood-colored aura,
 * small particles, and a hop when tapped.
 */
import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { fonts } from '@/design/typography';
import { easing, spring } from '@/design/motion';
import type { FilMood } from '@/domain/filMood';
import { haptics } from '@/services/haptics';
import { Pressable } from '@/ui/Pressable';
import { MOOD_STYLE, type Particle } from './moods';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useScreenFocused } from '@/hooks/useScreenFocused';
import { t } from '@/i18n';

const ART = {
  sit: { source: require('../../assets/fil/fil-sit.png'), ratio: 717 / 600 },
  peek: { source: require('../../assets/fil/fil-peek.png'), ratio: 568 / 600 },
} as const;

export type FilPose = keyof typeof ART;

interface FilProps {
  mood?: FilMood;
  pose?: FilPose;
  /** Rendered width of the artwork. */
  size?: number;
  aura?: boolean;
  particles?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function Fil({ mood = 'neutral', pose = 'sit', size = 160, aura = true, particles = true, onPress, style, accessibilityLabel }: FilProps): React.ReactElement {
  // Idle loops stop on screens that are not visible (tabs stay mounted).
  const reduce = useReducedMotion();
  const focused = useScreenFocused();
  const still = reduce || !focused;
  const m = MOOD_STYLE[mood];
  const art = ART[pose];
  const height = size * art.ratio;

  const breathe = useSharedValue(0);
  const float = useSharedValue(0);
  const tilt = useSharedValue(m.tilt);
  const hop = useSharedValue(0);
  const pop = useSharedValue(1);
  const glow = useSharedValue(0);

  useEffect(() => {
    tilt.value = withSpring(m.tilt, spring.soft);
    if (still) {
      cancelAnimation(breathe);
      cancelAnimation(float);
      cancelAnimation(glow);
      breathe.value = 0;
      float.value = 0;
      glow.value = 0.5;
      return;
    }
    breathe.value = 0;
    breathe.value = withRepeat(withTiming(1, { duration: m.breath, easing: easing.breathe }), -1, true);
    float.value = 0;
    float.value = withRepeat(withTiming(1, { duration: m.breath * 1.3, easing: easing.breathe }), -1, true);
    glow.value = withRepeat(withTiming(1, { duration: m.breath, easing: easing.breathe }), -1, true);
    // A small "reaction" whenever the mood changes.
    pop.value = withSequence(withTiming(1.05, { duration: 140 }), withSpring(1, spring.bouncy));
    if (mood === 'excited' || mood === 'celebrating' || mood === 'alert') {
      hop.value = withSequence(withTiming(-10, { duration: 160, easing: Easing.out(Easing.quad) }), withSpring(0, spring.bouncy));
    }
  }, [mood, m.breath, m.tilt, still, breathe, float, glow, hop, pop, tilt]);

  const body = useAnimatedStyle(() => ({
    opacity: m.opacity,
    transform: [
      { translateY: hop.value - float.value * m.float },
      { rotate: `${tilt.value}deg` },
      { scaleX: m.scale * pop.value * (1 + breathe.value * 0.012) },
      { scaleY: m.scale * pop.value * (1 + breathe.value * 0.026) },
    ],
  }));

  const auraStyle = useAnimatedStyle(() => ({
    opacity: m.auraStrength * (0.75 + glow.value * 0.25),
    transform: [{ scale: 0.94 + glow.value * 0.08 }],
  }));

  const handlePress = () => {
    haptics.soft();
    if (!reduce) {
      hop.value = withSequence(withTiming(-14, { duration: 150, easing: Easing.out(Easing.quad) }), withSpring(0, spring.bouncy));
      tilt.value = withSequence(withTiming(m.tilt - 6, { duration: 120 }), withSpring(m.tilt, spring.bouncy));
    }
    onPress?.();
  };

  const auraSize = size * 1.5;
  const label = accessibilityLabel ?? t('fil.a11y', { mood: t(`mood.${mood}`) });

  const content = (
    <View style={[{ width: size, height }, styles.stage]}>
      {aura ? (
        <Animated.View pointerEvents="none" style={[styles.aura, { width: auraSize, height: auraSize, left: (size - auraSize) / 2, top: (height - auraSize) / 2 + height * 0.06 }, auraStyle]}>
          <Svg width={auraSize} height={auraSize}>
            <Defs>
              <RadialGradient id={`aura-${mood}`} cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor={m.aura} stopOpacity={0.9} />
                <Stop offset="0.45" stopColor={m.aura} stopOpacity={0.28} />
                <Stop offset="1" stopColor={m.aura} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={auraSize / 2} cy={auraSize / 2} r={auraSize / 2} fill={`url(#aura-${mood})`} />
          </Svg>
        </Animated.View>
      ) : null}
      <Animated.View style={[{ width: size, height }, body]}>
        <Image source={art.source} style={{ width: size, height }} resizeMode="contain" accessibilityIgnoresInvertColors />
      </Animated.View>
      {particles && !still && m.particle !== 'none' ? <Particles kind={m.particle} size={size} height={height} color={m.aura} /> : null}
    </View>
  );

  if (!onPress) {
    return (
      <View style={style} accessible accessibilityRole="image" accessibilityLabel={label}>
        {content}
      </View>
    );
  }
  return (
    <Pressable depth="none" haptic="none" onPress={handlePress} accessibilityRole="button" accessibilityLabel={label} style={style}>
      {content}
    </Pressable>
  );
}

/* ------------------------------ Particles ------------------------------ */

function Glyph({ kind, color, px }: { kind: Particle; color: string; px: number }): React.ReactElement | null {
  switch (kind) {
    case 'heart':
      return (
        <Svg width={px} height={px} viewBox="0 0 24 24">
          <Path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.2 5.3 3.2 1.7-2 3.2-3.2 5.3-3.2 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" fill={color} />
        </Svg>
      );
    case 'sparkle':
      return (
        <Svg width={px} height={px} viewBox="0 0 24 24">
          <Path d="M12 2c.6 4.8 2.6 7.4 8 8.3v1.4c-5.4.9-7.4 3.5-8 8.3h-1.4c-.6-4.8-2.6-7.4-8-8.3v-1.4c5.4-.9 7.4-3.5 8-8.3z" fill={color} />
        </Svg>
      );
    case 'orbit':
      return <View style={{ width: px * 0.45, height: px * 0.45, borderRadius: px, backgroundColor: color }} />;
    case 'z':
    case 'question':
    case 'bang':
      return (
        <Animated.Text style={{ fontFamily: fonts.serifItalic, fontSize: px * 1.2, lineHeight: px * 1.4, color }}>
          {kind === 'z' ? 'z' : kind === 'question' ? '?' : '!'}
        </Animated.Text>
      );
    default:
      return null;
  }
}

function Drift({ kind, color, size, height, index }: { kind: Particle; color: string; size: number; height: number; index: number }): React.ReactElement {
  const t = useSharedValue(0);
  const [seed] = useState(() => Math.random());
  const px = Math.max(10, size * (kind === 'orbit' ? 0.07 : 0.11));
  useEffect(() => {
    const period = kind === 'orbit' ? 2400 : 2600 + seed * 900;
    t.value = withDelay(index * 700 + seed * 300, withRepeat(withTiming(1, { duration: period, easing: Easing.linear }), -1, false));
  }, [kind, index, seed, t]);

  const style = useAnimatedStyle(() => {
    if (kind === 'orbit') {
      const a = t.value * Math.PI * 2 + (index * Math.PI * 2) / 3;
      return {
        opacity: 0.85,
        transform: [{ translateX: Math.cos(a) * size * 0.34 }, { translateY: Math.sin(a) * size * 0.12 - height * 0.36 }],
      };
    }
    const side = index % 2 === 0 ? 1 : -1;
    return {
      opacity: t.value < 0.15 ? t.value / 0.15 : 1 - (t.value - 0.15) / 0.85,
      transform: [
        { translateX: side * size * (0.26 + seed * 0.12) + Math.sin(t.value * Math.PI * 2) * 6 },
        { translateY: -height * 0.25 - t.value * height * 0.35 },
        { scale: 0.7 + t.value * 0.5 },
      ],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.particle, { left: size / 2 - px / 2, top: height / 2 - px / 2 }, style]}>
      <Glyph kind={kind} color={color} px={px} />
    </Animated.View>
  );
}

function Particles({ kind, size, height, color }: { kind: Particle; size: number; height: number; color: string }): React.ReactElement {
  const count = kind === 'z' || kind === 'question' || kind === 'bang' ? 2 : 3;
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <Drift key={`${kind}-${i}`} kind={kind} color={color} size={size} height={height} index={i} />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: 'center', justifyContent: 'center' },
  aura: { position: 'absolute' },
  particle: { position: 'absolute' },
});
