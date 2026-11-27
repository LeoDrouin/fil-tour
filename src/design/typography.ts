import type { TextStyle } from 'react-native';

/**
 * Two families with clear jobs:
 *  - Instrument Serif: Fil's voice and big emotional moments (hero, titles, quotes).
 *  - Geist: every functional surface (UI, data, controls).
 */
export const fonts = {
  serif: 'InstrumentSerif_400Regular',
  serifItalic: 'InstrumentSerif_400Regular_Italic',
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
  bold: 'Geist_700Bold',
} as const;

export const type = {
  hero: { fontFamily: fonts.serif, fontSize: 42, lineHeight: 46, letterSpacing: -0.6 },
  title: { fontFamily: fonts.serif, fontSize: 31, lineHeight: 36, letterSpacing: -0.3 },
  quote: { fontFamily: fonts.serifItalic, fontSize: 22, lineHeight: 28, letterSpacing: -0.1 },
  heading: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24, letterSpacing: -0.25 },
  subheading: { fontFamily: fonts.semibold, fontSize: 15.5, lineHeight: 21, letterSpacing: -0.1 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 23 },
  bodyStrong: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 23 },
  small: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  smallStrong: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17 },
  metadata: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14, letterSpacing: 1.3, textTransform: 'uppercase' },
  button: { fontFamily: fonts.semibold, fontSize: 15.5, lineHeight: 20, letterSpacing: -0.1 },
  label: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 17 },
  number: { fontFamily: fonts.semibold, fontSize: 28, lineHeight: 32, letterSpacing: -0.8 },
} as const satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;

/** Cap for Dynamic Type so layouts stay intact at the largest sizes. */
export const maxFontScale = 1.45;
