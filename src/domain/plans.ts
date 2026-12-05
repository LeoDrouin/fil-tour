/**
 * Subscription plans. The server enforces the AI quota from here, and the app
 * shows the same numbers, so they can never disagree. The free plan is a trial
 * (a few AI requests in all); paid plans have a daily quota and a weekly price.
 */
export const PLANS = ['free', 'plus', 'gold', 'vip'] as const;
export type Plan = (typeof PLANS)[number];

/** The offers shown for sale: the free plan is what you have until you pay, never pitched. */
export const PAID_PLANS = ['plus', 'gold', 'vip'] as const satisfies readonly Plan[];

export interface PlanInfo {
  /** AI requests: per day (UTC) on a paid plan, in all on the free plan (see aiIsTrial). */
  ai: number;
  /** Weekly price shown in the app, in euros; null for the free plan. */
  weeklyEUR: number | null;
}

export const PLAN_INFO: Record<Plan, PlanInfo> = {
  free: { ai: 2, weeklyEUR: null },
  plus: { ai: 50, weeklyEUR: 8.99 },
  gold: { ai: 100, weeklyEUR: 19.99 },
  vip: { ai: 400, weeklyEUR: 29.99 },
};

/** The free plan's AI is a trial: its requests are counted in all, never given back each day. */
export function aiIsTrial(plan: Plan): boolean {
  return plan === 'free';
}

/** Weeks in a month, on average: a weekly price times this is what it makes in a month. */
export const WEEKS_PER_MONTH = 52 / 12;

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
  compatibility: 'gold',
  photoRank: 'vip',
  bio: 'gold',
};

/** The plan a task needs, or null when every plan can use it. */
export function requiredPlan(task: string): Plan | null {
  return TASK_MIN_PLAN[task] ?? null;
}

export function planAllows(plan: Plan, task: string): boolean {
  const needed = requiredPlan(task);
  return !needed || RANK[plan] >= RANK[needed];
}

/**
 * Credits: single AI requests kept until used, on any plan, spent only once the plan's
 * own are used up. A pack is bought once, no subscription (sold once payments are wired).
 */
export interface CreditPack {
  id: string;
  credits: number;
  priceEUR: number;
}
export const CREDIT_PACKS: readonly CreditPack[] = [{ id: 'credits5', credits: 5, priceEUR: 2.99 }];

/** Credits a referral gives each side (the friend who invited, and the newcomer). Same as claim_referral in 0008_growth.sql. */
export const REFERRAL_CREDITS = 3;
/** A new account may enter a friend's code during its first days only. */
export const REFERRAL_DAYS = 7;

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

/**
 * The AI quota: the plan's (per day, or in all for the free trial), plus any
 * bonus from the admin; null means no limit (admin).
 */
export function aiQuota(plan: Plan, bonus = 0, isAdmin = false): number | null {
  if (isAdmin) return null;
  return PLAN_INFO[plan].ai + Math.max(0, Math.floor(bonus) || 0);
}
