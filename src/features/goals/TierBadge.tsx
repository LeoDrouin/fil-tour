import React, { useEffect, useRef } from 'react';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, LinearGradient, Path, Polygon, Polyline, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { TierId } from '@/domain/goals';
import { useReducedMotion } from '@/hooks/useReducedMotion';

let nextId = 0;

/** Five-point star centered on (cx, cy). */
function star(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`);
  }
  return pts.join(' ');
}

/** Four-point sparkle centered on (x, y). */
const sparkle = (x: number, y: number, r: number) => `M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r} Z`;

const GLOW: Record<TierId, string> = { bronze: '#E2A06A', silver: '#DDE3EE', gold: '#FFD46B', diamond: '#9BE7FF' };

function Bronze({ id }: { id: string }): React.ReactElement {
  return (
    <G>
      <Defs>
        <LinearGradient id={`${id}m`} x1="0.2" y1="0" x2="0.8" y2="1">
          <Stop offset="0" stopColor="#F6C08E" />
          <Stop offset="0.55" stopColor="#C47A41" />
          <Stop offset="1" stopColor="#7A4522" />
        </LinearGradient>
      </Defs>
      <Polygon points="38,58 28,94 39,88 47,97 52,62" fill="#9C3442" />
      <Polygon points="62,58 72,94 61,88 53,97 48,62" fill="#C24A58" />
      <Circle cx="50" cy="42" r="31" fill={`url(#${id}m)`} stroke="#5E3417" strokeWidth="2" />
      <Circle cx="50" cy="42" r="23" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="2" />
      <Polygon points={star(50, 42, 13)} fill="#FFE6CC" />
      <Path d="M30 30 Q36 20 48 17" stroke="rgba(255,255,255,0.55)" strokeWidth="3" strokeLinecap="round" fill="none" />
    </G>
  );
}

function Silver({ id }: { id: string }): React.ReactElement {
  return (
    <G>
      <Defs>
        <LinearGradient id={`${id}m`} x1="0.2" y1="0" x2="0.8" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.5" stopColor="#C3CAD8" />
          <Stop offset="1" stopColor="#7C859A" />
        </LinearGradient>
      </Defs>
      <Path d="M50 6 L86 18 L86 46 C86 70 70 86 50 95 C30 86 14 70 14 46 L14 18 Z" fill={`url(#${id}m)`} stroke="#59627A" strokeWidth="2" />
      <Path d="M50 16 L77 25 L77 46 C77 64 65 77 50 84 C35 77 23 64 23 46 L23 25 Z" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="2" />
      <Polygon points={star(50, 36, 9)} fill="#59627A" />
      <Polyline points="35,52 50,62 65,52" fill="none" stroke="#59627A" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <Polyline points="35,64 50,74 65,64" fill="none" stroke="#59627A" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </G>
  );
}

function Gold({ id }: { id: string }): React.ReactElement {
  return (
    <G>
      <Defs>
        <LinearGradient id={`${id}m`} x1="0.2" y1="0" x2="0.8" y2="1">
          <Stop offset="0" stopColor="#FFF0B8" />
          <Stop offset="0.5" stopColor="#F2C14E" />
          <Stop offset="1" stopColor="#B07812" />
        </LinearGradient>
      </Defs>
      <Circle cx="50" cy="52" r="36" fill={`url(#${id}m)`} stroke="#7E5300" strokeWidth="2" />
      <Circle cx="50" cy="52" r="28" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="2" />
      <Path d="M30 64 L32 38 L42 50 L50 33 L58 50 L68 38 L70 64 Z" fill="#FFF6D6" stroke="#7E5300" strokeWidth="1.8" strokeLinejoin="round" />
      <Rect x="30" y="64" width="40" height="7" rx="2" fill="#FFF6D6" stroke="#7E5300" strokeWidth="1.8" />
      <Circle cx="32" cy="37" r="3.2" fill="#E0475B" />
      <Circle cx="50" cy="32" r="3.6" fill="#4F8CFF" />
      <Circle cx="68" cy="37" r="3.2" fill="#E0475B" />
      <Path d={sparkle(13, 16, 7)} fill="#FFE59A" />
      <Path d={sparkle(88, 22, 5)} fill="#FFE59A" />
    </G>
  );
}

function Diamond({ id }: { id: string }): React.ReactElement {
  return (
    <G>
      <Defs>
        <LinearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#D2F7FF" />
          <Stop offset="0.45" stopColor="#7FD8FF" />
          <Stop offset="1" stopColor="#7563FF" />
        </LinearGradient>
      </Defs>
      <Polygon points="16,36 32,14 68,14 84,36 50,92" fill={`url(#${id}m)`} stroke="#4B3FB5" strokeWidth="2" strokeLinejoin="round" />
      <Polygon points="32,14 41,36 16,36" fill="rgba(255,255,255,0.55)" />
      <Polygon points="41,36 50,14 59,36" fill="rgba(255,255,255,0.35)" />
      <Polygon points="59,36 68,14 84,36" fill="rgba(70,50,200,0.25)" />
      <Polygon points="16,36 41,36 50,92" fill="rgba(255,255,255,0.25)" />
      <Polygon points="59,36 84,36 50,92" fill="rgba(60,40,190,0.3)" />
      <Polyline points="16,36 84,36" stroke="rgba(75,63,181,0.7)" strokeWidth="1.5" fill="none" />
      <Path d={sparkle(12, 12, 7)} fill="#FFFFFF" />
      <Path d={sparkle(90, 20, 5)} fill="#D2F7FF" />
      <Path d={sparkle(86, 70, 6)} fill="#FFFFFF" />
    </G>
  );
}

/**
 * The emblem of a tier: a bronze medal, a silver shield, a gold crown, a
 * diamond gem. It can breathe gently.
 */
export function TierBadge({ tier, size = 64, pulse }: { tier: TierId; size?: number; pulse?: boolean }): React.ReactElement {
  const id = useRef(`tb${++nextId}`).current;
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  useEffect(() => {
    if (!pulse || reduce) return;
    scale.value = withRepeat(withSequence(withTiming(1.06, { duration: 1000, easing: Easing.inOut(Easing.sin) }), withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.sin) })), -1);
  }, [pulse, reduce, tier, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const glow = GLOW[tier];
  return (
    <Animated.View style={[{ width: size, height: size }, style]} aria-hidden>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={`${id}g`} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={glow} stopOpacity={0.45} />
            <Stop offset="1" stopColor={glow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx="50" cy="50" r="50" fill={`url(#${id}g)`} />
        {tier === 'bronze' ? <Bronze id={id} /> : tier === 'silver' ? <Silver id={id} /> : tier === 'gold' ? <Gold id={id} /> : <Diamond id={id} />}
      </Svg>
    </Animated.View>
  );
}
