import {
  change,
  grantUntil,
  isOnline,
  monthlyRevenueEUR,
  OverviewSchema,
  paidCount,
  planCounts,
  share,
  sumTokens,
  tokenCostUSD,
  UserDetailSchema,
  UserListSchema,
} from '@/domain/admin';
import { ADMIN_DAILY_AI, aiQuota, effectivePlan, PLAN_INFO } from '@/domain/plans';
import { dayLabel, fmtBytes, fmtCompact, fmtEUR, fmtMinutes, fmtNum, fmtPct, fmtUSD, logLine, taskName } from '@/features/admin/format';
import { usageText } from '@/features/plans/planInfo';
import { setLanguage } from '@/i18n';

afterEach(() => setLanguage('en'));

describe('the plan that counts', () => {
  const now = Date.parse('2026-11-30T12:00:00Z');
  it('is the plan given, until its end date, then free', () => {
    expect(effectivePlan('gold', null, false, now)).toBe('gold');
    expect(effectivePlan('gold', '2026-12-30T00:00:00Z', false, now)).toBe('gold');
    expect(effectivePlan('gold', '2026-11-30T11:59:59Z', false, now)).toBe('free');
  });
  it('is VIP for the admin, whatever is stored', () => {
    expect(effectivePlan('free', '2020-01-01T00:00:00Z', true, now)).toBe('vip');
  });
  it('treats junk as free and ignores an unreadable date', () => {
    expect(effectivePlan('platinum', null, false, now)).toBe('free');
    expect(effectivePlan(undefined, undefined, false, now)).toBe('free');
    expect(effectivePlan('plus', 'not a date', false, now)).toBe('plus');
  });
});

describe('the daily quota', () => {
  it('adds the bonus to the plan, never below the plan', () => {
    expect(aiQuota('plus', 25)).toBe(PLAN_INFO.plus.ai + 25);
    expect(aiQuota('free', -5)).toBe(PLAN_INFO.free.ai);
    expect(aiQuota('gold', Number.NaN)).toBe(PLAN_INFO.gold.ai);
  });
  it('has no limit for the admin, shown as infinity', () => {
    expect(aiQuota('vip', 0, true)).toBeNull();
    expect(usageText(42, 'vip', '/', null)).toBe('42/∞');
    expect(usageText(null, 'vip', ' / ', null)).toBe('— / ∞');
    expect(ADMIN_DAILY_AI).toBeGreaterThan(PLAN_INFO.vip.ai);
  });
  it('shows the bonus in the count', () => {
    expect(usageText(60, 'plus', ' / ', aiQuota('plus', 20))).toBe('60 / 70');
    expect(usageText(90, 'plus', ' / ', aiQuota('plus', 20))).toBe('70 / 70');
  });
});

describe('money and change', () => {
  it('estimates monthly revenue from paid plans only', () => {
    const plans = { free: 10, plus: 2, gold: 1, vip: 1 };
    // Weekly prices, over an average month's 52/12 weeks.
    expect(monthlyRevenueEUR(plans)).toBeCloseTo((2 * 8.99 + 19.99 + 29.99) * (52 / 12), 5);
    expect(paidCount(plans)).toBe(4);
    expect(monthlyRevenueEUR({})).toBe(0);
  });
  it('lists every plan in order, missing ones at 0', () => {
    expect(planCounts({ gold: 3 })).toEqual([
      { plan: 'free', count: 0 },
      { plan: 'plus', count: 0 },
      { plan: 'gold', count: 3 },
      { plan: 'vip', count: 0 },
    ]);
  });
  it('prices tokens at Haiku 5.5 rates', () => {
    expect(tokenCostUSD({ input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0 })).toBeCloseTo(0.1);
    expect(tokenCostUSD({ input: 0, output: 1_000_000, cacheRead: 0, cacheWrite: 0 })).toBeCloseTo(0.5);
    expect(tokenCostUSD({ input: 0, output: 0, cacheRead: 1_000_000, cacheWrite: 1_000_000 })).toBeCloseTo(0.135);
    expect(sumTokens([{ input: 1, output: 2, cacheRead: 3, cacheWrite: 4 }, { input: 1, output: 1, cacheRead: 1, cacheWrite: 1 }])).toEqual({ input: 2, output: 3, cacheRead: 4, cacheWrite: 5 });
  });
  it('compares with the period before, with nothing to compare when it was empty', () => {
    expect(change(15, 10)).toEqual({ pct: 50, trend: 'up' });
    expect(change(5, 10)).toEqual({ pct: -50, trend: 'down' });
    expect(change(3, 0)).toEqual({ pct: null, trend: 'up' });
    expect(change(0, 0)).toEqual({ pct: null, trend: 'flat' });
    expect(share(1, 3)).toBe(33);
    expect(share(1, 0)).toBe(0);
  });
});

