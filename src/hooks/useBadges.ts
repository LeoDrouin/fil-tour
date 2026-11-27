import { useMemo } from 'react';
import { buildBadges, buildChallenges, type Badge, type BadgeId, type Challenge } from '@/domain/badges';
import { TIERS, type TierId } from '@/domain/goals';
import { useDatesStore } from '@/state/datesStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useRewardsStore } from '@/state/rewardsStore';
import { useNow } from './useNow';
import { useAIActivity, useWeekGoals } from './useReadings';

const TIER_IDS = new Set<string>(TIERS.map((t) => t.id));

/** Badges and this month's challenges; earned badges and past tiers come from what was already celebrated. */
export function useBadges(): { badges: Badge[]; challenges: Challenge[]; now: Date } {
  const people = usePeopleStore((s) => s.people);
  const dates = useDatesStore((s) => s.dates);
  const aiEntries = useAIActivity();
  const seen = useRewardsStore((s) => s.seen);
  const week = useWeekGoals();
  const now = useNow();
  return useMemo(() => {
    const tiersReached = new Set<TierId>([week.tier.id]);
    const earned = new Set<BadgeId>();
    for (const key of seen) {
      const [kind, , last] = key.split(':');
      if (kind === 't' && last && TIER_IDS.has(last)) tiersReached.add(last as TierId);
      if (kind === 'b') earned.add(key.slice(2) as BadgeId);
    }
    return {
      badges: buildBadges({ people, dates, aiEntries, streak: week.streak, tiersReached, earned }),
      challenges: buildChallenges({ people, dates }, now),
      now,
    };
  }, [people, dates, aiEntries, seen, week, now]);
}
