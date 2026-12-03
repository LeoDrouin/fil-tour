import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, Keyboard, KeyboardAvoidingView, LayoutAnimation, Platform, StyleSheet, TextInput, View, type LayoutChangeEvent, type RefreshControlProps, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { goBack } from '@/utils/nav';
import Animated, { Extrapolation, interpolate, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { NavigationContext } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNetInfo } from '@react-native-community/netinfo';
import { colors } from '@/design/colors';
import { size, space } from '@/design/layout';
import { DESKTOP_CONTENT_MAX, DESKTOP_READING_MAX, useDesktop } from '@/design/responsive';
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
  /** On a computer: a wide page (dashboards, lists in columns) instead of a reading-width one. */
  wide?: boolean;
  testID?: string;
}

/**
 * iPhone card (a page opened as a sheet, ~70 pt below the top of the screen):
 * what is measured inside it starts at the card's top, while the keyboard's
 * position starts at the screen's. The card always reaches the bottom of the
 * screen, so its offset is what the screen has below the measured page.
 * Elsewhere both start at the screen's top: no offset.
 */
function cardShift(inSheet: boolean, rootTop: number, rootHeight: number): number {
  if (Platform.OS !== 'ios' || !inSheet) return 0;
  return Math.max(0, Math.round(Dimensions.get('screen').height - (rootTop + rootHeight)));
}

/**
 * iPhone: the room the keyboard takes at the bottom of the screen.
 * KeyboardAvoidingView mixes the card's coordinates with the keyboard's: in a
 * card it left the card's offset under the keyboard, and the last field or
 * button of the page with it. The page is measured here, at each move of the
 * keyboard, and placed on the screen with cardShift.
 */
function useIosKeyboardRoom(enabled: boolean, inSheet: boolean, root: React.RefObject<View | null>): number {
  const [room, setRoom] = useState(0);
  useEffect(() => {
    if (!enabled || Platform.OS !== 'ios') return;
    const place = (screenY: number, duration = 0, easing?: string) => {
      root.current?.measureInWindow((_x, top, _w, height) => {
        // With "Prefer cross-fade transitions" iOS reports the keyboard at 0: no room then.
        const next = screenY <= 0 ? 0 : Math.max(0, Math.round(top + height + cardShift(inSheet, top, height) - screenY));
        setRoom((prev) => {
          if (prev === next) return prev;
          if (duration > 0) {
            const type = (easing && (LayoutAnimation.Types as Record<string, string>)[easing]) || 'keyboard';
            LayoutAnimation.configureNext({ duration, update: { duration, type: type as never } });
          }
          return next;
        });
      });
    };
    // Arriving while the keyboard is already up.
    const metrics = Keyboard.isVisible() ? Keyboard.metrics() : undefined;
    if (metrics) place(metrics.screenY);
    const sub = Keyboard.addListener('keyboardWillChangeFrame', (e) => place(e.endCoordinates.screenY, e.duration, e.easing));
    return () => sub.remove();
  }, [enabled, inSheet, root]);
  return room;
}

/**
 * The tab bar sits in layout flow below the scene, but the Fil button rises
 * above it, so tab screens keep that overhang clear plus breathing room.
 */
