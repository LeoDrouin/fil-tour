import { PLAN_INFO, type Plan } from '@/domain/plans';
import type { IconName } from '@/ui/Icon';
import { getLanguage, t, type Key } from '@/i18n';

export interface PlanBenefit {
  icon: IconName;
  key: Key;
  params?: Record<string, string>;
}

/**
 * What each paid plan includes, line by line. Every line is something the app
 * does today; plans differ by how much AI they allow each day, and by badge.
 */
export function planBenefits(plan: Plan): PlanBenefit[] {
  const name = t(`plan.${plan}` as Key);
  const badge: PlanBenefit = { icon: 'award', key: 'plans.b.badge', params: { plan: name } };
  const cancel: PlanBenefit = { icon: 'unlock', key: 'plans.b.cancel' };
  switch (plan) {
    case 'plus':
      return [
        { icon: 'image', key: 'plans.b.screens' },
        { icon: 'message-circle', key: 'plans.b.replies' },
        { icon: 'send', key: 'plans.b.openers' },
        { icon: 'calendar', key: 'plans.b.dateIdeas' },
        { icon: 'clipboard', key: 'plans.b.brief' },
        { icon: 'search', key: 'plans.b.decode' },
        { icon: 'heart', key: 'plans.b.friendzone' },
        { icon: 'lock', key: 'plans.b.private' },
        badge,
        cancel,
      ];
    case 'gold':
      return [
        { icon: 'layers', key: 'plans.b.everything', params: { plan: t('plan.plus') } },
        { icon: 'edit-3', key: 'plans.b.rewrite' },
        { icon: 'user-check', key: 'plans.b.profile' },
        { icon: 'feather', key: 'plans.b.bio' },
        { icon: 'heart', key: 'plans.b.followUp' },
        { icon: 'help-circle', key: 'plans.b.ask' },
        { icon: 'play-circle', key: 'plans.b.practice' },
        { icon: 'users', key: 'plans.b.compat' },
        badge,
        cancel,
      ];
    case 'vip':
      return [
        { icon: 'layers', key: 'plans.b.everything', params: { plan: t('plan.gold') } },
        { icon: 'camera', key: 'plans.b.photoRank' },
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
 * AI use as the plan counts it, "12 / 50" (today's on a paid plan, the trial's in
 * all on the free plan). After a move to a smaller plan the count can exceed the
 * new quota (60 used on Gold, then Plus at 50): that reads "50 / 50", the limit
 * reached, never "60 / 50".
 */
export function usageText(used: number | null, plan: Plan, separator = ' / ', quota: number | null = PLAN_INFO[plan].ai): string {
  // No limit (the admin account): the count alone, over infinity.
  if (quota === null) return `${used === null ? '—' : used}${separator}∞`;
  return `${used === null ? '—' : Math.min(used, quota)}${separator}${quota}`;
}

/** "19,99 € / semaine", "€19.99 / week", or the free price. */
export function planPrice(plan: Plan): string {
  const eur = PLAN_INFO[plan].weeklyEUR;
  if (eur === null) return t('plans.freePrice');
  return t('plans.price', { price: amountText(eur) });
}

function amountText(eur: number): string {
  return getLanguage() === 'fr' ? eur.toFixed(2).replace('.', ',') : eur.toFixed(2);
}

/** A one-time price: "2,99 €", "€2.99". */
export function euros(eur: number): string {
  return getLanguage() === 'fr' ? `${amountText(eur)} €` : `€${amountText(eur)}`;
}
