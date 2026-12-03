/**
 * Subscription plans. The server enforces the daily AI quota from here, and
 * the app shows the same numbers, so they can never disagree.
 */
export const PLANS = ['free', 'plus', 'gold', 'vip'] as const;
export type Plan = (typeof PLANS)[number];

/** The offers shown for sale: the free plan is what you have until you pay, never pitched. */
export const PAID_PLANS = ['plus', 'gold', 'vip'] as const satisfies readonly Plan[];

export interface PlanInfo {
  /** AI requests per day (UTC). */
  dailyAI: number;
  /** Monthly price shown in the app, in euros; null for the free plan. */
  monthlyEUR: number | null;
}

export const PLAN_INFO: Record<Plan, PlanInfo> = {
  free: { dailyAI: 20, monthlyEUR: null },
  plus: { dailyAI: 50, monthlyEUR: 9.99 },
  gold: { dailyAI: 100, monthlyEUR: 19.99 },
  vip: { dailyAI: 400, monthlyEUR: 29.99 },
};

export function isPlan(v: unknown): v is Plan {
  return typeof v === 'string' && (PLANS as readonly string[]).includes(v);
}

/** Plans from lowest to highest. */
const RANK: Record<Plan, number> = { free: 0, plus: 1, gold: 2, vip: 3 };

/**
 * AI features reserved to a plan and up (the rest is open to every plan,
 * within its daily quota). Keys are AI task names.
 */
export const TASK_MIN_PLAN: Readonly<Record<string, Plan>> = {
  transform: 'gold',
  profileReview: 'gold',
  debrief: 'gold',
  ask: 'gold',
  practice: 'gold',
};

/** The plan a task needs, or null when every plan can use it. */
export function requiredPlan(task: string): Plan | null {
  return TASK_MIN_PLAN[task] ?? null;
}

export function planAllows(plan: Plan, task: string): boolean {
  const needed = requiredPlan(task);
  return !needed || RANK[plan] >= RANK[needed];
}

/** The admin account has no daily AI limit. */
export const ADMIN_DAILY_AI = 1_000_000;

/**
 * The plan that counts right now, as the server computes it (effective_plan in
 * supabase/migrations/0005_admin.sql): a plan given until a date ends then, and
 * the admin account has everything.
 */
export function effectivePlan(plan: unknown, until: string | null | undefined, isAdmin: boolean, now = Date.now()): Plan {
  if (isAdmin) return 'vip';
  const base = isPlan(plan) ? plan : 'free';
  if (until) {
    const end = Date.parse(until);
    if (Number.isFinite(end) && end <= now) return 'free';
  }
  return base;
}

/** Today's AI quota: the plan's, plus any bonus; null means no limit (admin). */
export function dailyQuota(plan: Plan, bonus = 0, isAdmin = false): number | null {
  if (isAdmin) return null;
  return PLAN_INFO[plan].dailyAI + Math.max(0, Math.floor(bonus) || 0);
}
