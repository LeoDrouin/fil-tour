/**
 * The admin space's figures: what the admin_* database functions return
 * (supabase/migrations/0005_admin.sql), checked on arrival, and the sums the
 * dashboard shows (revenue, AI cost, change against the period before).
 *
 * Figures only: the server never holds a user's conversations, people or notes.
 */
import { z } from 'zod';
import { isPlan, PAID_PLANS, PLAN_INFO, PLANS, WEEKS_PER_MONTH, type Plan } from './plans';

/** "Online" = the app sent its once-a-minute signal in the last 3 minutes. */
export const ONLINE_MS = 3 * 60_000;

export const ADMIN_PERIODS = [7, 30, 90] as const;
export type AdminPeriod = (typeof ADMIN_PERIODS)[number];

/**
 * Claude Haiku 5.5 list prices, US dollars per million tokens (prompts under
 * 100K tokens, which is every Fil request). Cache reads are a tenth of input,
 * cache writes a quarter more.
 */
export const AI_PRICE_PER_MTOK = { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 } as const;

const num = z.coerce.number().catch(0);
const optNum = z.coerce.number().nullable().catch(null);
const str = z.string().nullable().catch(null);
const bool = z.boolean().catch(false);
const plan = z.string().transform((v): Plan => (isPlan(v) ? v : 'free')).catch('free' as Plan);
const counts = z.record(z.string(), num).catch({});

export const TokensSchema = z.object({ input: num, output: num, cacheRead: num, cacheWrite: num });
export type Tokens = z.infer<typeof TokensSchema>;

const TaskSchema = TokensSchema.extend({ task: z.string(), calls: num, failures: num, users: num });
export type TaskFigures = z.infer<typeof TaskSchema>;

const DaySchema = z.object({ day: z.string(), signups: num, active: num, minutes: num, ai: num });
export type DayFigures = z.infer<typeof DaySchema>;

const TopSchema = z.object({ id: z.string(), email: str, username: str, plan, lastSeenAt: str, calls: num, minutes: num });
export type TopUser = z.infer<typeof TopSchema>;

export const OverviewSchema = z.object({
  generatedAt: z.string(),
  days: num,
  totals: z.object({
    users: num,
    banned: num,
    online: num,
    newToday: num,
    newPeriod: num,
    newPrev: num,
    activeToday: num,
    activePeriod: num,
    activePrev: num,
    minutesPeriod: num,
    minutesPrev: num,
    aiPeriod: num,
    aiPrev: num,
    aiUsersPeriod: num,
  }),
  plans: counts,
  platforms: counts,
  languages: counts,
  series: z.array(DaySchema).catch([]),
  tasks: z.array(TaskSchema).catch([]),
  tokensPrev: TokensSchema.catch({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }),
  usage: z
    .object({ reporting: num, people: num, messages: num, memories: num, dates: num, debriefs: num, badges: num, notifications: num, backup: num })
    .catch({ reporting: 0, people: 0, messages: 0, memories: 0, dates: 0, debriefs: 0, badges: 0, notifications: 0, backup: 0 }),
  objectives: counts,
  apps: counts,
  top: z.array(TopSchema).catch([]),
});
export type AdminOverview = z.infer<typeof OverviewSchema>;

export const UserRowSchema = z.object({
  id: z.string(),
  email: str,
  username: str,
  isAdmin: bool,
  plan,
  basePlan: plan,
  planUntil: str,
  aiBonus: num,
  createdAt: z.string(),
  lastSeenAt: str,
  lastSignInAt: str,
  banned: bool,
  platform: str,
  aiToday: num,
  ai30: num,
  minutes30: num,
  people: optNum,
});
export type AdminUserRow = z.infer<typeof UserRowSchema>;

export const UserListSchema = z.object({ total: num, users: z.array(UserRowSchema).catch([]) });
export type AdminUserList = z.infer<typeof UserListSchema>;

const UserDaySchema = z.object({ day: z.string(), opens: num, minutes: num, ai: num });
export type UserDay = z.infer<typeof UserDaySchema>;

const LogSchema = z.object({ at: z.string(), action: z.string(), detail: z.record(z.string(), z.unknown()).nullable().catch(null) });
export type AdminLogEntry = z.infer<typeof LogSchema>;

