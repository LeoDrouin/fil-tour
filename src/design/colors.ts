/**
 * Color tokens — "Midnight velvet".
 *
 * A near-black, faintly violet ground lets Fil's own purple glow be the
 * signature. Violet is used sparingly (primary actions, Fil's aura), warm
 * ember and rose carry the human, romantic warmth, and semantic colors are
 * soft enough to never shout. Every text token passes WCAG AA on `bg`.
 */
export const colors = {
  bg: '#0B0A0F',
  bgDeep: '#070609',
  surface: '#14121A',
  surfaceElevated: '#1C1924',
  surfaceHigh: '#26222F',

  primary: '#B794FF',
  primaryStrong: '#8F5BFF',
  primarySoft: 'rgba(183,148,255,0.14)',
  onPrimary: '#150A2A',

  secondary: '#FFB59C',
  secondarySoft: 'rgba(255,181,156,0.13)',

  accent: '#FF8FB8',
  accentSoft: 'rgba(255,143,184,0.13)',

  positive: '#6EE2AE',
  positiveSoft: 'rgba(110,226,174,0.13)',
  warning: '#FFC56E',
  warningSoft: 'rgba(255,197,110,0.13)',
  /** Gold plan. */
  gold: '#F2C46D',
  goldSoft: 'rgba(242,196,109,0.14)',
  negative: '#FF6F82',
  negativeSoft: 'rgba(255,111,130,0.13)',

  muted: '#8B8496',
  mutedSoft: 'rgba(139,132,150,0.14)',

  textPrimary: '#F4F1F8',
  textSecondary: '#ABA4B6',
  textTertiary: '#7F788B',
  textInverse: '#0B0A0F',

  border: 'rgba(255,255,255,0.07)',
  borderStrong: 'rgba(255,255,255,0.14)',
  highlight: 'rgba(255,255,255,0.04)',
  scrim: 'rgba(5,4,8,0.74)',
} as const;

export type ColorToken = keyof typeof colors;

/** Semantic tones used by chips, badges, meters and Fil's aura. */
export type Tone = 'primary' | 'secondary' | 'accent' | 'positive' | 'warning' | 'negative' | 'muted';

export const toneColor: Record<Tone, { fg: string; bg: string }> = {
  primary: { fg: colors.primary, bg: colors.primarySoft },
  secondary: { fg: colors.secondary, bg: colors.secondarySoft },
  accent: { fg: colors.accent, bg: colors.accentSoft },
  positive: { fg: colors.positive, bg: colors.positiveSoft },
  warning: { fg: colors.warning, bg: colors.warningSoft },
  negative: { fg: colors.negative, bg: colors.negativeSoft },
  muted: { fg: colors.muted, bg: colors.mutedSoft },
};

/** Avatar hues for people without a photo (seeded per person). */
export const personHues = ['#B794FF', '#FF8FB8', '#FFB59C', '#6EE2AE', '#7FC8FF', '#FFC56E', '#C9A7FF', '#FF9E8A'] as const;

/** The person colors that can't be mistaken for the user's own violet. */
const THEIR_HUES: readonly number[] = [1, 2, 3, 4, 5, 7];

/** A person's color index: theirs, unless it's the user's violet (then rose). */
export function theirHue(hue: number | undefined): number {
  const i = hue === undefined ? -1 : ((hue % personHues.length) + personHues.length) % personHues.length;
  return THEIR_HUES.includes(i) ? i : 1;
}

/** A person's color, the same everywhere: photo, card, bubbles. Never the user's violet. */
export function personColor(hue: number | undefined): string {
  return personHues[theirHue(hue)] ?? colors.accent;
}

/** A color for someone new, never the user's violet. */
export function pickTheirHue(): number {
  return THEIR_HUES[Math.floor(Math.random() * THEIR_HUES.length)] ?? 1;
}
