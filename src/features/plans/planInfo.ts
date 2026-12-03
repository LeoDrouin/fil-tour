import { PLAN_INFO, type Plan } from '@/domain/plans';
import type { IconName } from '@/ui/Icon';
import { getLanguage, t, type Key } from '@/i18n';

export interface PlanBenefit {
  icon: IconName;
  key: Key;
  params?: Record<string, string>;
}

const fmt = (n: number) => (getLanguage() === 'fr' ? String(n).replace('.', ',') : String(n));

/** How many times the free plan's daily AI a plan gives. */
const times = (plan: Plan) => fmt(PLAN_INFO[plan].dailyAI / PLAN_INFO.free.dailyAI);

/**
 * What each paid plan includes, line by line. Every line is something the app
 * does today; plans differ by how much AI they allow each day, and by badge.
 */
export function planBenefits(plan: Plan): PlanBenefit[] {
  const name = t(`plan.${plan}` as Key);
  const more: PlanBenefit = { icon: 'trending-up', key: 'plans.b.times', params: { times: times(plan) } };
  const badge: PlanBenefit = { icon: 'award', key: 'plans.b.badge', params: { plan: name } };
  const cancel: PlanBenefit = { icon: 'unlock', key: 'plans.b.cancel' };
  switch (plan) {
    case 'plus':
      return [
        more,
        { icon: 'image', key: 'plans.b.screens' },
        { icon: 'message-circle', key: 'plans.b.replies' },
        { icon: 'send', key: 'plans.b.openers' },
        { icon: 'calendar', key: 'plans.b.dateIdeas' },
        { icon: 'clipboard', key: 'plans.b.brief' },
        { icon: 'search', key: 'plans.b.decode' },
        { icon: 'lock', key: 'plans.b.private' },
        badge,
        cancel,
      ];
    case 'gold':
      return [
        more,
        { icon: 'layers', key: 'plans.b.everything', params: { plan: t('plan.plus') } },
        { icon: 'edit-3', key: 'plans.b.rewrite' },
        { icon: 'user-check', key: 'plans.b.profile' },
        { icon: 'heart', key: 'plans.b.followUp' },
        { icon: 'help-circle', key: 'plans.b.ask' },
        { icon: 'play-circle', key: 'plans.b.practice' },
        badge,
        cancel,
      ];
    case 'vip':
      return [
        more,
        { icon: 'layers', key: 'plans.b.everything', params: { plan: t('plan.gold') } },
        { icon: 'users', key: 'plans.b.allChats' },
        { icon: 'refresh-cw', key: 'plans.b.regenerate' },
        { icon: 'star', key: 'plans.b.support' },
        badge,
        cancel,
      ];
    default:
      return [];
  }
}

/**
 * Today's AI use as the plan counts it, "12 / 50". After a move to a smaller plan
 * the day's count can exceed the new quota (60 used on Gold, then Free): that
 * reads "20 / 20", the limit reached, never "60 / 20".
 */
export function usageText(used: number | null, plan: Plan, separator = ' / ', quota: number | null = PLAN_INFO[plan].dailyAI): string {
  // No limit (the admin account): the count alone, over infinity.
  if (quota === null) return `${used === null ? '—' : used}${separator}∞`;
  return `${used === null ? '—' : Math.min(used, quota)}${separator}${quota}`;
}

/** "19,99 € / mois", "€19.99 / month", or the free price. */
export function planPrice(plan: Plan): string {
  const eur = PLAN_INFO[plan].monthlyEUR;
  if (eur === null) return t('plans.freePrice');
  const amount = getLanguage() === 'fr' ? eur.toFixed(2).replace('.', ',') : eur.toFixed(2);
  return t('plans.price', { price: amount });
}
