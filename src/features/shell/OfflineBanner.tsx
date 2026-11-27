import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { useOnline } from '@/hooks/useOnline';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';

/** Quiet connection status. Everything local keeps working offline. */
export function OfflineBanner(): React.ReactElement | null {
  const online = useOnline();
  const insets = useSafeAreaInsets();
  if (online) return null;
  return (
    <View pointerEvents="none" style={[styles.host, { top: insets.top + 58 }]}>
      <Animated.View entering={FadeInDown} exiting={FadeOutUp} style={styles.pill} accessibilityLiveRegion="polite">
        <Icon name="wifi-off" size={14} color="warning" />
        <Text variant="caption" color="textSecondary">
          {t('offline.banner')}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 90 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surfaceHigh,
    borderRadius: radius.full,
    paddingHorizontal: space.md,
    paddingVertical: space.xs + 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
});
