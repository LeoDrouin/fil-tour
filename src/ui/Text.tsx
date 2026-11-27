import React from 'react';
import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';
import { colors, type ColorToken } from '@/design/colors';
import { maxFontScale, type as typeScale, type TypeVariant } from '@/design/typography';

export interface TextProps extends RNTextProps {
  variant?: TypeVariant;
  color?: ColorToken;
  /** Raw color, for semantic tones. Prefer `color` tokens. */
  tint?: string;
  align?: TextStyle['textAlign'];
}

export function Text({ variant = 'body', color = 'textPrimary', tint, align, style, ...rest }: TextProps): React.ReactElement {
  return (
    <RNText
      maxFontSizeMultiplier={maxFontScale}
      {...rest}
      style={[typeScale[variant], { color: tint ?? colors[color] }, align ? { textAlign: align } : null, style]}
    />
  );
}
