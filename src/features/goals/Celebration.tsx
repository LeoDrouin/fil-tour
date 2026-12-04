import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { usePathname } from 'expo-router';
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { fonts } from '@/design/typography';
import { radius, space } from '@/design/layout';
import { DAILY_XP, TIERS, WEEKLY_XP, type DailyGoalId, type GoalId, type TierId, type WeekGoals } from '@/domain/goals';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useBadges } from '@/hooks/useBadges';
import { useKeyboardOpen } from '@/hooks/useKeyboardOpen';
import { useWeekGoals } from '@/hooks/useReadings';
import { haptics } from '@/services/haptics';
import { useRewardsStore } from '@/state/rewardsStore';
import { useAnySheetOpen } from '@/ui/Sheet';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { t, tn } from '@/i18n';
import type { Badge, BadgeId, Challenge, ChallengeId } from '@/domain/badges';
import { BADGE_META, BadgeIcon, CHALLENGE_META, badgeHint, badgeName } from './BadgeIcon';
import { TierBadge } from './TierBadge';
import { DAILY_META, TIER_STYLE, WEEKLY_META, tierName } from './tiers';

export type Achievement =
  | { kind: 'daily'; id: DailyGoalId }
  | { kind: 'weekly'; id: GoalId; target: number }
  | { kind: 'tier'; id: TierId }
  | { kind: 'badge'; id: BadgeId }
  | { kind: 'challenge'; id: ChallengeId };

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Everything achieved right now, each with a key unique to its day, week or month (badges: forever). */
export function achievements(week: WeekGoals, now: Date, extra: { badges?: readonly Badge[]; challenges?: readonly Challenge[] } = {}): { key: string; item: Achievement }[] {
  const day = dayKey(now);
  const wk = dayKey(week.start);
  const month = day.slice(0, 7);
  return [
    ...(extra.badges ?? []).filter((b) => b.earned).map((b) => ({ key: `b:${b.id}`, item: { kind: 'badge', id: b.id } as Achievement })),
    ...(extra.challenges ?? []).filter((c) => c.complete).map((c) => ({ key: `c:${month}:${c.id}`, item: { kind: 'challenge', id: c.id } as Achievement })),
    ...week.today.filter((g) => g.complete).map((g) => ({ key: `d:${day}:${g.id}`, item: { kind: 'daily', id: g.id } as Achievement })),
    ...week.goals.filter((g) => g.complete).map((g) => ({ key: `w:${wk}:${g.id}`, item: { kind: 'weekly', id: g.id, target: g.target } as Achievement })),
    // Bronze is where every week starts: only tiers earned above it are celebrated.
    ...TIERS.filter((tier) => tier.min > 0 && week.xp >= tier.min).map((tier) => ({ key: `t:${wk}:${tier.id}`, item: { kind: 'tier', id: tier.id } as Achievement })),
  ];
}

const SPARKS = 12;

/**
 * One spark of the burst around the icon: it flies out a little and fades,
 * once. Small and close to the icon, so the moment feels bright, not busy.
 */
function Spark({ index, tint }: { index: number; tint: string }): React.ReactElement {
  const p = useSharedValue(0);
  const angle = (index / SPARKS) * Math.PI * 2 + (index % 2 ? 0.2 : 0);
  const distance = 74 + (index % 3) * 14;
  useEffect(() => {
    p.value = withDelay(120 + (index % 4) * 30, withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) }));
  }, [index, p]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value < 0.15 ? p.value / 0.15 : 1 - (p.value - 0.15) / 0.85,
    transform: [{ translateX: Math.cos(angle) * distance * p.value }, { translateY: Math.sin(angle) * distance * p.value }, { scale: 1 - 0.6 * p.value }],
  }));
  const size = index % 3 === 0 ? 8 : 5;
  return <Animated.View pointerEvents="none" style={[styles.spark, { width: size, height: size, borderRadius: size / 2, backgroundColor: index % 4 === 0 ? colors.warning : tint, marginLeft: -size / 2, marginTop: -size / 2 }, style]} />;
}

/** A soft glow that swells once behind the icon. */
function Halo({ tint }: { tint: string }): React.ReactElement {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(1, { duration: 700, easing: Easing.out(Easing.quad) });
  }, [p]);
  const style = useAnimatedStyle(() => ({ opacity: 0.55 * p.value, transform: [{ scale: 0.6 + 0.4 * p.value }] }));
  return <Animated.View pointerEvents="none" style={[styles.halo, { backgroundColor: `${tint}33`, borderColor: `${tint}55` }, style]} />;
}

