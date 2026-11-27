import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { colors, type ColorToken } from '@/design/colors';
import { radius, size } from '@/design/layout';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Pressable';

interface IconButtonProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  variant?: 'plain' | 'filled';
  color?: ColorToken;
  tint?: string;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  testID?: string;
}

export function IconButton({ icon, label, onPress, variant = 'plain', color = 'textPrimary', tint, style, disabled, testID }: IconButtonProps): React.ReactElement {
  return (
    <Pressable
      testID={testID}
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      style={[styles.base, variant === 'filled' && styles.filled, disabled && styles.disabled, style]}
    >
      <Icon name={icon} color={color} tint={tint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    width: size.touch - 4,
    height: size.touch - 4,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filled: { backgroundColor: colors.surfaceElevated, borderWidth: 1, borderColor: colors.border },
  disabled: { opacity: 0.4 },
});
