import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/design/colors';
import { radius, size, space } from '@/design/layout';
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
    // Under the top bar. Screens leave room for it while offline (see Screen).
    <View pointerEvents="none" style={[styles.host, { top: insets.top + size.navBar + space.xs }]}>
      <Animated.View entering={FadeInDown} exiting={FadeOutUp} style={styles.pill} accessibilityLiveRegion="polite">
        <Icon name="wifi-off" size={14} color="warning" />
        <Text variant="caption" color="textSecondary" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.text}>
          {t('offline.banner')}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: space.lg, right: space.lg, alignItems: 'center', zIndex: 90 },
  text: { flexShrink: 1 },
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
    maxWidth: '100%',
  },
});
