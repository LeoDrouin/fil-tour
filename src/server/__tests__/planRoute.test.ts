/**
 * The AI route with each plan and every feature, and plans changing during
 * the day. The database is played by a small in-memory copy of
 * consume_ai_quota (same rules); tests/live/plans.live.test.ts checks the
 * real one.
 */
import { POST } from '../../../app/api/ai+api';
import { PLAN_INFO, PLANS, planAllows, type Plan } from '@/domain/plans';
import { SAMPLE_AI_REQUESTS, SAMPLE_TASKS, type SampleTask } from '@/domain/testing/aiRequests';
import { AIRequestSchema } from '@/services/ai/schemas';

/** used: today's count (a paid plan's quota); total: every request ever (the free trial's). */
const mockDb = { plan: 'free' as Plan, used: 0, total: 0, readable: true, blocked: false };
const mockRecord = jest.fn();

jest.mock('@/server/auth', () => ({
  authMode: () => 'required',
  userFromRequest: () => Promise.resolve('user-1'),
  planOf: () => Promise.resolve(mockDb.readable ? mockDb.plan : null),
  // Same rule as the SQL function: count one more only while under the quota, today's on a
  // paid plan, every request ever on the free trial.
  consumeQuota: () => {
    if (!mockDb.readable) return Promise.resolve(null);
    const plan = mockDb.plan;
    if (mockDb.blocked) return Promise.resolve({ allowed: false, used: 0, quota: 0, plan, blocked: true });
    const plans = jest.requireActual('@/domain/plans') as typeof import('@/domain/plans');
    const quota = plans.PLAN_INFO[plan].ai;
    const counted = plans.aiIsTrial(plan) ? mockDb.total : mockDb.used;
    if (counted >= quota) return Promise.resolve({ allowed: false, used: counted, quota, plan });
    mockDb.used += 1;
    mockDb.total += 1;
    return Promise.resolve({ allowed: true, used: plans.aiIsTrial(plan) ? mockDb.total : mockDb.used, quota, plan });
  },
  recordAICall: (...args: unknown[]) => mockRecord(...args),
}));

const mockHandle = jest.fn();
jest.mock('@/server/fil', () => ({
  MODEL: 'test',
  rateLimited: () => false,
  handleAIRequest: (...args: unknown[]) => mockHandle(...args),
}));

async function call(task: SampleTask): Promise<{ status: number; code?: string }> {
  const res = await POST(new Request('http://localhost/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer t' }, body: JSON.stringify(SAMPLE_AI_REQUESTS[task]) }));
  const body = (await res.json()) as { ok: boolean; error?: { code: string } };
  return { status: res.status, code: body.error?.code };
}

beforeAll(() => {
  process.env.ANTHROPIC_API_KEY = 'test-key';
});

beforeEach(() => {
  mockDb.plan = 'free';
  mockDb.used = 0;
  mockDb.total = 0;
  mockDb.readable = true;
  mockDb.blocked = false;
  mockRecord.mockReset().mockResolvedValue(undefined);
  mockHandle.mockReset().mockResolvedValue({ status: 200, body: { ok: true, data: {} } });
});

it('uses requests the server accepts (else these tests would prove nothing)', () => {
  for (const task of SAMPLE_TASKS) expect(AIRequestSchema.safeParse(SAMPLE_AI_REQUESTS[task]).success).toBe(true);
});

describe('every plan, every feature', () => {
  for (const plan of PLANS) {
    for (const task of SAMPLE_TASKS) {
      const allowed = planAllows(plan, task);
      it(`${plan} → ${task}: ${allowed ? 'answered, one request counted' : 'refused, nothing counted, Claude never called'}`, async () => {
        mockDb.plan = plan;
        const res = await call(task);
        if (allowed) {
          expect(res.status).toBe(200);
          expect(mockDb.used).toBe(1);
          expect(mockHandle).toHaveBeenCalledTimes(1);
        } else {
          expect(res).toEqual({ status: 403, code: 'plan_required' });
          expect(mockDb.used).toBe(0);
          expect(mockHandle).not.toHaveBeenCalled();
        }
      });
    }
  }
});

/** Today's count and the total both at n (a day that started with nothing used before). */
function usedUp(n: number): void {
  mockDb.used = n;
  mockDb.total = n;
}
/** How a plan says its quota is reached: the free trial is over, a paid plan's day is done. */
const refusal = (plan: Plan) => (plan === 'free' ? 'trial_over' : 'quota_exceeded');

describe('the quota of each plan', () => {
  for (const plan of PLANS) {
    it(`${plan}: exactly ${PLAN_INFO[plan].ai} requests, then refused without calling Claude`, async () => {
      mockDb.plan = plan;
      usedUp(PLAN_INFO[plan].ai - 1);
      expect((await call('replies')).status).toBe(200);
      expect(mockDb.used).toBe(PLAN_INFO[plan].ai);
      expect(await call('replies')).toEqual({ status: 429, code: refusal(plan) });
      expect(mockHandle).toHaveBeenCalledTimes(1);
    });
  }

  it('the free trial counts in all: the next day brings nothing back', async () => {
    usedUp(2);
    expect((await call('replies')).code).toBe('trial_over');
    mockDb.used = 0; // the next day
    expect((await call('replies')).code).toBe('trial_over');
    expect(mockHandle).not.toHaveBeenCalled();
  });

  it('a paid plan counts the day: the next day starts again, whatever was used before', async () => {
    mockDb.plan = 'plus';
    mockDb.used = 50;
    mockDb.total = 900;
    expect((await call('replies')).code).toBe('quota_exceeded');
    mockDb.used = 0;
    expect((await call('replies')).status).toBe(200);
  });

  it('says how many requests the plan had, in the refusal', async () => {
    mockDb.plan = 'plus';
    mockDb.used = 50;
    const res = await POST(new Request('http://localhost/api/ai', { method: 'POST', headers: { Authorization: 'Bearer t' }, body: JSON.stringify(SAMPLE_AI_REQUESTS.replies) }));
    expect(((await res.json()) as { error: { message: string } }).error.message).toContain('50');
  });
});