export function useTabBarInset(): number {
  const desktop = useDesktop();
  // A computer has no tab bar (the sidebar is on the side).
  return desktop ? space.x3 : FIL_OVERHANG + space.xl;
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
  wide,
  testID,
}: ScreenProps): React.ReactElement {
  const desktop = useDesktop();
  // On a computer the column is wider and the top bar lines up with it.
  const columnMax = desktop ? ((wide ?? tab) ? DESKTOP_CONTENT_MAX : DESKTOP_READING_MAX) : size.contentMax;
  const column = desktop ? { maxWidth: columnMax } : null;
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
  const rootRef = useRef<View>(null);
  const navigation = useContext(NavigationContext);
  const showBarRef = useRef(false);
  const iosKeyboardRoom = useIosKeyboardRoom(!!keyboard, inSheet, rootRef);

  // Scrolls only when the field is hidden (under the keyboard, the footer or
  // the bar), and only by what it takes: a field already in view never moves.
  const reveal = useCallback(
    (field: Measurable | null, again = Platform.OS === 'android') => {
      // Browsers bring a focused field into view themselves (and have no keyboard metrics to read).
      if (!field || !scroll || Platform.OS === 'web') return;
      try {
        // Everything is measured against the scroll area itself, in the same
        // coordinates as the field: on Android, window coordinates leave out the
        // status bar while the keyboard's position includes it, so mixing the two
        // put fields ~one status bar too low (under the keyboard or the fade).
        // The area starts at the top of the screen (content scrolls under the bar)
        // and ends above the footer and, once the screen has made room, the keyboard.
        // In an iPhone card, the keyboard is placed in the card's coordinates
        // (cardShift): taken as is, it sat ~70 pt too low there, and a field
        // hidden under it counted as in view.
        const area = areaRef.current;
        const root = rootRef.current;
        if (!area || !root) return;
        root.measureInWindow((_rx, rootTop, _rw, rootHeight) => {
          area.measureInWindow((_ax, areaTop, _aw, areaHeight) => {
            field.measureInWindow((_x, top, _w, height) => {
              const screenY = Keyboard.metrics()?.screenY ?? Dimensions.get('screen').height;
              const keyboardTop = Platform.OS === 'android' ? screenY + areaTop : screenY - cardShift(inSheet, rootTop, rootHeight);
              const visibleTop = areaTop + insets.top + (showBarRef.current ? NAV_HEIGHT : 0) + space.sm;
              // The bottom fade darkens its last strip: the field goes above it, not under it.
              const visibleBottom = Math.min(areaTop + areaHeight, keyboardTop) - space.xs - FADE_HEIGHT;
              const delta = revealDelta(top, height, visibleTop, visibleBottom);
              if (delta !== 0) scrollRef.current?.scrollTo({ y: Math.max(0, y.value + delta), animated: true });
            });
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
    [scroll, scrollRef, insets.top, y, inSheet],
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

  // Computer: the window's title follows the page; Escape goes back (or closes),
  // like the back / x button. A first Escape in a text field only leaves the field.
  const pageTitle = navTitle ?? title;
  const canLeave = !!(back || close);
  const leaveRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined' || !navigation) return;
    // After the root layout's own "Fil" for the new address (app/_layout.tsx), hence the timeout.
    const name = () => {
      if (navigation.isFocused()) setTimeout(() => (document.title = pageTitle ? `${pageTitle} · Fil` : 'Fil'), 0);
    };
    name();
    const unsub = navigation.addListener('focus', name);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !canLeave || !navigation.isFocused()) return;
      // A dialog or menu is open: Escape is for it.
      if (document.querySelector('[aria-modal="true"]')) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
        el.blur();
        return;
      }
      e.preventDefault();
      leaveRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unsub();
      window.removeEventListener('keydown', onKey);
    };
  }, [navigation, pageTitle, canLeave]);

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
    // A second tap lands on the page already leaving (it's still drawn while it slides out):
    // nothing more to do. Acting again would find no page behind it and take the fallback.
    if (navigation && !navigation.isFocused()) return;
    if (onBack) onBack();
    else goBack('/');
  };
  leaveRef.current = handleBack;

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
      showsVerticalScrollIndicator={desktop}
      refreshControl={refreshControl}
      contentContainerStyle={[styles.content, desktop && styles.contentDesktop, { paddingTop: topPad, paddingBottom: bottomPad }]}
    >
      <View style={[styles.column, column, contentStyle]}>
        {header}
        {children}
      </View>
    </Animated.ScrollView>
  ) : (
    <View style={[styles.fill, styles.fixed, desktop && styles.contentDesktop, { paddingTop: topPad }]}>
      <View style={[styles.column, column, styles.fill, contentStyle]}>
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
          <View style={[styles.column, column]}>{footer}</View>
        </View>
      ) : null}
    </>
  );

  return (
    <ScreenScrollContext.Provider value={scrollContext}>
    <View ref={rootRef} style={styles.root} testID={testID}>
      {keyboard && Platform.OS === 'ios' ? (
        <View style={[styles.fill, { paddingBottom: iosKeyboardRoom }]}>{body}</View>
      ) : keyboard ? (
        // Expo apps are edge-to-edge on Android: the window no longer resizes for the
        // keyboard, so both platforms need padding or the composer stays under it.
        // On Android the keyboard's "closed" position it reports leaves ~78dp of
        // padding behind once it hides (composer stuck above an empty strip): the
        // padding only applies while the keyboard is actually open.
        <KeyboardAvoidingView style={styles.fill} behavior="padding" enabled={keyboardOpen}>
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
          <View style={[styles.barRow, desktop && [styles.barRowDesktop, { maxWidth: columnMax + 2 * space.xxl }]]} pointerEvents="box-none">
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
  contentDesktop: { paddingHorizontal: space.x3 },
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
  barRowDesktop: { width: '100%', alignSelf: 'center', paddingHorizontal: space.lg },
  barSide: { minWidth: 88, flexDirection: 'row', alignItems: 'center' },
  barRight: { justifyContent: 'flex-end', gap: space.xs },
  barTitle: { flex: 1, alignItems: 'center' },
});
