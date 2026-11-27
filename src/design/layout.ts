/** 4pt spacing scale. Components never use raw numbers for gaps/padding. */
export const space = {
  none: 0,
  hair: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  x3: 32,
  x4: 40,
  x5: 56,
  x6: 72,
} as const;

/**
 * Four radii, each with a meaning:
 *  sm   — inner elements (chips inside cards, small badges)
 *  md   — controls (buttons, inputs, list rows)
 *  lg   — containers (cards, sheets)
 *  full — pills and avatars
 */
export const radius = {
  sm: 10,
  md: 16,
  lg: 24,
  full: 999,
} as const;

export const size = {
  /** Minimum touch target (Apple HIG 44pt, Material 48dp). */
  touch: 48,
  icon: 20,
  iconSmall: 16,
  avatarSm: 36,
  avatarMd: 48,
  avatarLg: 88,
  tabBar: 64,
  /** The top bar of a screen (back / close button, title), below the status bar. */
  navBar: 52,
  /** The "offline" pill shown under the top bar, and the gap below it. */
  offlineBanner: 36,
  /** Readable content width on tablets / web. */
  contentMax: 640,
  hairline: 1,
} as const;
