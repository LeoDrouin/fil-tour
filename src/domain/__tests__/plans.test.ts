/**
 * Every plan against every AI feature, and the numbers each plan shows:
 * a higher plan never loses anything a lower one has.
 */
import { PAID_PLANS, PLAN_INFO, PLANS, planAllows, requiredPlan, type Plan } from '@/domain/plans';
import { SAMPLE_TASKS } from '@/domain/testing/aiRequests';
import { planBenefits, planPrice, usageText } from '@/features/plans/planInfo';
import { setLanguage } from '@/i18n';

const GOLD_ONLY = ['transform', 'profileReview', 'debrief', 'ask', 'practice'];

describe('who can use what', () => {
  const expected: Record<Plan, (task: string) => boolean> = {
    free: (task) => !GOLD_ONLY.includes(task),
    plus: (task) => !GOLD_ONLY.includes(task),
    gold: () => true,
    vip: () => true,
  };

  for (const plan of PLANS) {
    for (const task of SAMPLE_TASKS) {
      const allowed = expected[plan](task);
      it(`${plan} ${allowed ? 'can' : 'cannot'} use ${task}`, () => {
        expect(planAllows(plan, task)).toBe(allowed);
      });
    }
  }

  it('reserves exactly the four Gold features, to Gold', () => {
    expect(SAMPLE_TASKS.filter((task) => requiredPlan(task) !== null).sort()).toEqual([...GOLD_ONLY].sort());
    for (const task of GOLD_ONLY) expect(requiredPlan(task)).toBe('gold');
  });

  it('never takes a feature away when moving up a plan', () => {
    for (let i = 1; i < PLANS.length; i++) {
      for (const task of SAMPLE_TASKS) {
        if (planAllows(PLANS[i - 1]!, task)) expect(planAllows(PLANS[i]!, task)).toBe(true);
      }
    }
  });

  it('leaves unknown tasks open (the server validates them anyway)', () => {
    for (const plan of PLANS) expect(planAllows(plan, 'something-new')).toBe(true);
  });
});

describe('quotas and prices', () => {
  it('sells three paid plans, never the free one', () => {
    expect(PAID_PLANS).toEqual(['plus', 'gold', 'vip']);
  });

  it('gives each plan more AI and costs more than the one below', () => {
    expect(PLANS.map((p) => PLAN_INFO[p].dailyAI)).toEqual([20, 50, 100, 400]);
    expect(PLANS.map((p) => PLAN_INFO[p].monthlyEUR)).toEqual([null, 9.99, 19.99, 29.99]);
  });

  it('writes prices the way each language does', () => {
    setLanguage('fr');
    expect(PLANS.map(planPrice)).toEqual(['0 €', '9,99 € / mois', '19,99 € / mois', '29,99 € / mois']);
    setLanguage('en');
    expect(PLANS.map(planPrice)).toEqual(['€0', '€9.99 / month', '€19.99 / month', '€29.99 / month']);
  });

  it('lists what each paid plan includes, with the right multiple of the free plan', () => {
    setLanguage('en');
    expect(planBenefits('free')).toEqual([]);
    const times = Object.fromEntries(PAID_PLANS.map((p) => [p, planBenefits(p).find((b) => b.key === 'plans.b.times')?.params?.times]));
    expect(times).toEqual({ plus: '2.5', gold: '5', vip: '20' });
    // Gold and VIP build on the plan below, and every paid plan can be cancelled.
    expect(planBenefits('gold').find((b) => b.key === 'plans.b.everything')?.params).toEqual({ plan: 'Plus' });
    expect(planBenefits('vip').find((b) => b.key === 'plans.b.everything')?.params).toEqual({ plan: 'Gold' });
    for (const p of PAID_PLANS) expect(planBenefits(p).some((b) => b.key === 'plans.b.cancel')).toBe(true);
    // The Gold-only features are sold with Gold, not with Plus.
    expect(planBenefits('plus').some((b) => b.key === 'plans.b.ask')).toBe(false);
    expect(planBenefits('gold').some((b) => b.key === 'plans.b.ask')).toBe(true);
  });
});

describe("today's use, as each plan counts it", () => {
  it('shows use against the plan’s quota', () => {
    expect(usageText(0, 'free')).toBe('0 / 20');
    expect(usageText(12, 'plus')).toBe('12 / 50');
    expect(usageText(100, 'gold')).toBe('100 / 100');
    expect(usageText(null, 'vip')).toBe('— / 400');
    expect(usageText(3, 'free', '/')).toBe('3/20');
  });

  it('after moving to a smaller plan the same day, shows the limit reached, never more than the quota', () => {
    expect(usageText(60, 'free')).toBe('20 / 20');
    expect(usageText(60, 'plus')).toBe('50 / 50');
    // And moving back up, the real count shows again.
    expect(usageText(60, 'gold')).toBe('60 / 100');
    expect(usageText(60, 'vip')).toBe('60 / 400');
  });
});
