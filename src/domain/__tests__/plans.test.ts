/**
 * Every plan against every AI feature, and the numbers each plan shows:
 * a higher plan never loses anything a lower one has.
 */
import { aiIsTrial, PAID_PLANS, PLAN_INFO, PLANS, planAllows, requiredPlan, type Plan } from '@/domain/plans';
import { SAMPLE_TASKS } from '@/domain/testing/aiRequests';
import { planBenefits, planPrice, usageText } from '@/features/plans/planInfo';
import { setLanguage } from '@/i18n';

const GOLD_ONLY = ['transform', 'profileReview', 'debrief', 'ask', 'practice', 'compatibility'];
const VIP_ONLY = ['photoRank'];

describe('who can use what', () => {
  const expected: Record<Plan, (task: string) => boolean> = {
    free: (task) => !GOLD_ONLY.includes(task) && !VIP_ONLY.includes(task),
    plus: (task) => !GOLD_ONLY.includes(task) && !VIP_ONLY.includes(task),
    gold: (task) => !VIP_ONLY.includes(task),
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

  it('reserves exactly the Gold features to Gold, and the VIP ones to VIP', () => {
    expect(SAMPLE_TASKS.filter((task) => requiredPlan(task) !== null).sort()).toEqual([...GOLD_ONLY, ...VIP_ONLY].sort());
    for (const task of GOLD_ONLY) expect(requiredPlan(task)).toBe('gold');
    for (const task of VIP_ONLY) expect(requiredPlan(task)).toBe('vip');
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
    expect(PLANS.map((p) => PLAN_INFO[p].ai)).toEqual([2, 50, 100, 400]);
    expect(PLANS.map((p) => PLAN_INFO[p].weeklyEUR)).toEqual([null, 8.99, 19.99, 29.99]);
  });

  it('makes the free plan a trial (AI in all), and paid plans daily', () => {
    expect(PLANS.filter(aiIsTrial)).toEqual(['free']);
  });

  it('writes prices the way each language does', () => {
    setLanguage('fr');
    expect(PLANS.map(planPrice)).toEqual(['0 €', '8,99 € / semaine', '19,99 € / semaine', '29,99 € / semaine']);
    setLanguage('en');
    expect(PLANS.map(planPrice)).toEqual(['€0', '€8.99 / week', '€19.99 / week', '€29.99 / week']);
  });

  it('lists what each paid plan includes', () => {
    setLanguage('en');
    expect(planBenefits('free')).toEqual([]);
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
    expect(usageText(0, 'free')).toBe('0 / 2');
    expect(usageText(12, 'plus')).toBe('12 / 50');
    expect(usageText(100, 'gold')).toBe('100 / 100');
    expect(usageText(null, 'vip')).toBe('— / 400');
    expect(usageText(1, 'free', '/')).toBe('1/2');
  });

  it('after moving to a smaller plan the same day, shows the limit reached, never more than the quota', () => {
    expect(usageText(60, 'free')).toBe('2 / 2');
    expect(usageText(60, 'plus')).toBe('50 / 50');
    // And moving back up, the real count shows again.
    expect(usageText(60, 'gold')).toBe('60 / 100');
    expect(usageText(60, 'vip')).toBe('60 / 400');
  });
});
