/**
 * Goals: three mini-goals a day and four goals a week, all derived from the
 * user's own data. Each daily goal met earns 10 XP, each weekly goal 30;
 * the week's experience climbs tiers (bronze → diamond) and resets every Monday.
 * Everyone starts the week at bronze. Tier thresholds stay inside the app:
 * the UI only ever shows the tier reached.
 * A week counts as won with three of the four weekly goals, and won weeks
 * in a row make a streak.
 */
import type { DatePlan, Message, Person } from './types';
import { DAY } from '@/utils/time';

export type GoalId = 'conversations' | 'fil' | 'memories' | 'date';
export type DailyGoalId = 'message' | 'askFil' | 'memory';
export type TierId = 'bronze' | 'silver' | 'gold' | 'diamond';

export interface DailyGoal {
  id: DailyGoalId;
  done: number;
  target: number;
  complete: boolean;
}

export interface Tier {
  id: TierId;
  /** Experience needed this week. */
  min: number;
}

export const TIERS: readonly Tier[] = [
  { id: 'bronze', min: 0 },
  { id: 'silver', min: 100 },
  { id: 'gold', min: 180 },
  { id: 'diamond', min: 260 },
];

export const DAILY_XP = 10;
export const WEEKLY_XP = 30;

export interface Goal {
  id: GoalId;
  done: number;
  target: number;
  complete: boolean;
}

export interface WeekGoals {
  start: Date;
  end: Date;
  goals: Goal[];
  completed: number;
  /** 0..1 across all goals, partial progress included. */
  progress: number;
  won: boolean;
  /** Won weeks in a row, this one included once it is won. */
  streak: number;
  daysLeft: number;
  /** Today's mini-goals. */
  today: DailyGoal[];
  /** Experience earned this week: daily goals met on each day so far, plus weekly goals. */
  xp: number;
  /** Never empty: the week starts at bronze. */
  tier: Tier;
  nextTier: Tier | null;
}

/** Activity the goals look at; history entries are Fil's AI work. */
export interface GoalInput {
  people: readonly Person[];
  dates: readonly DatePlan[];
  aiEntries: readonly { createdAt: string }[];
}

const TARGETS: Record<GoalId, number> = { conversations: 2, fil: 3, memories: 3, date: 1 };
const ORDER: GoalId[] = ['conversations', 'fil', 'memories', 'date'];
const TO_WIN = 3;
const MAX_STREAK_WEEKS = 52;

/** Monday 00:00 of the week containing `d`, local time. */
export function weekStart(d: Date): Date {
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  out.setDate(out.getDate() - ((out.getDay() + 6) % 7));
  return out;
}

function addWeeks(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n * 7);
  return out;
}

/**
 * A message of mine that moved a conversation forward in the period: written
 * then (known time), or added to Fil then (screenshots have no time of their own).
 */
function sentWithin(m: Message, within: (iso: string | undefined) => boolean): boolean {
  return m.from === 'me' && ((m.timeKnown && within(m.at)) || within(m.addedAt));
}

function counts(input: GoalInput, start: Date, end: Date): Record<GoalId, number> {
  const inWeek = (iso: string | undefined) => {
    if (!iso) return false;
    const t = new Date(iso).getTime();
    return t >= start.getTime() && t < end.getTime();
  };
  const people = input.people.filter((p) => !p.isSample);
  return {
    conversations: people.filter((p) => p.messages.some((m) => sentWithin(m, inWeek))).length,
    fil: input.aiEntries.filter((e) => inWeek(e.createdAt)).length,
    memories: people.reduce((n, p) => n + p.memories.filter((m) => inWeek(m.createdAt)).length, 0),
    date: input.dates.filter((d) => inWeek(d.createdAt)).length,
  };
}

function goalsFor(input: GoalInput, start: Date): Goal[] {
  const c = counts(input, start, addWeeks(start, 1));
  return ORDER.map((id) => ({ id, done: Math.min(c[id], TARGETS[id]), target: TARGETS[id], complete: c[id] >= TARGETS[id] }));
}

const DAILY_ORDER: DailyGoalId[] = ['message', 'askFil', 'memory'];

function startOfLocalDay(d: Date): Date {
  const out = new Date(d);
  out.setHours(0, 0, 0, 0);
  return out;
}

function dailyFor(input: GoalInput, day: Date): DailyGoal[] {
  const start = day.getTime();
  // Next midnight, not +24h, so days with a clock change still line up.
  const next = new Date(day);
  next.setDate(next.getDate() + 1);
  const end = next.getTime();
  const within = (iso: string | undefined) => {
    if (!iso) return false;
    const t = new Date(iso).getTime();
    return t >= start && t < end;
  };
  const people = input.people.filter((p) => !p.isSample);
  const c: Record<DailyGoalId, number> = {
    message: people.reduce((n, p) => n + p.messages.filter((m) => sentWithin(m, within)).length, 0),
    askFil: input.aiEntries.filter((e) => within(e.createdAt)).length,
    memory: people.reduce((n, p) => n + p.memories.filter((m) => within(m.createdAt)).length, 0),
  };
  return DAILY_ORDER.map((id) => ({ id, done: Math.min(c[id], 1), target: 1, complete: c[id] >= 1 }));
}

/** The highest tier reached with `xp`, and the one after it. */
export function tierFor(xp: number): { tier: Tier; nextTier: Tier | null } {
  let tier = TIERS[0] as Tier;
  for (const t of TIERS) if (xp >= t.min) tier = t;
  return { tier, nextTier: TIERS.find((t) => xp < t.min) ?? null };
}

const isWon = (goals: Goal[]) => goals.filter((g) => g.complete).length >= TO_WIN;

export function buildWeekGoals(input: GoalInput, now: Date): WeekGoals {
  const start = weekStart(now);
  const end = addWeeks(start, 1);
  const goals = goalsFor(input, start);
  const won = isWon(goals);

  let streak = 0;
  for (let w = 1; w <= MAX_STREAK_WEEKS && isWon(goalsFor(input, addWeeks(start, -w))); w++) streak++;
  if (won) streak++;

  const total = goals.reduce((n, g) => n + g.target, 0);
  const todayStart = startOfLocalDay(now);
  let dailyXp = 0;
  for (let d = new Date(start); d.getTime() <= todayStart.getTime(); d.setDate(d.getDate() + 1)) {
    dailyXp += dailyFor(input, new Date(d)).filter((g) => g.complete).length * DAILY_XP;
  }
  const xp = dailyXp + goals.filter((g) => g.complete).length * WEEKLY_XP;
  return {
    start,
    end,
    goals,
    completed: goals.filter((g) => g.complete).length,
    progress: goals.reduce((n, g) => n + g.done, 0) / total,
    won,
    streak,
    daysLeft: Math.max(1, Math.ceil((end.getTime() - now.getTime()) / DAY)),
    today: dailyFor(input, todayStart),
    xp,
    ...tierFor(xp),
  };
}
