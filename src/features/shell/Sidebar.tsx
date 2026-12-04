import React from 'react';
import { Image, Pressable as RNPressable, StyleSheet, View } from 'react-native';
import { router, usePathname, type Href } from 'expo-router';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { fonts } from '@/design/typography';
import { SIDEBAR_FULL, SIDEBAR_RAIL } from '@/design/responsive';
import { MOOD_STYLE } from '@/fil/moods';
import { useBrief } from '@/hooks/useReadings';
import { PlanBadge } from '@/features/plans/PlanBadge';
import { usePlan } from '@/services/supabase';
import { useSyncStatus } from '@/services/sync/sync';
import { useAccountStore } from '@/state/accountStore';
import { useProfileStore } from '@/state/profileStore';
import { Avatar } from '@/ui/Avatar';
import { Icon, type IconName } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { t, type Key } from '@/i18n';

const FIL_PEEK = require('../../../assets/fil/fil-peek.png');

type Section = 'home' | 'people' | 'fil' | 'radar' | 'you';

const ITEMS: { id: Section; label: Key; icon: IconName; href: Href }[] = [
  { id: 'home', label: 'tab.home', icon: 'home', href: '/(tabs)' },
  { id: 'people', label: 'tab.people', icon: 'users', href: '/(tabs)/people' },
  { id: 'fil', label: 'tab.fil', icon: 'message-circle', href: '/(tabs)/fil' },
  { id: 'radar', label: 'tab.radar', icon: 'crosshair', href: '/(tabs)/radar' },
  { id: 'you', label: 'tab.you', icon: 'user', href: '/(tabs)/you' },
];

/** Which part of the app a page belongs to, so its item stays lit while deeper in. */
export function sectionOf(pathname: string): Section {
  const p = pathname.replace(/\/+$/, '') || '/';
  if (/^\/person\/[^/]+\/(radar|friendzone|compatibility)$/.test(p)) return 'radar';
  if (p === '/people' || p.startsWith('/person')) return 'people';
  if (p === '/radar' || p.startsWith('/date') || ['/decode', '/practice', '/wrapped'].some((x) => p.startsWith(x))) return 'radar';
  if (p === '/fil' || ['/ask', '/reply', '/openers', '/profile-review', '/photos', '/insights', '/import'].some((x) => p.startsWith(x))) return 'fil';
  if (p === '/you' || ['/account', '/settings', '/plans', '/goals', '/badges', '/history', '/admin', '/pseudo'].some((x) => p.startsWith(x))) return 'you';
  return 'home';
}

function NavItem({ label, a11y, icon, active, rail, onPress, dot, testID }: { label: string; a11y: string; icon: IconName; active: boolean; rail: boolean; onPress: () => void; dot?: boolean; testID: string }): React.ReactElement {
  return (
    <RNPressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={a11y}
      accessibilityState={{ selected: active }}
      aria-selected={active}
      aria-current={active ? 'page' : undefined}
      testID={testID}
      style={(state) => {
        const hovered = (state as { hovered?: boolean }).hovered;
        return [styles.item, rail && styles.itemRail, active ? styles.itemActive : hovered ? styles.itemHover : null];
      }}
    >
      <View>
        <Icon name={icon} size={20} tint={active ? colors.textPrimary : colors.textSecondary} />
        {dot ? <View style={styles.dot} /> : null}
      </View>
      {rail ? null : (
        <Text variant="smallStrong" tint={active ? colors.textPrimary : colors.textSecondary} numberOfLines={1}>
          {label}
        </Text>
      )}
    </RNPressable>
  );
}