describe('plans changing during the day', () => {
  it('upgrade after the free trial is used up: the new quota applies at once, today’s count carries over', async () => {
    usedUp(2);
    expect((await call('replies')).code).toBe('trial_over');
    mockDb.plan = 'plus';
    expect((await call('replies')).status).toBe(200);
    expect(mockDb.used).toBe(3); // not reset: 47 left on Plus today
    mockDb.used = 50;
    expect((await call('replies')).code).toBe('quota_exceeded');
    mockDb.plan = 'gold';
    expect((await call('replies')).status).toBe(200);
    expect(mockDb.used).toBe(51);
  });

  it('upgrade to Gold opens the Gold features at once; downgrade closes them at once', async () => {
    expect((await call('ask')).code).toBe('plan_required');
    mockDb.plan = 'gold';
    expect((await call('ask')).status).toBe(200);
    mockDb.plan = 'plus';
    expect((await call('ask')).code).toBe('plan_required');
    // Plus still has its own features.
    expect((await call('replies')).status).toBe(200);
  });

  it('cancellation: back on the free plan, an account that used more than the trial gets no more AI, the next days too', async () => {
    mockDb.plan = 'vip';
    usedUp(150);
    expect((await call('replies')).status).toBe(200);
    mockDb.plan = 'free';
    expect((await call('replies')).code).toBe('trial_over');
    expect((await call('openers')).code).toBe('trial_over');
    // A Gold feature says "your plan", not "quota": that's what changed.
    expect((await call('ask')).code).toBe('plan_required');
    expect(mockDb.used).toBe(151);
    // Next day: still over.
    mockDb.used = 0;
    expect((await call('replies')).code).toBe('trial_over');
  });

  it('a Gold feature refused on the plan never eats the quota, even with one request left', async () => {
    mockDb.plan = 'plus';
    mockDb.used = 49;
    for (let i = 0; i < 5; i++) expect((await call('ask')).code).toBe('plan_required');
    expect(mockDb.used).toBe(49);
    expect((await call('replies')).status).toBe(200);
  });

  for (const from of PLANS) {
    for (const to of PLANS.filter((p) => p !== from)) {
      it(`${from} → ${to} during the day: every feature and the quota follow the new plan at once`, async () => {
        mockDb.plan = from;
        expect((await call('replies')).status).toBe(200);
        mockDb.plan = to;
        const used = mockDb.used;
        for (const task of SAMPLE_TASKS) {
          const allowed = planAllows(to, task);
          // The free trial has 2 requests in all: each feature is tried as if it were the first.
          if (to === 'free') mockDb.total = 0;
          expect([task, (await call(task)).code]).toEqual([task, allowed ? undefined : 'plan_required']);
        }
        // Only the allowed ones counted.
        expect(mockDb.used).toBe(used + SAMPLE_TASKS.filter((t) => planAllows(to, t)).length);
        // The new plan's quota, exactly: the last one passes, the next is refused.
        usedUp(PLAN_INFO[to].ai - 1);
        expect((await call('replies')).status).toBe(200);
        expect((await call('replies')).code).toBe(refusal(to));
        expect(mockDb.used).toBe(PLAN_INFO[to].ai);
      });
    }
  }

  it('when the account can’t be read, refuses with a retry rather than guessing a plan', async () => {
    mockDb.plan = 'vip';
    mockDb.readable = false;
    expect(await call('ask')).toEqual({ status: 503, code: 'upstream' });
    expect(await call('replies')).toEqual({ status: 503, code: 'upstream' });
    expect(mockHandle).not.toHaveBeenCalled();
  });
});

describe('the admin figures', () => {
  it('records each counted request with its feature, result and tokens', async () => {
    const usage = { input: 1200, output: 800, cacheRead: 3000, cacheWrite: 0 };
    mockHandle.mockResolvedValue({ status: 200, body: { ok: true, data: {} }, usage });
    await call('replies');
    expect(mockRecord).toHaveBeenCalledWith('user-1', 'replies', true, usage);
  });

  it('records a failed answer as a failure', async () => {
    mockHandle.mockResolvedValue({ status: 502, body: { ok: false, error: { code: 'invalid_response', message: 'x', retryable: true } } });
    await call('replies');
    expect(mockRecord).toHaveBeenCalledWith('user-1', 'replies', false, undefined);
  });

  it('records nothing for a request refused before Claude (plan, quota)', async () => {
    mockDb.plan = 'free';
    await call('ask');
    usedUp(PLAN_INFO.free.ai);
    await call('replies');
    expect(mockRecord).not.toHaveBeenCalled();
  });
});

describe('a suspended account', () => {
  it('is refused without counting anything or calling Claude', async () => {
    mockDb.plan = 'vip';
    mockDb.blocked = true;
    expect(await call('replies')).toEqual({ status: 403, code: 'auth_required' });
    expect(mockDb.used).toBe(0);
    expect(mockHandle).not.toHaveBeenCalled();
    expect(mockRecord).not.toHaveBeenCalled();
  });
});
