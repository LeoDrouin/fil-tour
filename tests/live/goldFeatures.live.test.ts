/**
 * The Gold features, live, end to end: a throwaway Gold account, the real
 * route, the real plan check and quota, and real Claude answers checked
 * against the app's schemas. Then the same account cancelled: refused,
 * without calling Claude. The account is deleted at the end.
 *
 * Costs real money: 4 Haiku calls, about 0.01 $. Run on purpose only:
 * npm run test:gold-live
 */
import fs from 'fs';
import path from 'path';
import { POST } from '../../app/api/ai+api';
import { SAMPLE_AI_REQUESTS } from '@/domain/testing/aiRequests';
import { OUTPUT_SCHEMAS } from '@/services/ai/schemas';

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
const describeLive = URL_ && PUB && SECRET && env.ANTHROPIC_API_KEY ? describe : describe.skip;
const admin = { apikey: SECRET ?? '', Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' };
const GOLD = ['ask', 'transform', 'profileReview', 'debrief'] as const;

jest.setTimeout(300000);

describeLive('Gold features — live', () => {
  let userId = '';
  let token = '';

  async function call(task: (typeof GOLD)[number]): Promise<{ status: number; body: { ok: boolean; data?: unknown; error?: { code: string } } }> {
    const res = await POST(new Request('http://localhost/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(SAMPLE_AI_REQUESTS[task]) }));
    return { status: res.status, body: (await res.json()) as never };
  }

  async function setPlan(plan: string) {
    const res = await fetch(`${URL_}/rest/v1/profiles?id=eq.${userId}`, { method: 'PATCH', headers: admin, body: JSON.stringify({ plan }) });
    expect(res.status).toBeLessThan(300);
  }

  async function used(): Promise<number> {
    const rows = (await (await fetch(`${URL_}/rest/v1/ai_usage?select=count&user_id=eq.${userId}`, { headers: admin })).json()) as { count: number }[];
    return rows.reduce((n, r) => n + r.count, 0);
  }

  beforeAll(async () => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = URL_;
    process.env.SUPABASE_SECRET_KEY = SECRET;
    process.env.ANTHROPIC_API_KEY = env.ANTHROPIC_API_KEY;
    const email = `fil-gold-${Date.now()}@example.com`;
    const password = `Pw-${Math.random().toString(36).slice(2)}-x9`;
    const created = (await (await fetch(`${URL_}/auth/v1/admin/users`, { method: 'POST', headers: admin, body: JSON.stringify({ email, password, email_confirm: true }) })).json()) as { id: string };
    userId = created.id;
    const signedIn = (await (await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: PUB!, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json()) as { access_token: string };
    token = signedIn.access_token;
    expect(userId).toBeTruthy();
    expect(token).toBeTruthy();
  });

  afterAll(async () => {
    if (!userId) return;
    const res = await fetch(`${URL_}/auth/v1/admin/users/${userId}`, { method: 'DELETE', headers: admin });
    expect(res.status).toBeLessThan(300);
  });

  it('a Gold account gets real answers from all four Gold features, each counted once', async () => {
    await setPlan('gold');
    for (const [i, task] of GOLD.entries()) {
      const res = await call(task);
      expect([task, res.status, res.body.error?.code]).toEqual([task, 200, undefined]);
      // The answer is what the app expects to show.
      expect([task, OUTPUT_SCHEMAS[task].safeParse(res.body.data).success]).toEqual([task, true]);
      expect(await used()).toBe(i + 1);
    }
  });

  it('the same account, cancelled: every Gold feature refused, nothing counted, Claude not called', async () => {
    await setPlan('free');
    const before = await used();
    for (const task of GOLD) {
      const started = Date.now();
      const res = await call(task);
      expect([task, res.status, res.body.error?.code]).toEqual([task, 403, 'plan_required']);
      // A refusal is immediate: no model call behind it.
      expect(Date.now() - started).toBeLessThan(5000);
    }
    expect(await used()).toBe(before);
  });
});
