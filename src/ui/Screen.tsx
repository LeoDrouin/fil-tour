import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { Dimensions, Keyboard, KeyboardAvoidingView, Platform, StyleSheet, TextInput, View, type LayoutChangeEvent, type RefreshControlProps, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { goBack } from '@/utils/nav';
import Animated, { Extrapolation, interpolate, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { NavigationContext } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNetInfo } from '@react-native-community/netinfo';
import { colors } from '@/design/colors';
import { size, space } from '@/design/layout';
import { FIL_OVERHANG } from '@/features/shell/TabBar';
import { IconButton } from './IconButton';
import { ToastHost } from './ToastHost';
import { useInSheet } from './sheets';
import { Text } from './Text';
import { t } from '@/i18n';
import { useKeyboardOpen } from '@/hooks/useKeyboardOpen';

const NAV_HEIGHT = size.navBar;

const FADE = ['rgba(11,10,15,0)', colors.bg] as const;
const FADE_HEIGHT = space.x4;

/** Something on screen that can be measured, like a TextInput. */
interface Measurable {
  measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => void;
}

/**
 * How far to scroll so a field (top and height on screen) sits between
 * visibleTop and visibleBottom: 0 when it's already there, else the least
 * that brings it in. A field taller than the room keeps its top in view.
 */
const REVEAL_SLACK = 6;

export function revealDelta(top: number, height: number, visibleTop: number, visibleBottom: number): number {
  let delta = 0;
  if (top + height > visibleBottom) delta = top + height - visibleBottom;
  if (top - delta < visibleTop) delta = top - visibleTop;
  // A few pixels are left alone: Android already scrolls a focused field into view
  // itself, and a second little nudge on top of it would only make the screen tremble.
  return Math.abs(delta) < REVEAL_SLACK ? 0 : delta;
}

/**
 * Lets a field ask the screen around it to scroll it into view above the
 * keyboard. Without it, a field low on the page stays under the keyboard or
 * the footer buttons.
 */
export const ScreenScrollContext = createContext<{ reveal: (field: Measurable | null) => void } | null>(null);

interface ScreenProps {
  title?: string;
  eyebrow?: string;
  subtitle?: string;
  /** Compact title shown in the bar once the large title scrolls away. */
  navTitle?: string;
  /** Small line under the bar title (fixed screens only). */
  navSubtitle?: string;
  back?: boolean;
  /** Close (x) instead of back, for modal flows. */
  close?: boolean;
  onBack?: () => void;
  actions?: React.ReactNode;
  scroll?: boolean;
  /** Screen lives inside the tab bar layout. */
  tab?: boolean;
  footer?: React.ReactNode;
  /** 'hide': the footer steps aside while the keyboard is up, leaving room to type. */
  footerOnKeyboard?: 'show' | 'hide';
  keyboard?: boolean;
  children: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  testID?: string;
}

/**
 * The tab bar sits in layout flow below the scene, but the Fil button rises
 * above it, so tab screens keep that overhang clear plus breathing room.
 */
export function useTabBarInset(): number {
  return FIL_OVERHANG + space.xl;
}

export function Screen({
  title,
  eyebrow,
  subtitle,
  navTitle,
  navSubtitle,
  back,
  close,
  onBack,
  actions,
  scroll = true,
  tab,
  footer,
  footerOnKeyboard = 'show',
  keyboard,
  children,
  contentStyle,
  refreshControl,
  testID,
}: ScreenProps): React.ReactElement {
  const safeInsets = useSafeAreaInsets();
  // An iPhone card already starts below the status bar: no room to leave for it.
  const inSheet = useInSheet();
  const insets = useMemo(() => (inSheet ? { ...safeInsets, top: 0 } : safeInsets), [inSheet, safeInsets]);
  const tabInset = useTabBarInset();
  const keyboardOpen = useKeyboardOpen(!!keyboard);
  const y = useSharedValue(0);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const footerRef = useRef<View>(null);
  const areaRef = useRef<View>(null);
  const navigation = useContext(NavigationContext);
  const showBarRef = useRef(false);

  // Scrolls only when the field is hidden (under the keyboard, the footer or
  // the bar), and only by what it takes: a field already in view never moves.
  const reveal = useCallback(
    (field: Measurable | null, again = Platform.OS === 'android') => {
      if (!field || !scroll) return;
      try {
        // Everything is measured against the scroll area itself, in the same
        // coordinates as the field: on Android, window coordinates leave out the
        // status bar while the keyboard's position includes it, so mixing the two
        // put fields ~one status bar too low (under the keyboard or the fade).
        // The area starts at the top of the screen (content scrolls under the bar)
        // and ends above the footer and, once the screen has made room, the keyboard.
        const area = areaRef.current;
        if (!area) return;
        area.measureInWindow((_ax, areaTop, _aw, areaHeight) => {
          field.measureInWindow((_x, top, _w, height) => {
            const keyboardTop = (Keyboard.metrics()?.screenY ?? Dimensions.get('screen').height) + areaTop;
            const visibleTop = areaTop + insets.top + (showBarRef.current ? NAV_HEIGHT : 0) + space.sm;
            // The bottom fade darkens its last strip: the field goes above it, not under it.
            const visibleBottom = Math.min(areaTop + areaHeight, keyboardTop) - space.xs - FADE_HEIGHT;
            const delta = revealDelta(top, height, visibleTop, visibleBottom);
            if (delta !== 0) scrollRef.current?.scrollTo({ y: Math.max(0, y.value + delta), animated: true });
          });
        });
      } catch {
        // Not measurable (unmounted meanwhile): nothing to reveal.
      }
      // Android moves a focused field itself once the keyboard has resized the
      // screen, after this ran, and leaves it flush with the keyboard (under the
      // fade), or hidden for a field focused on arrival: check once more then.
      if (again) setTimeout(() => reveal(field, false), 350);
    },
    [scroll, scrollRef, insets.top, y],
  );
  const scrollContext = useMemo(() => ({ reveal }), [reveal]);

  // While the keyboard opens, the area shrinks in steps and Android scrolls the
  // focused field back flush with the keyboard (under the fade) at each one:
  // once the size settles, the field typed in is placed again.
  const areaHeight = useRef(0);
  const onAreaLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const h = e.nativeEvent.layout.height;
      if (Math.abs(h - areaHeight.current) < 1) return;
      areaHeight.current = h;
      if (!Keyboard.isVisible()) return;
      const focused = TextInput.State.currentlyFocusedInput() as unknown as Measurable | null;
      if (focused) setTimeout(() => reveal(focused, false), 60);
    },
    [reveal],
  );

  // Leaving a screen (another tab, or a page pushed on top) rewinds it, so
  // coming back always starts at the top instead of wherever it was left.
  useEffect(() => {
    if (!navigation || !scroll) return;
    return navigation.addListener('blur', () => {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      y.value = 0;
    });
  }, [navigation, scroll, scrollRef, y]);

  const onScroll = useAnimatedScrollHandler((e) => {
    y.value = e.contentOffset.y;
  });

  // Fixed (non-scrolling) screens show their bar and title from the start.
  const barBg = useAnimatedStyle(() => ({ opacity: scroll ? interpolate(y.value, [0, 40], [0, 1], Extrapolation.CLAMP) : 1 }));
  const barTitle = useAnimatedStyle(() => ({
    opacity: scroll ? interpolate(y.value, [36, 76], [0, 1], Extrapolation.CLAMP) : 1,
    transform: [{ translateY: scroll ? interpolate(y.value, [36, 76], [6, 0], Extrapolation.CLAMP) : 0 }],
  }));

  const showBar = back || close || !!actions || !!navTitle || !!title;
  showBarRef.current = showBar;
  // Offline, a pill sits under the bar (OfflineBanner): the content starts below it
  // instead of showing through around it.
  const offline = useNetInfo().isConnected === false;
  const topPad = offline && !inSheet ? insets.top + NAV_HEIGHT + space.xs + size.offlineBanner : insets.top + (showBar ? NAV_HEIGHT : space.md);
  // Always at least the fade: the last field or button can scroll out from under it.
  const bottomPad = Math.max(FADE_HEIGHT, tab ? tabInset : footer ? space.lg : Math.max(insets.bottom, space.lg) + space.lg);

  const handleBack = () => {
    if (onBack) onBack();
    else goBack('/');
  };

  const header = title ? (
    <View style={styles.titleBlock}>
      {eyebrow ? (
        <Text variant="metadata" color="textTertiary">
          {eyebrow}
        </Text>
      ) : null}
      <Text variant="title" accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? (
        <Text variant="body" color="textSecondary">
          {subtitle}
        </Text>
      ) : null}
    </View>
  ) : null;

  const inner = scroll ? (
    <Animated.ScrollView
      ref={scrollRef}
      onScroll={onScroll}
      scrollEventThrottle={16}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      showsVerticalScrollIndicator={false}
      refreshControl={refreshControl}
      contentContainerStyle={[styles.content, { paddingTop: topPad, paddingBottom: bottomPad }]}
    >
      <View style={[styles.column, contentStyle]}>
        {header}
        {children}
      </View>
    </Animated.ScrollView>
  ) : (
    <View style={[styles.fill, styles.fixed, { paddingTop: topPad }]}>
      <View style={[styles.column, styles.fill, contentStyle]}>
        {header}
        {children}
      </View>
    </View>
  );

  const body = (
    <>
      <View ref={areaRef} style={styles.fill} onLayout={onAreaLayout}>
        {inner}
        {/* Content fades out at the bottom edge instead of being sliced mid-section. */}
        {scroll ? <LinearGradient colors={FADE} style={styles.fade} pointerEvents="none" /> : null}
      </View>
      {footer && !(keyboardOpen && footerOnKeyboard === 'hide') ? (
        // Above an open keyboard the home-indicator inset would only leave a gap.
        <View ref={footerRef} style={[styles.footer, { paddingBottom: tab ? tabInset : keyboardOpen ? space.sm : Math.max(insets.bottom, space.md) }]}>
          <View style={styles.column}>{footer}</View>
        </View>
      ) : null}
    </>
  );

  return (
    <ScreenScrollContext.Provider value={scrollContext}>
    <View style={styles.root} testID={testID}>
      {keyboard ? (
        // Expo apps are edge-to-edge on Android: the window no longer resizes for the
        // keyboard, so both platforms need padding or the composer stays under it.
        // On Android the keyboard's "closed" position it reports leaves ~78dp of
        // padding behind once it hides (composer stuck above an empty strip): the
        // padding only applies while the keyboard is actually open.
        <KeyboardAvoidingView style={styles.fill} behavior="padding" enabled={Platform.OS === 'ios' || keyboardOpen}>
          {body}
        </KeyboardAvoidingView>
      ) : (
        body
      )}
      {showBar ? (
        <View style={[styles.bar, { paddingTop: insets.top, height: insets.top + NAV_HEIGHT }]} pointerEvents="box-none">
          <Animated.View style={[StyleSheet.absoluteFill, barBg]} pointerEvents="none">
            {/* Android has no real blur: there the bar is opaque so the big title never shows through. */}
            {Platform.OS === 'ios' ? <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} /> : null}
            <View style={[StyleSheet.absoluteFill, styles.barTint, Platform.OS !== 'ios' && styles.barSolid]} />
          </Animated.View>
          <View style={styles.barRow} pointerEvents="box-none">
            <View style={styles.barSide}>
              {back || close ? (
                <IconButton icon={close ? 'x' : 'chevron-left'} label={close ? t('common.close') : t('common.back')} variant="filled" onPress={handleBack} testID="nav-back" />
              ) : null}
            </View>
            <Animated.View style={[styles.barTitle, barTitle]} pointerEvents="none">
              <Text variant="subheading" numberOfLines={1}>
                {navTitle ?? title ?? ''}
              </Text>
              {navSubtitle ? (
                <Text variant="caption" color="textTertiary" numberOfLines={1}>
                  {navSubtitle}
                </Text>
              ) : null}
            </Animated.View>
            <View style={[styles.barSide, styles.barRight]}>{actions}</View>
          </View>
        </View>
      ) : null}
      {/* Modal screens (the ones with a close button) cover the main toast host on iPhone. */}
      {close && Platform.OS === 'ios' ? <ToastHost inModal /> : null}
    </View>
    </ScreenScrollContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  fill: { flex: 1 },
  fixed: { paddingHorizontal: space.xl },
  content: { paddingHorizontal: space.xl, flexGrow: 1 },
  column: { width: '100%', maxWidth: size.contentMax, alignSelf: 'center', gap: space.xxl },
  titleBlock: { gap: space.xs, paddingTop: space.sm },
  footer: {
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  bar: { position: 'absolute', top: 0, left: 0, right: 0 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: FADE_HEIGHT },
  barTint: { backgroundColor: 'rgba(11,10,15,0.72)', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  barSolid: { backgroundColor: colors.bg },
  barRow: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md },
  barSide: { minWidth: 88, flexDirection: 'row', alignItems: 'center' },
  barRight: { justifyContent: 'flex-end', gap: space.xs },
  barTitle: { flex: 1, alignItems: 'center' },
});