/** The "well done" moment: the ring fills, the check pops, confetti falls. */
export function Celebration({ item, onDone }: { item: Achievement; onDone: () => void }): React.ReactElement {
  const reduce = useReducedMotion();
  const [checked, setChecked] = useState(false);
  // Faded in by hand, not with an "entering" animation: on Android one that starts
  // while a screen opens (leaving a work screen for a form) never ran, and the
  // party stayed invisible over the new screen, taking its first tap.
  const shown = useSharedValue(0);
  const scrimStyle = useAnimatedStyle(() => ({ opacity: shown.value }));
  const cardStyle = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: (1 - shown.value) * (reduce ? 0 : 24) }] }));

  useEffect(() => {
    haptics.success();
    shown.value = withTiming(1, { duration: reduce ? 150 : 380, easing: Easing.out(Easing.cubic) });
    const timer = setTimeout(() => setChecked(true), reduce ? 0 : 650);
    return () => clearTimeout(timer);
  }, [reduce, shown]);

  const tier = item.kind === 'tier' ? TIER_STYLE[item.id] : null;
  const meta =
    item.kind === 'daily'
      ? { icon: DAILY_META[item.id].icon, tint: DAILY_META[item.id].tint }
      : item.kind === 'weekly'
        ? { icon: WEEKLY_META[item.id].icon, tint: WEEKLY_META[item.id].tint }
        : item.kind === 'challenge'
          ? { icon: 'award' as const, tint: CHALLENGE_META[item.id].color }
          : null;
  const tint = tier?.tone ?? (item.kind === 'badge' ? BADGE_META[item.id].color : meta?.tint) ?? colors.primary;
  const label =
    item.kind === 'daily'
      ? t(`goals.daily.${item.id}`)
      : item.kind === 'weekly'
        ? t(`goals.${item.id}`, { target: item.target })
        : item.kind === 'tier'
          ? t('celebrate.tierTitle', { tier: tierName(item.id) })
          : item.kind === 'badge'
            ? badgeName(item.id, false)
            : t(`challenge.${item.id}`);
  const xp = item.kind === 'daily' ? DAILY_XP : item.kind === 'weekly' ? WEEKLY_XP : 0;

  // Computer: Escape or Enter closes it, like the button.
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.key !== 'Enter') return;
      e.preventDefault();
      e.stopPropagation();
      done.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <Animated.View exiting={FadeOut.duration(180)} style={[styles.scrim, scrimStyle]} accessibilityViewIsModal testID="celebration">
      <Pressable depth="none" onPress={onDone} accessibilityLabel={t('celebrate.continue')} style={StyleSheet.absoluteFill}>
        <View />
      </Pressable>
      <Animated.View style={[styles.card, { borderColor: `${tint}55` }, cardStyle]} accessibilityLabel={t('celebrate.a11y', { goal: label })}>
        <View style={styles.stage}>
          {!reduce ? <Halo tint={tint} /> : null}
          {!reduce ? (
            <View style={styles.sparks} pointerEvents="none">
              {Array.from({ length: SPARKS }, (_, i) => (
                <Spark key={i} index={i} tint={tint} />
              ))}
            </View>
          ) : null}
          {item.kind === 'tier' ? (
            <TierBadge tier={item.id} size={132} />
          ) : item.kind === 'badge' ? (
            <BadgeIcon id={item.id} earned size={108} />
          ) : (
            <View style={[styles.medal, { backgroundColor: `${tint}22`, borderColor: tint }]}>
              {checked ? (
                <Animated.View key="check" entering={FadeIn.duration(220)} style={[styles.check, { backgroundColor: tint }]}>
                  <Icon name="check" size={34} tint={colors.textInverse} />
                </Animated.View>
              ) : meta ? (
                <Animated.View key="icon" entering={FadeIn.duration(220)}>
                  <Icon name={meta.icon} size={36} tint={tint} />
                </Animated.View>
              ) : null}
            </View>
          )}
        </View>
        <Text style={styles.title}>
          {item.kind === 'tier' ? label : item.kind === 'badge' ? t('celebrate.badgeTitle') : item.kind === 'challenge' ? t('celebrate.challengeTitle') : t('celebrate.title')}
        </Text>
        <Text variant="small" color="textSecondary" align="center">
          {item.kind === 'tier'
            ? t('celebrate.tierBody')
            : item.kind === 'badge'
              ? `${label} · ${badgeHint(item.id, false)}`
              : item.kind === 'challenge'
                ? t('celebrate.challengeBody', { name: label })
                : `${item.kind === 'daily' ? t('celebrate.daily') : t('celebrate.weekly')} · ${label}`}
        </Text>
        {xp ? (
          <Animated.View entering={FadeIn.delay(reduce ? 0 : 700).duration(300)} style={[styles.points, { backgroundColor: `${tint}26` }]}>
            <Icon name="star" size={14} tint={tint} />
            <Text variant="bodyStrong" tint={tint}>
              {tn('goals.plus_one', 'goals.plus_other', xp)}
            </Text>
          </Animated.View>
        ) : null}
        <Button testID="celebration-continue" label={t('celebrate.continue')} full onPress={onDone} />
      </Animated.View>
    </Animated.View>
  );
}

