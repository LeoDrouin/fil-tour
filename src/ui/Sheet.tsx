import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable as RNPressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { colors } from '@/design/colors';
import { radius, size, space } from '@/design/layout';
import { duration, spring } from '@/design/motion';
import { ScreenScrollContext } from './Screen';
import { Text } from './Text';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useDesktop } from '@/design/responsive';
import { IconButton } from './IconButton';
import { t } from '@/i18n';

interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  /** Scrollable body (default). Disable for short, fixed content. */
  scroll?: boolean;
  footer?: React.ReactNode;
  testID?: string;
}

const DISMISS_DISTANCE = 110;
const DISMISS_VELOCITY = 900;

/** Sheets still sliding away after being closed. */
const useClosingSheets = create<{ n: number }>()(() => ({ n: 0 }));
/** Sheets (menus, questions) open right now. */
const useOpenSheets = create<{ n: number }>()(() => ({ n: 0 }));

/** True while a menu or question is open: what would pop up meanwhile (a celebration) waits. */
export function useAnySheetOpen(): boolean {
  return useOpenSheets((st) => st.n > 0);
}
/** Longest wait for sheets to finish closing (in case one never reports it). */
const CLOSE_WAIT_MAX_MS = 1500;

/**
 * Runs `run` once every sheet being closed has gone. On iPhone, a card or a
 * screen opened while a sheet is still closing is closed along with it: the
 * question "Delete Maya?" asked from Maya's menu just vanished. Call this for
 * anything shown right after closing a sheet.
 */
export function afterSheetsClose(run: () => void): void {
  // Wait one turn: the sheet closed in the same tap reports itself after it renders.
  setTimeout(() => {
    if (useClosingSheets.getState().n === 0) {
      run();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      unsubscribe();
      clearTimeout(timer);
      // One more frame for the system to take the closed sheet off the screen.
      setTimeout(run, 50);
    };
    const unsubscribe = useClosingSheets.subscribe((state) => {
      if (state.n === 0) finish();
    });
    const timer = setTimeout(finish, CLOSE_WAIT_MAX_MS);
  }, 0);
}

/** Gesture-driven bottom sheet: drag the handle down or tap the scrim to close. */
export function Sheet({ visible, onClose, title, subtitle, children, scroll = true, footer, testID }: SheetProps): React.ReactElement | null {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduce = useReducedMotion();
  // On a computer: a dialog in the middle of the window, which rises a little as it fades in.
  const desktop = useDesktop();
  const from = desktop ? 24 : height;
  const [mounted, setMounted] = useState(visible);
  const mountedRef = useRef(visible);
  const y = useSharedValue(height);
  const scrim = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      mountedRef.current = true;
      setMounted(true);
      y.value = from;
      y.value = reduce ? withTiming(0, { duration: duration.fast }) : withSpring(0, spring.soft);
      scrim.value = withTiming(1, { duration: duration.base });
    } else if (mountedRef.current) {
      mountedRef.current = false;
      scrim.value = withTiming(0, { duration: duration.fast });
      y.value = withTiming(from, { duration: duration.base }, (done) => {
        if (done) runOnJS(setMounted)(false);
      });
    }
  }, [visible, from, reduce, y, scrim]);

  useEffect(() => {
    if (!visible) return;
    useOpenSheets.setState((st) => ({ n: st.n + 1 }));
    return () => useOpenSheets.setState((st) => ({ n: st.n - 1 }));
  }, [visible]);

  // Computer: Escape closes it, wherever the focus is (Safari doesn't move the focus
  // onto a clicked button, so the dialog itself may never see the key).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      closeRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [visible]);

  // Counted as closing from the moment it's asked to close until it's gone.
  const closing = mounted && !visible;
  useEffect(() => {
    if (!closing) return;
    useClosingSheets.setState((st) => ({ n: st.n + 1 }));
    return () => useClosingSheets.setState((st) => ({ n: st.n - 1 }));
  }, [closing]);

  const pan = Gesture.Pan()
    .activeOffsetY(8)
    .onUpdate((e) => {
      y.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (e.translationY > DISMISS_DISTANCE || e.velocityY > DISMISS_VELOCITY) {
        runOnJS(onClose)();
      } else {
        y.value = withSpring(0, spring.snappy);
      }
    });

  const panel = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }], ...(desktop ? { opacity: 1 - y.value / 24 } : null) }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: scrim.value }));

  if (!mounted) return null;

  const Body = scroll ? ScrollView : View;

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {/* Fields in a sheet must not scroll the screen behind it. */}
      <ScreenScrollContext.Provider value={null}>
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]}>
          <RNPressable style={styles.fill} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')} />
        </Animated.View>
        {/* Edge-to-edge Android doesn't resize for the keyboard either: padding on both. */}
        <KeyboardAvoidingView behavior="padding" style={desktop ? styles.center : styles.end} pointerEvents="box-none">
          <Animated.View
            testID={testID}
            accessibilityViewIsModal
            style={[styles.panel, desktop && styles.dialog, { maxHeight: height * (desktop ? 0.86 : 0.92), paddingBottom: Math.max(insets.bottom, space.lg) }, panel]}
          >
            <GestureDetector gesture={desktop ? Gesture.Tap() : pan}>
              <View style={[styles.grabArea, desktop && styles.dialogHead]}>
                {desktop ? (
                  <View style={styles.dialogClose}>
                    <IconButton icon="x" label={t('common.close')} onPress={onClose} testID="sheet-close" />
                  </View>
                ) : (
                  <View style={styles.grabber} />
                )}
                {title ? (
                  <View style={[styles.titles, desktop && styles.dialogTitles]}>
                    <Text variant="heading" accessibilityRole="header">
                      {title}
                    </Text>
                    {subtitle ? (
                      <Text variant="small" color="textSecondary">
                        {subtitle}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </GestureDetector>
            <Body
              style={styles.body}
              contentContainerStyle={scroll ? styles.bodyContent : undefined}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {scroll ? children : <View style={styles.bodyContent}>{children}</View>}
            </Body>
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
      </ScreenScrollContext.Provider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrim: { backgroundColor: colors.scrim },
  end: { flex: 1, justifyContent: 'flex-end' },
  center: { flex: 1, justifyContent: 'center', padding: space.x3 },
  dialog: { maxWidth: 560, borderRadius: radius.lg + 4, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 40, shadowOffset: { width: 0, height: 16 } },
  dialogHead: { paddingTop: space.xl, minHeight: space.xl },
  dialogClose: { position: 'absolute', top: space.sm, right: space.sm, zIndex: 1 },
  dialogTitles: { paddingRight: space.x4 },
  panel: {
    backgroundColor: colors.surfaceElevated,
    borderTopLeftRadius: radius.lg + 4,
    borderTopRightRadius: radius.lg + 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    width: '100%',
    maxWidth: size.contentMax + 80,
    alignSelf: 'center',
  },
  grabArea: { paddingTop: space.sm, paddingBottom: space.md, paddingHorizontal: space.xl },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong, marginBottom: space.md },
  titles: { gap: 2 },
  body: { flexGrow: 0 },
  bodyContent: { paddingHorizontal: space.xl, paddingBottom: space.lg, gap: space.lg },
  footer: { paddingHorizontal: space.xl, paddingTop: space.sm, gap: space.sm },
});
