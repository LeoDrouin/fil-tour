import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { space } from '@/design/layout';
import type { WeekGoals } from '@/domain/goals';
import { t } from '@/i18n';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { TierBadge } from './TierBadge';
import { AnimatedBar, TIER_STYLE, tierName } from './tiers';

/** Share of the way from the current tier to the next one (thresholds never shown). */
export function tierProgress(week: WeekGoals): number {
  if (!week.nextTier) return 1;
  const from = week.tier.min;
  return (week.xp - from) / (week.nextTier.min - from);
}

/** The week's tier at a glance, next to the greeting: its emblem, its name, the way to the next. */
export function WeekRing({ week }: { week: WeekGoals }): React.ReactElement {
  return (
    <Pressable testID="goals-card" depth="subtle" onPress={() => router.push('/goals')} accessibilityLabel={t('goals.tierA11y', { tier: tierName(week.tier.id) })} style={styles.root}>
      <TierBadge tier={week.tier.id} size={64} pulse />
      <Text variant="label" tint={TIER_STYLE[week.tier.id].tone} numberOfLines={1}>
        {tierName(week.tier.id)}
      </Text>
      <View style={styles.bar}>
        <AnimatedBar value={tierProgress(week)} color={TIER_STYLE[week.tier.id].tone} height={4} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', gap: space.xs, width: 78 },
  bar: { width: 56 },
});
