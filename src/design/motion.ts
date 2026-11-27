import { Easing } from 'react-native-reanimated';

/**
 * Motion tokens. Everything is short: UI motion never exceeds `slow`, and
 * only Fil's ambient life uses long, looping durations.
 */
export const duration = {
  instant: 90,
  fast: 160,
  base: 240,
  slow: 380,
  ambient: 3400,
} as const;

export const easing = {
  standard: Easing.bezier(0.2, 0, 0, 1),
  enter: Easing.bezier(0.05, 0.7, 0.1, 1),
  exit: Easing.bezier(0.3, 0, 0.8, 0.15),
  breathe: Easing.inOut(Easing.sin),
} as const;

export const spring = {
  /** Presses, toggles, chips. */
  snappy: { damping: 20, stiffness: 320, mass: 0.7 },
  /** Cards, sheets, layout changes. */
  soft: { damping: 22, stiffness: 180, mass: 1 },
  /** Fil reactions and celebrations. */
  bouncy: { damping: 11, stiffness: 190, mass: 0.8 },
} as const;

/** Press feedback depth. */
export const press = {
  scale: 0.97,
  scaleSubtle: 0.985,
} as const;

/** Stagger between list items entering. */
export const stagger = 45;
