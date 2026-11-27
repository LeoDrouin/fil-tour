/**
 * Badges (earned once, kept for good) and monthly challenges (reset on the
 * 1st), all derived from the user's own data like the weekly goals. Badges
 * tied to tiers stay secret until earned, so they never give the tiers away.
 */
import type { DatePlan, Person } from './types';
import type { TierId } from './goals';

export type BadgeId = 'first_chat' | 'first_date' | 'five_dates' | 'memory_keeper' | 'chatty' | 'streak_2' | 'streak_4' | 'gold' | 'diamond' | 'fil_fan';
export type ChallengeId = 'month_dates' | 'month_people' | 'month_memories';

export interface Badge {
  id: BadgeId;
  earned: boolean;
  current: number;
  target: number;
  /** Shown as "???" until earned. */
  secret: boolean;
}

export interface Challenge {
  id: ChallengeId;
  done: number;
  target: number;
  complete: boolean;
}

export interface BadgeInput {
  people: readonly Person[];
  dates: readonly DatePlan[];
  aiEntries: readonly { createdAt: string }[];
  /** Won weeks in a row right now. */
  streak: number;
  /** Tiers reached in any week so far. */
  tiersReached: ReadonlySet<TierId>;
  /** Badges already earned before: a broken streak doesn't take one back. */
  earned: ReadonlySet<BadgeId>;
}

export const BADGE_ORDER: BadgeId[] = ['first_chat', 'first_date', 'chatty', 'memory_keeper', 'fil_fan', 'streak_2', 'five_dates', 'streak_4', 'gold', 'diamond'];
const SECRET: ReadonlySet<BadgeId> = new Set(['gold', 'diamond']);

export function buildBadges(input: BadgeInput): Badge[] {
  const people = input.people.filter((p) => !p.isSample);
  const doneDates = input.dates.filter((d) => d.status === 'done').length;
  const progress: Record<BadgeId, [number, number]> = {
    first_chat: [people.filter((p) => p.messages.length > 0).length, 1],
    first_date: [doneDates, 1],
    five_dates: [doneDates, 5],
    memory_keeper: [people.reduce((n, p) => n + p.memories.length, 0), 10],
    chatty: [people.reduce((n, p) => n + p.messages.filter((m) => m.from === 'me').length, 0), 100],
    streak_2: [input.streak, 2],
    streak_4: [input.streak, 4],
    gold: [input.tiersReached.has('gold') || input.tiersReached.has('diamond') ? 1 : 0, 1],
    diamond: [input.tiersReached.has('diamond') ? 1 : 0, 1],
    fil_fan: [input.aiEntries.length, 25],
  };
  return BADGE_ORDER.map((id) => {
    const [current, target] = progress[id];
    const earned = input.earned.has(id) || current >= target;
    return { id, earned, current: Math.min(current, target), target, secret: SECRET.has(id) && !earned };
  });
}

const CHALLENGE_TARGETS: Record<ChallengeId, number> = { month_dates: 3, month_people: 3, month_memories: 10 };

/** This month's challenges, from the 1st at midnight. */
export function buildChallenges(input: Pick<BadgeInput, 'people' | 'dates'>, now: Date): Challenge[] {
  const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  const inMonth = (iso: string | undefined) => {
    if (!iso) return false;
    const t = new Date(iso).getTime();
    return t >= start && t < end;
  };
  const people = input.people.filter((p) => !p.isSample);
  const counts: Record<ChallengeId, number> = {
    month_dates: input.dates.filter((d) => d.status !== 'cancelled' && inMonth(d.createdAt)).length,
    month_people: people.filter((p) => inMonth(p.createdAt)).length,
    month_memories: people.reduce((n, p) => n + p.memories.filter((m) => inMonth(m.createdAt)).length, 0),
  };
  return (Object.keys(CHALLENGE_TARGETS) as ChallengeId[]).map((id) => {
    const target = CHALLENGE_TARGETS[id];
    return { id, done: Math.min(counts[id], target), target, complete: counts[id] >= target };
  });
}

/** Days left in the month, today included. */
export function daysLeftInMonth(now: Date): number {
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return last - now.getDate() + 1;
}
