import type { Href } from 'expo-router';
import { colors } from '@/design/colors';
import type { DailyGoalId, GoalId, TierId } from '@/domain/goals';
import type { IconName } from '@/ui/Icon';
import { t } from '@/i18n';

/** Each tier's metal: gradient, a solid tone for text, and its medal emoji. */
export const TIER_STYLE: Record<TierId, { gradient: [string, string]; tone: string; emoji: string }> = {
  bronze: { gradient: ['#E2A06A', '#8A522A'], tone: '#E9A877', emoji: '🥉' },
  silver: { gradient: ['#F1F3F8', '#8D96AA'], tone: '#D9DEEA', emoji: '🥈' },
  gold: { gradient: ['#FFE08A', '#C98E1A'], tone: '#FFD46B', emoji: '🥇' },
  diamond: { gradient: ['#A8EDFF', '#7B6BFF'], tone: '#A8E4FF', emoji: '💎' },
};

export const tierName = (id: TierId) => t(`tier.${id}`);

export const WEEKLY_META: Record<GoalId, { icon: IconName; tint: string; href: Href }> = {
  conversations: { icon: 'message-circle', tint: colors.accent, href: '/(tabs)/people' },
  fil: { icon: 'zap', tint: colors.primary, href: '/(tabs)/fil' },
  memories: { icon: 'bookmark', tint: colors.secondary, href: '/(tabs)/people' },
  date: { icon: 'calendar', tint: colors.gold, href: '/date/plan' },
};

export const DAILY_META: Record<DailyGoalId, { icon: IconName; tint: string; href: Href }> = {
  message: { icon: 'send', tint: colors.accent, href: '/(tabs)/people' },
  askFil: { icon: 'zap', tint: colors.primary, href: '/(tabs)/fil' },
  memory: { icon: 'bookmark', tint: colors.secondary, href: '/(tabs)/people' },
};

export { AnimatedBar } from '@/ui/Meter';
