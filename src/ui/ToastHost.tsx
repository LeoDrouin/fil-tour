import React, { useEffect } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNetInfo } from '@react-native-community/netinfo';
import { useInSheet } from './sheets';
import { colors } from '@/design/colors';
import { radius, size, space } from '@/design/layout';
import { useToastStore, type Toast } from '@/state/toastStore';
import { Icon } from './Icon';
import { Pressable } from './Pressable';
import { Text } from './Text';

const ICON = { success: 'check', info: 'info', error: 'alert-circle' } as const;
const TINT = { success: colors.positive, info: colors.primary, error: colors.negative } as const;

/**
 * How long a toast stays: long enough to read it. "Copied" goes quickly; an
 * error that says what to do (two lines) stays up to 6 s, and never less than
 * 4 s. A toast with a button stays long enough to reach the button.
 */
export function toastDuration(toast: Pick<Toast, 'message' | 'tone' | 'action'>): number {
  if (toast.action) return 6500;
  const reading = 1200 + 55 * toast.message.length;
  return Math.min(6000, Math.max(toast.tone === 'error' ? 4000 : 2400, reading));
}

/**
 * `inModal`: a second host inside a modal screen. On iPhone a modal covers the
 * whole app, the main host included, so without it a toast ("Copied", an error)
 * would show behind the modal, unseen. That one doesn't announce: the main one does.
 */
export function ToastHost({ inModal = false }: { inModal?: boolean }): React.ReactElement | null {
  const current = useToastStore((s) => s.current);
  const dismiss = useToastStore((s) => s.dismiss);
  const insets = useSafeAreaInsets();
  // Below the screen's top bar: over it, the toast hid the back / close button
  // and took the tap meant for it. In an iPhone card the status bar isn't above.
  // Offline, the "offline" pill is in that spot: the toast goes under it.
  const offline = useNetInfo().isConnected === false;
  const top = (useInSheet() ? 0 : insets.top) + size.navBar + (offline ? size.offlineBanner : 0);

  useEffect(() => {
    if (!current) return;
    if (!inModal) AccessibilityInfo.announceForAccessibility(current.message);
    const t = setTimeout(dismiss, toastDuration(current));
    return () => clearTimeout(t);
  }, [current, dismiss, inModal]);

  if (!current) return null;
  return (
    <View pointerEvents="box-none" style={[styles.host, { top: top + space.xs }]}>
      <Animated.View key={current.id} entering={FadeInUp.springify().damping(18)} exiting={FadeOutUp.duration(160)} style={styles.toast} accessibilityLiveRegion="polite" pointerEvents="box-none">
        {/* Only the button takes taps: the rest lets them through to the screen. */}
        <View pointerEvents="none" style={[styles.icon, { backgroundColor: `${TINT[current.tone]}22` }]}>
          <Icon name={ICON[current.tone]} size={15} tint={TINT[current.tone]} />
        </View>
        <View pointerEvents="none" style={styles.message}>
          <Text variant="smallStrong" numberOfLines={2}>
            {current.message}
          </Text>
        </View>
        {current.action ? (
          <Pressable
            onPress={() => {
              // Dismiss first: the action may show its own toast ("Added to…"),
              // which dismissing afterwards would wipe before anyone sees it.
              const action = current.action;
              dismiss();
              action?.onPress();
            }}
            style={styles.action}
            accessibilityLabel={current.action.label}
          >
            <Text variant="label" color="primary">
              {current.action.label}
            </Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: space.lg, right: space.lg, alignItems: 'center', zIndex: 100 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    backgroundColor: colors.surfaceHigh,
    borderRadius: radius.full,
    paddingLeft: space.sm,
    paddingRight: space.lg,
    paddingVertical: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    maxWidth: 520,
  },
  icon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  message: { flexShrink: 1 },
  action: { minHeight: 32, justifyContent: 'center', paddingLeft: space.sm },
});