/** The computer's navigation: always on the left, on every page of the app. */
export function Sidebar({ mode }: { mode: 'full' | 'rail' }): React.ReactElement {
  const rail = mode === 'rail';
  const pathname = usePathname();
  const section = sectionOf(pathname);
  const { brief, presence } = useBrief();
  const aura = MOOD_STYLE[presence.mood].aura;
  const plan = usePlan();
  const isAdmin = useAccountStore((s) => s.isAdmin);
  const username = useAccountStore((s) => s.username);
  const name = useProfileStore((s) => s.profile.name);
  const sync = useSyncStatus();
  const shownName = username ?? name ?? '';

  // Also from deeper in a section: back to its main page, like tapping the current tab.
  const go = (href: Href) => router.navigate(href);

  return (
    <View style={[styles.root, { width: rail ? SIDEBAR_RAIL : SIDEBAR_FULL }]} testID="sidebar">
      <RNPressable onPress={() => go('/(tabs)')} accessibilityRole="link" accessibilityLabel="Fil" style={[styles.brand, rail && styles.brandRail]} testID="sidebar-brand">
        <View style={[styles.filRing, { borderColor: `${aura}99`, shadowColor: aura }]}>
          <Image source={FIL_PEEK} style={styles.filImage} resizeMode="contain" />
        </View>
        {rail ? null : <Text style={styles.wordmark}>Fil</Text>}
      </RNPressable>

      <RNPressable
        onPress={() => router.push({ pathname: '/import', params: { mode: 'screenshot' } })}
        accessibilityRole="button"
        accessibilityLabel={t('home.hero.title')}
        testID="sidebar-analyze"
        style={(state) => [styles.cta, rail && styles.ctaRail, (state as { hovered?: boolean }).hovered && styles.ctaHover]}
      >
        <Icon name="plus" size={18} tint={colors.onPrimary} />
        {rail ? null : (
          <Text variant="smallStrong" tint={colors.onPrimary} numberOfLines={1}>
            {t('home.hero.title')}
          </Text>
        )}
      </RNPressable>

      <View style={styles.nav} accessibilityRole="menu">
        {ITEMS.map((item) => (
          <NavItem
            key={item.id}
            testID={`side-${item.id}`}
            label={t(item.label)}
            a11y={item.id === 'home' && brief.needsAttention > 0 ? t('tab.needAttention', { label: t(item.label), count: brief.needsAttention }) : t(item.label)}
            icon={item.icon}
            active={section === item.id}
            rail={rail}
            dot={item.id === 'home' && brief.needsAttention > 0 && section !== 'home'}
            onPress={() => go(item.href)}
          />
        ))}
      </View>

      <View style={styles.spacer} />

      <RNPressable
        onPress={() => router.push('/account')}
        accessibilityRole="link"
        accessibilityLabel={t('account.title')}
        testID="sidebar-account"
        style={(state) => [styles.me, rail && styles.meRail, (state as { hovered?: boolean }).hovered && styles.itemHover]}
      >
        <View>
          <Avatar name={shownName || '?'} hue={265} size={34} />
          {sync.state === 'error' ? <View style={[styles.dot, styles.syncDot]} /> : null}
        </View>
        {rail ? null : (
          <View style={styles.meText}>
            <Text variant="smallStrong" numberOfLines={1}>
              {shownName}
            </Text>
            <PlanBadge plan={plan} admin={isAdmin} />
          </View>
        )}
      </RNPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    height: '100%',
    backgroundColor: colors.bgDeep,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.border,
    paddingVertical: space.lg,
    paddingHorizontal: space.md,
    gap: space.lg,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.xs, cursor: 'pointer' },
  brandRail: { justifyContent: 'center', paddingHorizontal: 0 },
  filRing: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    backgroundColor: colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'flex-end',
    overflow: 'hidden',
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
  },
  filImage: { width: 41, height: 39, marginBottom: -1 },
  wordmark: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 34, color: colors.textPrimary, letterSpacing: -0.4 },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    paddingHorizontal: space.md,
    cursor: 'pointer',
  },
  ctaRail: { width: 48, height: 48, alignSelf: 'center', paddingHorizontal: 0 },
  ctaHover: { backgroundColor: '#C6A9FF' },
  nav: { gap: space.xs },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    height: 44,
    paddingHorizontal: space.md,
    borderRadius: radius.sm,
    cursor: 'pointer',
  },
  itemRail: { justifyContent: 'center', paddingHorizontal: 0, height: 48 },
  itemActive: { backgroundColor: colors.surfaceHigh },
  itemHover: { backgroundColor: colors.surface },
  dot: { position: 'absolute', top: -2, right: -4, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, borderWidth: 1.5, borderColor: colors.bgDeep },
  syncDot: { backgroundColor: colors.warning, top: 0, right: 0 },
  spacer: { flex: 1 },
  me: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, borderRadius: radius.md, cursor: 'pointer' },
  meRail: { justifyContent: 'center' },
  meText: { flex: 1, gap: 4, alignItems: 'flex-start' },
});