/**
 * Celebrations pop over whatever screen is open, so automated flow tests turn
 * them off by default; the celebration tests switch them back on.
 */
/** More fresh achievements than this at once is a bulk load, not something just done. */
const MAX_AT_ONCE = 3;

export const celebrationSettings = { enabled: process.env.NODE_ENV !== 'test' };

/**
 * Watches the goals and celebrates each one the moment it's met, wherever the
 * user is. On first run, what's already done is remembered without a party.
 */
/** Screens where the user is reading or acting on an AI answer. */
const WORK_SCREENS = ['/reply', '/import', '/openers', '/profile-review', '/ask', '/date/plan', '/decode', '/practice', '/photos'];
/** Screens where a "Bien joué !" would get in the way: choosing a plan (often right after "your trial is over"). */
const QUIET_SCREENS = ['/plans'];
/** A person's own work screens (Fil's friendzone read, the compatibility report). */
const PERSON_WORK = /^\/person\/[^/]+\/(friendzone|compatibility)$/;
/** After moving to another screen, how long to wait for it to settle (a field it focuses opens the keyboard). */
const SETTLE_MS = 600;

export function CelebrationHost(): React.ReactElement | null {
  const pathname = usePathname();
  const keyboardOpen = useKeyboardOpen();
  const sheetOpen = useAnySheetOpen();
  const [settledOn, setSettledOn] = useState(pathname);
  useEffect(() => {
    const timer = setTimeout(() => setSettledOn(pathname), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [pathname]);
  const week = useWeekGoals();
  const { badges, challenges } = useBadges();
  const { seen, ready, markSeen, start } = useRewardsStore();
  const [queue, setQueue] = useState<{ key: string; item: Achievement }[]>([]);
  const current = useMemo(() => achievements(week, new Date(), { badges, challenges }), [week, badges, challenges]);
  const signature = current.map((c) => c.key).join('|');

  useEffect(() => {
    const keys = current.map((c) => c.key);
    if (!ready) {
      start(keys);
      return;
    }
    const fresh = current.filter((c) => !seen.includes(c.key));
    if (!fresh.length) return;
    markSeen(fresh.map((c) => c.key));
    // Many at once means data arrived in bulk (a restored backup, a big import of old
    // history): remember them quietly rather than throwing a burst of parties.
    if (fresh.length > MAX_AT_ONCE) return;
    // Goals first, then only the highest new tier (no bronze-then-silver double party).
    // The goal first, then what it unlocked (badge, challenge), then the tier.
    const goals = fresh.filter((c) => c.item.kind === 'daily' || c.item.kind === 'weekly');
    const extras = fresh.filter((c) => c.item.kind === 'badge' || c.item.kind === 'challenge');
    const tiers = fresh.filter((c) => c.item.kind === 'tier');
    const top = tiers[tiers.length - 1];
    setQueue((q) => [...q, ...goals, ...extras, ...(top ? [top] : [])]);
    // Only reacts to what is achieved changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, ready]);

  const next = queue[0];
  // Fresh AI results come first: the party waits until the user leaves the screen.
  // It never interrupts typing either (the keyboard would hide its button), and
  // waits for a screen just opened to settle, and for an open menu or question to close.
  const busy = [...WORK_SCREENS, ...QUIET_SCREENS].some((p) => pathname === p || pathname.startsWith(`${p}/`)) || PERSON_WORK.test(pathname) || keyboardOpen || sheetOpen || settledOn !== pathname;
  if (!next || !celebrationSettings.enabled || busy) return null;
  return <Celebration key={next.key} item={next.item} onDone={() => setQueue((q) => q.slice(1))} />;
}

const styles = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center', padding: space.xl, zIndex: 50 },
  stage: { width: 150, height: 150, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 150, height: 150, borderRadius: 75, borderWidth: 1 },
  sparks: { position: 'absolute', left: 75, top: 75, width: 0, height: 0 },
  spark: { position: 'absolute', left: 0, top: 0 },
  medal: { width: 104, height: 104, borderRadius: 52, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  card: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    gap: space.md,
    padding: space.xl,
    paddingTop: space.xxl,
    borderRadius: radius.lg,
    borderWidth: 1,
    backgroundColor: colors.surfaceElevated,
  },
  check: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.serif, fontSize: 36, lineHeight: 40, color: colors.textPrimary, textAlign: 'center' },
  points: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, paddingVertical: space.xs + 2, borderRadius: radius.full },
});
