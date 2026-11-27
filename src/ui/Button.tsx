import React, { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, size, space } from '@/design/layout';
import { duration } from '@/design/motion';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Pressable';
import { Text } from './Text';
import { t } from '@/i18n';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  size?: 'md' | 'lg' | 'sm';
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
  disabled?: boolean;
  full?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
  testID?: string;
}

const VARIANT: Record<Variant, { bg: string; fg: string; border?: string }> = {
  primary: { bg: colors.primary, fg: colors.onPrimary },
  secondary: { bg: colors.surfaceElevated, fg: colors.textPrimary, border: colors.borderStrong },
  soft: { bg: colors.primarySoft, fg: colors.primary },
  ghost: { bg: 'transparent', fg: colors.textSecondary },
  danger: { bg: colors.negativeSoft, fg: colors.negative },
};

function Dot({ delay, color }: { delay: number; color: string }): React.ReactElement {
  const o = useSharedValue(0.3);
  useEffect(() => {
    o.value = withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: duration.base }), withTiming(0.3, { duration: duration.base })), -1));
  }, [delay, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  size: s = 'md',
  icon,
  iconRight,
  loading,
  disabled,
  full,
  style,
  accessibilityHint,
  testID,
}: ButtonProps): React.ReactElement {
  const v = VARIANT[variant];
  const height = s === 'lg' ? 56 : s === 'sm' ? 40 : size.touch;
  const inactive = disabled || loading;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={inactive}
      haptic={variant === 'primary' ? 'press' : 'tap'}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={[
        styles.base,
        {
          height,
          minHeight: s === 'sm' ? 40 : size.touch,
          backgroundColor: v.bg,
          borderColor: v.border ?? 'transparent',
          paddingHorizontal: s === 'sm' ? space.md : space.xl,
          opacity: disabled ? 0.45 : 1,
        },
        full && styles.full,
        style,
      ]}
    >
      {loading ? (
        <View style={styles.dots} accessibilityLabel={t('common.loading')}>
          <Dot delay={0} color={v.fg} />
          <Dot delay={120} color={v.fg} />
          <Dot delay={240} color={v.fg} />
        </View>
      ) : (
        <>
          {icon ? <Icon name={icon} size={s === 'sm' ? 16 : 18} tint={v.fg} /> : null}
          <Text variant={s === 'sm' ? 'label' : 'button'} tint={v.fg} numberOfLines={1}>
            {label}
          </Text>
          {iconRight ? <Icon name={iconRight} size={s === 'sm' ? 16 : 18} tint={v.fg} /> : null}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.full,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  full: { alignSelf: 'stretch' },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
