/**
 * The AI route's gate: accounts and the daily quota, checked before Claude
 * is ever called.
 */
import { POST } from '../../../app/api/ai+api';

const mockAuth = {
  mode: 'required' as 'required' | 'off' | 'misconfigured',
  user: 'user-1' as string | null,
  quota: { allowed: true, used: 1, quota: 20 } as { allowed: boolean; used: number; quota: number } | null,
  plan: 'vip' as string | null,
};
const mockConsume = jest.fn();

jest.mock('@/server/auth', () => ({
  authMode: () => mockAuth.mode,
  KEYBOARD_HEADER: 'x-fil-keyboard',
  userFromRequest: () => Promise.resolve(mockAuth.user),
  userFromKeyboardKey: (req: Request) => Promise.resolve(req.headers.get('x-fil-keyboard') === 'fk_good' ? 'user-kb' : null),
  consumeQuota: () => {
    mockConsume();
    return Promise.resolve(mockAuth.quota);
  },
  planOf: () => Promise.resolve(mockAuth.plan),
  recordAICall: () => Promise.resolve(),
}));

const mockHandle = jest.fn();
jest.mock('@/server/fil', () => ({
  MODEL: 'test',
  rateLimited: () => false,
  handleAIRequest: (...args: unknown[]) => mockHandle(...args),
}));

const askBody = { task: 'ask', question: 'Should I text first?', history: [], person: null, style: { humor: 0.5, flirt: 0.5, directness: 0.5, length: 'short', emoji: 'light', tone: 'warm', favoriteStyle: null, objective: 'relationship', language: 'en' } };
const request = (body: unknown = askBody) => new Request('http://localhost/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

beforeAll(() => {
  process.env.ANTHROPIC_API_KEY = 'test-key';
});

beforeEach(() => {
  mockAuth.mode = 'required';
  mockAuth.user = 'user-1';
  mockAuth.quota = { allowed: true, used: 1, quota: 20 };
  mockAuth.plan = 'vip';
  mockConsume.mockReset();
  mockHandle.mockReset().mockResolvedValue({ status: 200, body: { ok: true, data: {} } });
});

it('asks for an account when no one is signed in', async () => {
  mockAuth.user = null;
  const res = await POST(request());
  expect(res.status).toBe(401);
  expect((await res.json()).error.code).toBe('auth_required');
  expect(mockHandle).not.toHaveBeenCalled();
});

it('stops at the daily quota', async () => {
  mockAuth.quota = { allowed: false, used: 20, quota: 20 };
  const res = await POST(request());
  expect(res.status).toBe(429);
  expect((await res.json()).error.code).toBe('quota_exceeded');
  expect(mockHandle).not.toHaveBeenCalled();
});

it('doesn’t spend quota on a request that can’t succeed', async () => {
  mockAuth.quota = { allowed: false, used: 20, quota: 20 };
  await POST(request({ task: 'nope' }));
  expect(mockHandle).toHaveBeenCalledTimes(1);
});

it('refuses to run open in production without accounts', async () => {
  mockAuth.mode = 'misconfigured';
  const res = await POST(request());
  expect(res.status).toBe(503);
  expect(mockHandle).not.toHaveBeenCalled();
});

it('calls Claude for a signed-in user under quota, and without accounts in development', async () => {
  expect((await POST(request())).status).toBe(200);
  mockAuth.mode = 'off';
  mockAuth.user = null;
  expect((await POST(request())).status).toBe(200);
  expect(mockHandle).toHaveBeenCalledTimes(2);
});

describe('features reserved to Gold and VIP', () => {
  it('refuses "Ask Fil" on the free plan, without spending quota or calling Claude', async () => {
    mockAuth.plan = 'free';
    const res = await POST(request());
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('plan_required');
    expect(mockConsume).not.toHaveBeenCalled();
    expect(mockHandle).not.toHaveBeenCalled();
  });

  it('refuses it on Plus too, and opens it on Gold', async () => {
    mockAuth.plan = 'plus';
    expect((await POST(request())).status).toBe(403);
    mockAuth.plan = 'gold';
    expect((await POST(request())).status).toBe(200);
    expect(mockHandle).toHaveBeenCalledTimes(1);
  });

  it('says so when the plan can’t be read', async () => {
    mockAuth.plan = null;
    const res = await POST(request());
    expect(res.status).toBe(503);
    expect(mockHandle).not.toHaveBeenCalled();
  });
});

describe('the Fil keyboard', () => {
  const style = askBody.style;
  const replies = { task: 'replies', purpose: 'reply', person: null, style, intensity: 0.5, modifiers: [], instruction: '', avoid: [], transcript: [{ from: 'them', text: 'salut' }] };
  const kb = (body: unknown, key = 'fk_good') => new Request('http://localhost/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Fil-Keyboard': key }, body: JSON.stringify(body) });

  it('asks for replies with its own key, which counts against the account', async () => {
    mockAuth.user = null; // no sign-in: the key is enough
    const res = await POST(kb(replies));
    expect(res.status).toBe(200);
    expect(mockConsume).toHaveBeenCalled();
    expect(mockHandle).toHaveBeenCalled();
  });

  it('refuses a key that was turned off', async () => {
    const res = await POST(kb(replies, 'fk_old'));
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe('auth_required');
    expect(mockHandle).not.toHaveBeenCalled();
  });

  it('can ask for nothing but replies, with or without accounts', async () => {
    for (const mode of ['required', 'off'] as const) {
      mockAuth.mode = mode;
      const res = await POST(kb(askBody));
      expect(res.status).toBe(400);
    }
    expect(mockHandle).not.toHaveBeenCalled();
    expect(mockConsume).not.toHaveBeenCalled();
  });
});