describe('presence and dates', () => {
  it('is online for 3 minutes after the last signal', () => {
    const now = Date.parse('2026-11-30T12:00:00Z');
    expect(isOnline('2026-11-30T11:58:00Z', now)).toBe(true);
    expect(isOnline('2026-11-30T11:56:59Z', now)).toBe(false);
    expect(isOnline(null, now)).toBe(false);
    expect(isOnline('garbage', now)).toBe(false);
  });
  it('gives a plan for a number of days, or with no end', () => {
    const now = Date.parse('2026-11-30T12:00:00Z');
    expect(grantUntil(30, now)).toBe('2026-12-30T12:00:00.000Z');
    expect(grantUntil(null, now)).toBeNull();
  });
});

describe('what the database sends, checked on arrival', () => {
  it('reads numbers sent as strings, and survives missing parts', () => {
    const o = OverviewSchema.parse({
      generatedAt: '2026-11-30T12:00:00Z',
      days: 30,
      totals: { users: '12', online: 1 },
      plans: { free: '8', gold: 4 },
      series: [{ day: '2026-11-30', signups: 1, active: '3', minutes: null, ai: 2 }],
      tasks: 'oops',
      usage: null,
    });
    expect(o.totals.users).toBe(12);
    expect(o.totals.banned).toBe(0);
    expect(o.plans).toEqual({ free: 8, gold: 4 });
    expect(o.series[0]).toEqual({ day: '2026-11-30', signups: 1, active: 3, minutes: 0, ai: 2 });
    expect(o.tasks).toEqual([]);
    expect(o.usage.reporting).toBe(0);
    expect(o.top).toEqual([]);
  });
  it('reads an unknown plan as free', () => {
    const list = UserListSchema.parse({ total: 1, users: [{ id: 'a', email: 'a@x.fr', plan: 'platinum', basePlan: 'gold', createdAt: '2026-11-01T00:00:00Z' }] });
    expect(list.users[0]!.plan).toBe('free');
    expect(list.users[0]!.basePlan).toBe('gold');
    expect(list.users[0]!.banned).toBe(false);
  });
  it('keeps an account’s counts and drops junk ones', () => {
    const u = UserDetailSchema.parse({ id: 'a', createdAt: '2026-11-01T00:00:00Z', stats: { people: 3, messages: 'lots', apps: 'tinder', objective: 'casual' }, backup: { size: 2048, updatedAt: '2026-11-29T10:00:00Z' } });
    expect(u.stats.people).toBe(3);
    expect(u.stats.messages).toBeNull();
    expect(u.stats.apps).toEqual([]);
    expect(u.stats.objective).toBe('casual');
    expect(u.backup?.size).toBe(2048);
    expect(u.log).toEqual([]);
  });
});

describe('formats', () => {
  it('writes numbers and money the French way in French', () => {
    setLanguage('fr');
    expect(fmtNum(1234567)).toBe('1 234 567');
    expect(fmtNum(2.5, 1)).toBe('2,5');
    expect(fmtEUR(39.97)).toBe('39,97 €');
    expect(fmtEUR(20)).toBe('20 €');
    expect(fmtUSD(0.0042)).toBe('0,0042 $');
    expect(fmtPct(-10)).toBe('−10 %');
    expect(fmtCompact(12900)).toBe('12,9 k');
    expect(fmtBytes(2_400_000)).toBe('2,3 Mo');
  });
  it('and the English way in English', () => {
    expect(fmtNum(1234567)).toBe('1,234,567');
    expect(fmtEUR(39.97)).toBe('€39.97');
    expect(fmtUSD(12.4)).toBe('$12.40');
    expect(fmtUSD(0)).toBe('$0.00');
    expect(fmtPct(25)).toBe('+25%');
    expect(fmtCompact(999)).toBe('999');
    expect(fmtCompact(2_500_000)).toBe('2.5M');
  });
  it('turns minutes into hours', () => {
    expect(fmtMinutes(42)).toBe('42 min');
    expect(fmtMinutes(120)).toBe('2 h');
    expect(fmtMinutes(135)).toBe('2 h 15');
  });
  it('labels a UTC day the same everywhere', () => {
    expect(dayLabel('2026-11-30')).toBe('30 Nov');
  });
  it('names AI features, and keeps an unknown one as is', () => {
    expect(taskName('ask')).toBe('Ask Fil');
    expect(taskName('somethingNew')).toBe('somethingNew');
  });
  it('words the change history', () => {
    expect(logLine({ at: 'x', action: 'plan', detail: { plan: 'gold', until: '2026-12-30T12:00:00Z' } })).toBe('Plan: Gold until 30 Dec');
    expect(logLine({ at: 'x', action: 'plan', detail: { plan: 'free', until: null } })).toBe('Plan: Free');
    expect(logLine({ at: 'x', action: 'aiBonus', detail: { bonus: 25 } })).toBe('AI bonus: +25/day');
    expect(logLine({ at: 'x', action: 'username', detail: { username: null } })).toBe('Username removed');
    expect(logLine({ at: 'x', action: 'ban', detail: null })).toBe('Suspended');
    expect(logLine({ at: 'x', action: 'mystery', detail: null })).toBe('mystery');
  });
});
