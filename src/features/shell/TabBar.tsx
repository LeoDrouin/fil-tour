import React, { useEffect } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/design/colors';
import { size } from '@/design/layout';
import { spring } from '@/design/motion';
import { useDesktop } from '@/design/responsive';
import { MOOD_STYLE } from '@/fil/moods';
import { useBrief } from '@/hooks/useReadings';
import { Icon, type IconName } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { t, type Key } from '@/i18n';

const FIL_PEEK = require('../../../assets/fil/fil-peek.png');

/** How far the Fil button rises above the bar; scenes keep this much clear at the bottom. */
export const FIL_OVERHANG = 22;

const TABS: Record<string, { label: Key; id: string; icon: IconName }> = {
  index: { label: 'tab.home', id: 'home', icon: 'home' },
  people: { label: 'tab.people', id: 'people', icon: 'users' },
  fil: { label: 'tab.fil', id: 'fil', icon: 'message-circle' },
  radar: { label: 'tab.radar', id: 'radar', icon: 'crosshair' },
  you: { label: 'tab.you', id: 'you', icon: 'user' },
};

function TabItem({ id, label, icon, focused, onPress, badge }: { id: string; label: string; icon: IconName; focused: boolean; onPress: () => void; badge?: number }): React.ReactElement {
  const s = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    s.value = withSpring(focused ? 1 : 0, spring.snappy);
  }, [focused, s]);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -s.value * 1.5 }, { scale: 1 + s.value * 0.06 }] }));
  return (
    <Pressable
      haptic="selection"
      depth="subtle"
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={badge ? t('tab.needAttention', { label, count: badge }) : label}
      style={styles.item}
      testID={`tab-${id}`}
    >
      <Animated.View style={iconStyle}>
        <Icon name={icon} size={21} tint={focused ? colors.textPrimary : colors.textTertiary} />
        {badge ? <View style={styles.badge} /> : null}
      </Animated.View>
      <Text variant="caption" tint={focused ? colors.textPrimary : colors.textTertiary} style={styles.label} maxFontSizeMultiplier={1.15}>
        {label}
      </Text>
    </Pressable>
  );
}

function FilTab({ focused, onPress, aura }: { focused: boolean; onPress: () => void; aura: string }): React.ReactElement {
  return (
    <Pressable
      haptic="press"
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={t('tab.filA11y')}
      style={styles.filSlot}
      testID="tab-fil"
    >
      <View style={[styles.filRing, { borderColor: focused ? aura : `${aura}66`, shadowColor: aura }]}>
        <Image source={FIL_PEEK} style={styles.filImage} resizeMode="contain" />
      </View>
    </Pressable>
  );
}

export function TabBar({ state, navigation }: BottomTabBarProps): React.ReactElement | null {
  const desktop = useDesktop();
  const insets = useSafeAreaInsets();
  const { brief, presence } = useBrief();
  const aura = MOOD_STYLE[presence.mood].aura;
  // On a computer the sidebar (Sidebar.tsx) does this job.
  if (desktop) return null;
  return (
    <View pointerEvents="box-none" style={[styles.host, { paddingBottom: insets.bottom }]}>
      <View style={styles.bar}>
        <BlurView intensity={50} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, styles.tint]} />
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const meta = TABS[route.name];
          if (!meta) return null;
          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
          };
          if (route.name === 'fil') return <FilTab key={route.key} focused={focused} onPress={onPress} aura={aura} />;
          return (
            <TabItem
              key={route.key}
              id={meta.id}
              label={t(meta.label)}
              icon={meta.icon}
              focused={focused}
              onPress={onPress}
              badge={route.name === 'index' && brief.needsAttention > 0 && !focused ? brief.needsAttention : undefined}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // In normal flow (not absolute) so the bar stays pinned to the bottom edge and scenes end above it.
  host: {
    alignItems: 'center',
    backgroundColor: 'rgb(20,18,26)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderStrong,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: size.tabBar,
    width: '100%',
    maxWidth: 480,
    overflow: 'visible',
  },
  tint: { backgroundColor: 'rgba(20,18,26,0.78)' },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', height: size.tabBar, gap: 3 },
  label: { fontSize: 11, lineHeight: 13 },
  badge: { position: 'absolute', top: -2, right: -4, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, borderWidth: 1.5, borderColor: colors.surface },
  filSlot: { flex: 1, alignItems: 'center', justifyContent: 'center', height: size.tabBar },
  filRing: {
    width: 58,
    height: 58,
    borderRadius: 29,
    marginTop: -FIL_OVERHANG,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'flex-end',
    overflow: 'hidden',
    shadowOpacity: 0.5,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  filImage: { width: 54, height: 51, marginBottom: -1 },
});