/** The counts the app sends about itself (see src/services/activity.ts). */
export const UserStatsSchema = z
  .object({
    people: optNum,
    archived: optNum,
    messages: optNum,
    memories: optNum,
    dates: optNum,
    upcoming: optNum,
    debriefs: optNum,
    badges: optNum,
    saved: optNum,
    askTurns: optNum,
    objective: str,
    apps: z.array(z.string()).catch([]),
    notifications: z.boolean().nullable().catch(null),
  })
  .partial()
  .catch({});
export type UserStats = z.infer<typeof UserStatsSchema>;

export const UserDetailSchema = UserRowSchema.omit({ ai30: true, minutes30: true, people: true }).extend({
  appVersion: str,
  language: str,
  stats: UserStatsSchema,
  statsAt: str,
  aiTotal: num,
  activeDays: num,
  opensTotal: num,
  minutesTotal: num,
  backup: z.object({ size: num, updatedAt: z.string() }).nullable().catch(null),
  note: str,
  series: z.array(UserDaySchema).catch([]),
  tasks: z.array(TaskSchema).catch([]),
  log: z.array(LogSchema).catch([]),
});
export type AdminUserDetail = z.infer<typeof UserDetailSchema>;

/** What the admin may change on an account (admin_update_user). */
export interface AdminChanges {
  plan?: Plan;
  /** ISO date the given plan ends; null = no end. */
  planUntil?: string | null;
  aiBonus?: number;
  username?: string | null;
  note?: string;
  banned?: boolean;
  resetToday?: boolean;
}

export const USER_FILTERS = ['all', 'online', 'active7', 'free', 'plus', 'gold', 'vip', 'granted', 'banned'] as const;
export type UserFilter = (typeof USER_FILTERS)[number];

export const USER_SORTS = ['recent', 'seen', 'ai', 'name'] as const;
export type UserSort = (typeof USER_SORTS)[number];

/** Durations offered when giving a plan. null = no end. */
export const GRANT_DURATIONS = [null, 7, 30, 90, 365] as const;
export type GrantDays = (typeof GRANT_DURATIONS)[number];

export function grantUntil(days: GrantDays, now = Date.now()): string | null {
  return days === null ? null : new Date(now + days * 86_400_000).toISOString();
}

/* -------------------------------- Sums --------------------------------- */

export function tokenCostUSD(t: Tokens): number {
  const p = AI_PRICE_PER_MTOK;
  return (t.input * p.input + t.output * p.output + t.cacheRead * p.cacheRead + t.cacheWrite * p.cacheWrite) / 1_000_000;
}

export function sumTokens(list: readonly Tokens[]): Tokens {
  return list.reduce((a, t) => ({ input: a.input + t.input, output: a.output + t.output, cacheRead: a.cacheRead + t.cacheRead, cacheWrite: a.cacheWrite + t.cacheWrite }), {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
  });
}

/** Paying accounts per plan, in plan order (free first). */
export function planCounts(plans: Record<string, number>): { plan: Plan; count: number }[] {
  return PLANS.map((p) => ({ plan: p, count: Math.max(0, Math.round(plans[p] ?? 0)) }));
}

/** What one account on a plan pays in a month: its weekly price over an average month's weeks. */
export function planMonthlyEUR(plan: Plan): number {
  return (PLAN_INFO[plan].weeklyEUR ?? 0) * WEEKS_PER_MONTH;
}

/**
 * Monthly revenue if every paid account paid the listed price. An estimate:
 * payments aren't wired yet, and plans given by the admin count as paid.
 */
export function monthlyRevenueEUR(plans: Record<string, number>): number {
  return PAID_PLANS.reduce((sum, p) => sum + (plans[p] ?? 0) * planMonthlyEUR(p), 0);
}

export function paidCount(plans: Record<string, number>): number {
  return PAID_PLANS.reduce((sum, p) => sum + (plans[p] ?? 0), 0);
}

export type Trend = 'up' | 'down' | 'flat';

/** Change against the period before: +25 %, or null when there is nothing to compare to. */
export function change(current: number, previous: number): { pct: number | null; trend: Trend } {
  const trend: Trend = current > previous ? 'up' : current < previous ? 'down' : 'flat';
  if (previous <= 0) return { pct: null, trend };
  return { pct: Math.round(((current - previous) / previous) * 100), trend };
}

export function isOnline(lastSeenAt: string | null | undefined, now = Date.now()): boolean {
  if (!lastSeenAt) return false;
  const at = Date.parse(lastSeenAt);
  return Number.isFinite(at) && now - at < ONLINE_MS;
}

/** Share of a total, rounded, 0 when the total is 0. */
export function share(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}
