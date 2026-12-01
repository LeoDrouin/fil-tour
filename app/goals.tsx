import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '@/design/colors';
import { fonts } from '@/design/typography';
import { radius, space } from '@/design/layout';
import { stagger } from '@/design/motion';
import { DAILY_XP, WEEKLY_XP } from '@/domain/goals';
import { TierBadge } from '@/features/goals/TierBadge';
import { AnimatedBar, DAILY_META, TIER_STYLE, WEEKLY_META, tierName } from '@/features/goals/tiers';
import { useWeekGoals } from '@/hooks/useReadings';
import { t, tn } from '@/i18n';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

export default function Goals(): React.ReactElement {
  const week = useWeekGoals();
  const { tier, nextTier, xp } = week;
  const from = tier.min;
  // Thresholds stay hidden: only the share of the way to the next tier is drawn.
  const toNext = nextTier ? (xp - from) / (nextTier.min - from) : 1;
  const heroColors: [string, string, string] = tier
    ? [`${TIER_STYLE[tier.id].gradient[1]}CC`, `${TIER_STYLE[tier.id].gradient[0]}55`, 'rgba(20,18,26,0.9)']
    : [colors.primaryStrong, '#B054C9', 'rgba(20,18,26,0.9)'];

  return (
    <Screen wide
      back
      navTitle={t('goals.title')}
      testID="screen-goals"
      actions={<IconButton icon="award" label={t('badges.title')} variant="filled" onPress={() => router.push('/badges')} testID="goals-badges" />}
    >
      <LinearGradient colors={heroColors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
        <View style={styles.eyebrow}>
          <Text variant="metadata" tint="rgba(255,255,255,0.8)" style={styles.flex} numberOfLines={1}>
            {t('goals.title')}
          </Text>
          <View style={styles.pill}>
            <Icon name="clock" size={12} tint="#FFFFFF" />
            <Text variant="caption" tint="#FFFFFF">
              {tn('goals.daysLeft_one', 'goals.daysLeft_other', week.daysLeft)}
            </Text>
          </View>
          {week.streak > 0 ? (
            <View style={styles.pill} accessibilityLabel={tn('goals.streak_one', 'goals.streak_other', week.streak)}>
              <Icon name="zap" size={12} tint="#FFFFFF" />
              <Text variant="caption" tint="#FFFFFF">
                {week.streak}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={styles.heroTop}>
          <Animated.View entering={ZoomIn.springify().damping(12)}>
            <TierBadge tier={tier.id} size={96} pulse />
          </Animated.View>
          <View style={styles.flex}>
            <Text style={styles.tierName} testID="goals-tier">
              {t('goals.tierLabel', { tier: tierName(tier.id) })}
            </Text>
            <Text variant="smallStrong" tint="rgba(255,255,255,0.9)">
              {t('goals.xp', { count: xp })}
            </Text>
            {nextTier ? (
              <View style={styles.next}>
                <AnimatedBar value={toNext} color={TIER_STYLE[tier.id].tone} height={7} delay={250} />
                <Text variant="caption" tint="rgba(255,255,255,0.8)">
                  {t('goals.toNext')}
                </Text>
              </View>
            ) : (
              <Text variant="caption" tint="rgba(255,255,255,0.85)">
                {t('goals.maxTier')}
              </Text>
            )}
          </View>
        </View>
      </LinearGradient>

      <View style={styles.block}>
        <View style={styles.blockHead}>
          <Text variant="heading">{t('goals.today')}</Text>
          <Text variant="label" color="textTertiary">
            {week.today.filter((g) => g.complete).length}/{week.today.length}
          </Text>
        </View>
        <View style={styles.daily}>
          {week.today.map((g, i) => {
            const meta = DAILY_META[g.id];
            const tint = g.complete ? colors.positive : meta.tint;
            return (
              <Animated.View key={g.id} entering={FadeInDown.delay(i * stagger).duration(300)} style={styles.dailyWrap}>
                <Pressable
                  testID={`daily-${g.id}`}
                  depth="subtle"
                  disabled={g.complete}
                  onPress={() => router.push(meta.href)}
                  accessibilityLabel={`${t(`goals.daily.${g.id}`)}${g.complete ? ' ✓' : ''}`}
                  style={[styles.dailyTile, g.complete && styles.done]}
                >
                  <View style={[styles.dailyIcon, { backgroundColor: `${tint}26` }]}>
                    <Icon name={g.complete ? 'check' : meta.icon} size={16} tint={tint} />
                  </View>
                  <Text variant="label" align="center" numberOfLines={2} color={g.complete ? 'textSecondary' : 'textPrimary'}>
                    {t(`goals.daily.${g.id}`)}
                  </Text>
                  <Text variant="caption" tint={tint}>
                    {g.complete ? '✓' : tn('goals.plus_one', 'goals.plus_other', DAILY_XP)}
                  </Text>
                </Pressable>
              </Animated.View>
            );
          })}
        </View>
      </View>

      <View style={styles.block}>
        <View style={styles.blockHead}>
          <Text variant="heading">{t('goals.week')}</Text>
          <Text variant="label" color="textTertiary">
            {t('goals.summary', { done: week.completed, total: week.goals.length })}
          </Text>
        </View>
        <View style={styles.list}>
          {week.goals.map((g, i) => {
            const meta = WEEKLY_META[g.id];
            const tint = g.complete ? colors.positive : meta.tint;
            return (
              <Animated.View key={g.id} entering={FadeInDown.delay((i + 3) * stagger).duration(300)}>
                <Pressable
                  testID={`goal-${g.id}`}
                  depth="subtle"
                  disabled={g.complete}
                  onPress={() => router.push(meta.href)}
                  accessibilityLabel={`${t(`goals.${g.id}`, { target: g.target })}. ${g.done}/${g.target}`}
                  accessibilityHint={g.complete ? undefined : t(`goals.cta.${g.id}`)}
                  style={[styles.goal, g.complete && styles.done]}
                >
                  <View style={[styles.goalIcon, { backgroundColor: `${tint}22` }]}>
                    <Icon name={g.complete ? 'check' : meta.icon} size={19} tint={tint} />
                  </View>
                  <View style={styles.goalText}>
                    <View style={styles.goalHead}>
                      <Text variant="smallStrong" numberOfLines={2} style={styles.flex}>
                        {t(`goals.${g.id}`, { target: g.target })}
                      </Text>
                      <View style={[styles.reward, { backgroundColor: `${tint}22` }]}>
                        <Text variant="caption" tint={tint}>
                          {g.complete ? '✓' : tn('goals.plus_one', 'goals.plus_other', WEEKLY_XP)}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.progressRow}>
                      <View style={styles.flex}>
                        <AnimatedBar value={g.done / g.target} color={tint} height={5} delay={(i + 3) * stagger} />
                      </View>
                      <Text variant="caption" color="textTertiary">
                        {g.done}/{g.target}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              </Animated.View>
            );
          })}
        </View>
        <Text variant="caption" color="textTertiary" align="center">
          {t('goals.howPoints')}
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { borderRadius: radius.lg, padding: space.lg, gap: space.md, overflow: 'hidden' },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  tierName: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 34, color: '#FFFFFF' },
  next: { gap: 4, marginTop: space.xs },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space.sm, paddingVertical: 3, borderRadius: radius.full, backgroundColor: 'rgba(255,255,255,0.16)' },
  block: { gap: space.sm },
  blockHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  daily: { flexDirection: 'row', gap: space.sm },
  dailyWrap: { flex: 1 },
  dailyTile: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    minHeight: 96,
  },
  dailyIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  done: { backgroundColor: colors.positiveSoft, borderColor: 'rgba(110,226,174,0.3)' },
  list: { gap: space.sm },
  goal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  goalIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  goalText: { flex: 1, gap: 4 },
  goalHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  reward: { paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.full },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
