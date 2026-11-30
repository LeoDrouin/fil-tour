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

/** The admin account's pill: above every plan. */
export const ADMIN_STYLE: { fg: string; bg: string; icon: IconName } = { fg: colors.positive, bg: colors.positiveSoft, icon: 'shield' };

/** The user's plan as a small pill; always carries the plan's name ("Admin" for the admin account). */
export function PlanBadge({ plan, size = 'sm', admin = false }: { plan: Plan; size?: 'sm' | 'md'; admin?: boolean }): React.ReactElement {
  const s = admin ? ADMIN_STYLE : PLAN_STYLE[plan];
  return (
    <View style={[styles.badge, size === 'md' && styles.md, { backgroundColor: s.bg }]}>
      <Icon name={s.icon} size={size === 'md' ? 15 : 12} tint={s.fg} />
      <Text variant={size === 'md' ? 'label' : 'caption'} tint={s.fg} style={styles.text}>
        {admin ? t('admin.badge') : t(`plan.${plan}`)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space.xs, paddingHorizontal: space.sm + 2, paddingVertical: 3, borderRadius: radius.full },
  md: { paddingHorizontal: space.md, paddingVertical: space.xs + 1 },
  text: { fontWeight: '600' },
});
