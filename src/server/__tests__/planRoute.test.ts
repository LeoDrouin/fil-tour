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

const mockDb = { plan: 'free' as Plan, used: 0, readable: true, blocked: false };
const mockRecord = jest.fn();

jest.mock('@/server/auth', () => ({
  authMode: () => 'required',
  userFromRequest: () => Promise.resolve('user-1'),
  planOf: () => Promise.resolve(mockDb.readable ? mockDb.plan : null),
  // Same rule as the SQL function: count one more only while under today's quota.
  consumeQuota: () => {
    if (!mockDb.readable) return Promise.resolve(null);
    const plan = mockDb.plan;
    if (mockDb.blocked) return Promise.resolve({ allowed: false, used: 0, quota: 0, plan, blocked: true });
    const quota = (jest.requireActual('@/domain/plans') as typeof import('@/domain/plans')).PLAN_INFO[plan].dailyAI;
    if (mockDb.used >= quota) return Promise.resolve({ allowed: false, used: mockDb.used, quota, plan });
    mockDb.used += 1;
    return Promise.resolve({ allowed: true, used: mockDb.used, quota, plan });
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

describe('the daily quota of each plan', () => {
  for (const plan of PLANS) {
    it(`${plan}: exactly ${PLAN_INFO[plan].dailyAI} requests, then refused without calling Claude`, async () => {
      mockDb.plan = plan;
      mockDb.used = PLAN_INFO[plan].dailyAI - 1;
      expect((await call('replies')).status).toBe(200);
      expect(mockDb.used).toBe(PLAN_INFO[plan].dailyAI);
      expect(await call('replies')).toEqual({ status: 429, code: 'quota_exceeded' });
      expect(mockHandle).toHaveBeenCalledTimes(1);
    });
  }

  it('says how many requests the plan had, in the refusal', async () => {
    mockDb.plan = 'plus';
    mockDb.used = 50;
    const res = await POST(new Request('http://localhost/api/ai', { method: 'POST', headers: { Authorization: 'Bearer t' }, body: JSON.stringify(SAMPLE_AI_REQUESTS.replies) }));
    expect(((await res.json()) as { error: { message: string } }).error.message).toContain('50');
  });
});

describe('plans changing during the day', () => {
  it('upgrade after the free quota is used up: the new quota applies at once, today’s count carries over', async () => {
    mockDb.used = 20;
    expect((await call('replies')).code).toBe('quota_exceeded');
    mockDb.plan = 'plus';
    expect((await call('replies')).status).toBe(200);
    expect(mockDb.used).toBe(21); // not reset: 29 left on Plus today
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

  it('cancellation the same day, after using more than the free quota: refused until tomorrow', async () => {
    mockDb.plan = 'vip';
    mockDb.used = 150;
    expect((await call('replies')).status).toBe(200);
    mockDb.plan = 'free';
    expect((await call('replies')).code).toBe('quota_exceeded');
    expect((await call('openers')).code).toBe('quota_exceeded');
    // A Gold feature says "your plan", not "quota": that's what changed.
    expect((await call('ask')).code).toBe('plan_required');
    expect(mockDb.used).toBe(151);
    // Next day.
    mockDb.used = 0;
    expect((await call('replies')).status).toBe(200);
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
          expect([task, (await call(task)).code]).toEqual([task, allowed ? undefined : 'plan_required']);
        }
        // Only the allowed ones counted.
        expect(mockDb.used).toBe(used + SAMPLE_TASKS.filter((t) => planAllows(to, t)).length);
        // The new plan's quota, exactly: the last one passes, the next is refused.
        mockDb.used = PLAN_INFO[to].dailyAI - 1;
        expect((await call('replies')).status).toBe(200);
        expect((await call('replies')).code).toBe('quota_exceeded');
        expect(mockDb.used).toBe(PLAN_INFO[to].dailyAI);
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
    mockDb.used = PLAN_INFO.free.dailyAI;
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
