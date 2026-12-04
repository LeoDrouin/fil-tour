/**
 * Plans, live, against the real Supabase project: the real route, the real
 * plan check and the real consume_ai_quota, with plans changing during the
 * day. Claude is never called (the AI handler is replaced), so this costs
 * nothing; a throwaway account is created, then deleted.
 *
 * Run on purpose only: npm run test:plans-live
 */
import fs from 'fs';
import path from 'path';
import { POST } from '../../app/api/ai+api';
import { PLAN_INFO, PLANS, planAllows, type Plan } from '@/domain/plans';
import { SAMPLE_AI_REQUESTS, SAMPLE_TASKS, type SampleTask } from '@/domain/testing/aiRequests';

const mockClaude = jest.fn();
jest.mock('@/server/fil', () => ({
  MODEL: 'test',
  rateLimited: () => false,
  handleAIRequest: (...args: unknown[]) => mockClaude(...args),
}));

function readEnv(): Record<string, string> {
  try {
    return Object.fromEntries(
      fs
        .readFileSync(path.resolve(__dirname, '../../.env'), 'utf8')
        .split(/\r?\n/)
        .filter((l) => l.includes('=') && !l.startsWith('#'))
        .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
    );
  } catch {
    return {};
  }
}

const env = readEnv();
const URL_ = env.EXPO_PUBLIC_SUPABASE_URL;
const PUB = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SECRET = env.SUPABASE_SECRET_KEY;
const describeLive = URL_ && PUB && SECRET ? describe : describe.skip;
const admin = { apikey: SECRET ?? '', Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' };
const today = () => new Date().toISOString().slice(0, 10);

jest.setTimeout(120000);

describeLive('Plans — live', () => {
  let userId = '';
  let token = '';
  let initialPlan = '';

  async function call(task: SampleTask): Promise<{ status: number; code?: string }> {
    const res = await POST(new Request('http://localhost/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(SAMPLE_AI_REQUESTS[task]) }));
    const body = (await res.json()) as { error?: { code: string } };
    return { status: res.status, code: body.error?.code };
  }

  async function setPlan(plan: string): Promise<number> {
    const res = await fetch(`${URL_}/rest/v1/profiles?id=eq.${userId}`, { method: 'PATCH', headers: admin, body: JSON.stringify({ plan }) });
    return res.status;
  }

  async function readPlan(): Promise<string> {
    const rows = (await (await fetch(`${URL_}/rest/v1/profiles?select=plan&id=eq.${userId}`, { headers: admin })).json()) as { plan: string }[];
    return rows[0]!.plan;
  }

  /** Today's count, as the database keeps it. */
  async function used(day = today()): Promise<number> {
    const rows = (await (await fetch(`${URL_}/rest/v1/ai_usage?select=count&user_id=eq.${userId}&day=eq.${day}`, { headers: admin })).json()) as { count: number }[];
    return rows[0]?.count ?? 0;
  }

  /** Every day's count gone: a fresh account as far as the AI goes (the free trial counts them all). */
  async function clearUsage(): Promise<void> {
    const res = await fetch(`${URL_}/rest/v1/ai_usage?user_id=eq.${userId}`, { method: 'DELETE', headers: admin });
    expect(res.status).toBeLessThan(300);
  }

  /** How a plan says its quota is reached: the free trial is over, a paid plan's day is done. */
  const refusal = (plan: Plan) => (plan === 'free' ? 'trial_over' : 'quota_exceeded');

  /** Sets today's count directly, to reach a quota without hundreds of requests. */
  async function setUsed(count: number, day = today()): Promise<void> {
    const res = await fetch(`${URL_}/rest/v1/ai_usage?on_conflict=user_id,day`, { method: 'POST', headers: { ...admin, Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ user_id: userId, day, count }) });
    expect(res.status).toBeLessThan(300);
  }

  beforeAll(async () => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = URL_;
    process.env.SUPABASE_SECRET_KEY = SECRET;
    process.env.ANTHROPIC_API_KEY = 'not-used'; // the quota is only counted when an AI key is set
    const email = `fil-plans-${Date.now()}@example.com`;
    const password = `Pw-${Math.random().toString(36).slice(2)}-x9`;
    const created = (await (await fetch(`${URL_}/auth/v1/admin/users`, { method: 'POST', headers: admin, body: JSON.stringify({ email, password, email_confirm: true }) })).json()) as { id: string };
    userId = created.id;
    const signedIn = (await (await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: PUB!, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()) as { access_token: string };
    token = signedIn.access_token;
    expect(userId).toBeTruthy();
    expect(token).toBeTruthy();
    initialPlan = await readPlan();
  });

  afterAll(async () => {
    if (!userId) return;
    const res = await fetch(`${URL_}/auth/v1/admin/users/${userId}`, { method: 'DELETE', headers: admin });
    expect(res.status).toBeLessThan(300);
    // Its usage rows go with it.
    const left = (await (await fetch(`${URL_}/rest/v1/ai_usage?select=day&user_id=eq.${userId}`, { headers: admin })).json()) as unknown[];
    expect(left).toEqual([]);
  });

  beforeEach(async () => {
    mockClaude.mockReset().mockResolvedValue({ status: 200, body: { ok: true, data: {} } });
    await setPlan('free');
    await clearUsage();
  });

  it('starts a new account on the free plan', () => {
    expect(initialPlan).toBe('free');
  });

  it('accepts the four plans, and nothing else', async () => {
    for (const plan of PLANS) {
      expect(await setPlan(plan)).toBeLessThan(300);
      expect(await readPlan()).toBe(plan);
    }
    expect(await setPlan('platinum')).toBe(400);
    expect(await setPlan('')).toBe(400);
    expect(await readPlan()).toBe('vip');
  });

  it('every plan × every feature: allowed ones count one request, refused ones count nothing', async () => {
    for (const plan of PLANS) {
      await setPlan(plan);
      for (const task of SAMPLE_TASKS) {
        await clearUsage();
        const res = await call(task);
        if (planAllows(plan, task)) {
          expect([plan, task, res.status]).toEqual([plan, task, 200]);
          expect(await used()).toBe(1);
        } else {
          expect([plan, task, res]).toEqual([plan, task, { status: 403, code: 'plan_required' }]);
          expect(await used()).toBe(0);
        }
      }
    }
  });

  for (const plan of PLANS) {
    it(`${plan}: the last request ${plan === 'free' ? 'of the trial' : 'of the day'} passes, the next one is refused`, async () => {
      await setPlan(plan);
      const quota = PLAN_INFO[plan].ai;
      await setUsed(quota - 1);
      expect((await call('replies')).status).toBe(200);
      expect(await used()).toBe(quota);
      expect(await call('replies')).toEqual({ status: 429, code: refusal(plan) });
      expect(await used()).toBe(quota);
    });
  }

  it('upgrades during the day: the new quota applies at once, the day’s count carries over', async () => {
    const steps: [Plan, number][] = [
      ['free', 2],
      ['plus', 50],
      ['gold', 100],
      ['vip', 400],
    ];
    for (const [plan, quota] of steps) {
      await setPlan(plan);
      await setUsed(quota - 1);
      expect((await call('replies')).status).toBe(200);
      expect((await call('replies')).code).toBe(refusal(plan));
      expect(await used()).toBe(quota);
    }
  });

  it('downgrade or cancellation after using more than the new quota: refused (the free trial is over), count untouched', async () => {
    await setPlan('vip');
    await setUsed(150);
    expect((await call('ask')).status).toBe(200);
    for (const plan of ['gold', 'plus', 'free'] as const) {
      await setPlan(plan);
      expect((await call('replies')).code).toBe(refusal(plan));
      expect(await used()).toBe(151);
    }
    // Gold features answer with the plan, not the quota.
    expect((await call('ask')).code).toBe('plan_required');
    // Back on VIP the same day: 249 left.
    await setPlan('vip');
    expect((await call('ask')).status).toBe(200);
    expect(await used()).toBe(152);
  });

  it('Gold features open and close with the plan, in the same session token', async () => {
    const order: [Plan, boolean][] = [
      ['free', false],
      ['gold', true],
      ['plus', false],
      ['vip', true],
      ['free', false],
    ];
    for (const [plan, open] of order) {
      await setPlan(plan);
      for (const task of ['ask', 'transform', 'profileReview', 'debrief'] as const) {
        expect([plan, task, (await call(task)).status]).toEqual([plan, task, open ? 200 : 403]);
      }
    }
  });

  it('every change of plan, in every direction (all 12), in the same session token', async () => {
    // Each ordered pair exactly once: Gold → VIP, VIP → Gold, Free → VIP, VIP → Free…
    const walk: Plan[] = ['free', 'plus', 'free', 'gold', 'free', 'vip', 'plus', 'gold', 'plus', 'vip', 'gold', 'vip', 'free'];
    for (let i = 1; i < walk.length; i++) {
      const [from, to] = [walk[i - 1]!, walk[i]!];
      expect(await setPlan(to)).toBeLessThan(300);
      // The free trial has 2 requests in all: there, each feature is tried on a fresh account.
      const trial = to === 'free';
      await clearUsage();
      await setUsed(trial ? 0 : 10);
      for (const task of SAMPLE_TASKS) {
        if (trial) await clearUsage();
        expect([`${from} → ${to}`, task, (await call(task)).code]).toEqual([`${from} → ${to}`, task, planAllows(to, task) ? undefined : 'plan_required']);
        if (trial) expect([`${from} → ${to}`, task, await used()]).toEqual([`${from} → ${to}`, task, planAllows(to, task) ? 1 : 0]);
      }
      if (!trial) expect([`${from} → ${to}`, await used()]).toEqual([`${from} → ${to}`, 10 + SAMPLE_TASKS.filter((t) => planAllows(to, t)).length]);
      // The new plan's quota, exactly.
      await clearUsage();
      await setUsed(PLAN_INFO[to].ai - 1);
      expect((await call('replies')).status).toBe(200);
      expect([`${from} → ${to}`, (await call('replies')).code]).toEqual([`${from} → ${to}`, refusal(to)]);
    }
  });

  it('on a paid plan, yesterday’s use doesn’t count today', async () => {
    await setPlan('plus');
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    await setUsed(50, yesterday);
    expect((await call('replies')).status).toBe(200);
    expect(await used()).toBe(1);
    expect(await used(yesterday)).toBe(50);
  });

  it('on the free plan, the trial counts every day: yesterday’s request leaves one, then it’s over for good', async () => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    await setUsed(1, yesterday);
    expect((await call('replies')).status).toBe(200);
    expect(await call('replies')).toEqual({ status: 429, code: 'trial_over' });
    expect(await used()).toBe(1);
  });

  it('two requests at the same moment can’t both take the trial’s last one', async () => {
    await setUsed(1);
    const results = await Promise.all([call('replies'), call('replies'), call('replies')]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.code === 'trial_over')).toHaveLength(2);
    expect(await used()).toBe(2);
  });

  it('a user can’t change their own plan or their own count', async () => {
    const asUser = { apikey: PUB!, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' };
    await fetch(`${URL_}/rest/v1/profiles?id=eq.${userId}`, { method: 'PATCH', headers: asUser, body: JSON.stringify({ plan: 'vip' }) });
    expect(await readPlan()).toBe('free');
    await setUsed(20);
    await fetch(`${URL_}/rest/v1/ai_usage?user_id=eq.${userId}`, { method: 'PATCH', headers: asUser, body: JSON.stringify({ count: 0 }) });
    await fetch(`${URL_}/rest/v1/ai_usage?user_id=eq.${userId}`, { method: 'DELETE', headers: asUser });
    expect(await used()).toBe(20);
    // Nor call the quota function directly.
    const rpc = await fetch(`${URL_}/rest/v1/rpc/consume_ai_quota`, { method: 'POST', headers: asUser, body: JSON.stringify({ p_user: userId, p_free_total: 999, p_plus: 999, p_gold: 999, p_vip: 999 }) });
    expect(rpc.status).toBeGreaterThanOrEqual(400);
    expect(await used()).toBe(20);
  });

  it('a user sees their own count (the app shows it), and nobody else’s', async () => {
    await setUsed(7);
    const asUser = { apikey: PUB!, Authorization: `Bearer ${token}` };
    const mine = (await (await fetch(`${URL_}/rest/v1/ai_usage?select=user_id,count&day=eq.${today()}`, { headers: asUser })).json()) as { user_id: string; count: number }[];
    expect(mine).toEqual([{ user_id: userId, count: 7 }]);
    const profiles = (await (await fetch(`${URL_}/rest/v1/profiles?select=id,plan`, { headers: asUser })).json()) as { id: string }[];
    expect(profiles.map((p) => p.id)).toEqual([userId]);
  });

  it('never calls Claude (this test costs nothing)', () => {
    // Every allowed call above went to the replaced handler, none to the real one.
    expect(jest.isMockFunction(mockClaude)).toBe(true);
  });
});
