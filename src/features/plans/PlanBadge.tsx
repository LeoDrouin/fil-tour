import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import type { Plan } from '@/domain/plans';
import { t } from '@/i18n';
import { Icon, type IconName } from '@/ui/Icon';
import { Text } from '@/ui/Text';

export const PLAN_STYLE: Record<Plan, { fg: string; bg: string; icon: IconName }> = {
  free: { fg: colors.textSecondary, bg: colors.mutedSoft, icon: 'user' },
  plus: { fg: colors.primary, bg: colors.primarySoft, icon: 'zap' },
  gold: { fg: colors.gold, bg: colors.goldSoft, icon: 'star' },
  vip: { fg: colors.accent, bg: colors.accentSoft, icon: 'award' },
};

/** The user's plan as a small pill; always carries the plan's name. */
export function PlanBadge({ plan, size = 'sm' }: { plan: Plan; size?: 'sm' | 'md' }): React.ReactElement {
  const s = PLAN_STYLE[plan];
  return (
    <View style={[styles.badge, size === 'md' && styles.md, { backgroundColor: s.bg }]}>
      <Icon name={s.icon} size={size === 'md' ? 15 : 12} tint={s.fg} />
      <Text variant={size === 'md' ? 'label' : 'caption'} tint={s.fg} style={styles.text}>
        {t(`plan.${plan}`)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space.xs, paddingHorizontal: space.sm + 2, paddingVertical: 3, borderRadius: radius.full },
  md: { paddingHorizontal: space.md, paddingVertical: space.xs + 1 },
  text: { fontWeight: '600' },
});
