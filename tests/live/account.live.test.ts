/**
 * Accounts, live, against the real Supabase project and the real AI route:
 * sign-up without email confirmation, sign-in, plan gates, daily quota
 * counting, then the throwaway account is deleted (its rows cascade).
 *
 * Costs real money (2 Haiku calls, about 0.001 $) and writes to the real
 * project for a few seconds. Run on purpose only: npm run test:account-live
 */
import fs from 'fs';
import path from 'path';
import { POST } from '../../app/api/ai+api';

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
const ready = Boolean(URL_ && PUB && SECRET && env.ANTHROPIC_API_KEY);
const describeLive = ready ? describe : describe.skip;

const style = { humor: 0.5, flirt: 0.5, directness: 0.5, length: 'short', emoji: 'light', tone: 'warm', favoriteStyle: null, objective: 'relationship', language: 'fr' };
const admin = { apikey: SECRET ?? '', Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' };

async function aiCall(token: string, body: unknown): Promise<{ status: number; json: { ok: boolean; error?: { code: string } } }> {
  const res = await POST(new Request('http://localhost/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }));
  return { status: res.status, json: (await res.json()) as never };
}

async function usedToday(userId: string): Promise<number> {
  const res = await fetch(`${URL_}/rest/v1/ai_usage?select=count&user_id=eq.${userId}`, { headers: admin });
  const rows = (await res.json()) as { count: number }[];
  return rows.reduce((n, r) => n + r.count, 0);
}

describeLive('Accounts — live', () => {
  let userId = '';

  beforeAll(() => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = URL_;
    process.env.SUPABASE_SECRET_KEY = SECRET;
    process.env.ANTHROPIC_API_KEY = env.ANTHROPIC_API_KEY;
  });

  afterAll(async () => {
    if (userId) {
      const res = await fetch(`${URL_}/auth/v1/admin/users/${userId}`, { method: 'DELETE', headers: admin });
      expect(res.status).toBeLessThan(300);
      const left = await fetch(`${URL_}/rest/v1/profiles?select=id&id=eq.${userId}`, { headers: admin });
      expect(await left.json()).toEqual([]);
    }
  });

  it('signs up, signs in, respects plans and counts the quota', async () => {
    const email = `fil-test-${Date.now()}@example.com`;
    const password = `T3st-${Math.random().toString(36).slice(2)}-pw`;

    // Sign-up with the app's public key: no email confirmation needed.
    const signUp = await fetch(`${URL_}/auth/v1/signup`, { method: 'POST', headers: { apikey: PUB!, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    const signed = (await signUp.json()) as { user?: { id: string }; id?: string; access_token?: string };
    userId = signed.user?.id ?? signed.id ?? '';
    expect(signUp.status).toBe(200);
    expect(userId).not.toBe('');

    // Sign-in with the password, like the app.
    const login = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: PUB!, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    const token = ((await login.json()) as { access_token?: string }).access_token ?? '';
    expect(login.status).toBe(200);
    expect(token).not.toBe('');

    // A wrong password is refused.
    const bad = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: PUB!, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'wrong-password' }) });
    expect(bad.status).toBe(400);

    // The profile row exists, on the free plan.
    const prof = await fetch(`${URL_}/rest/v1/profiles?select=plan,email&id=eq.${userId}`, { headers: admin });
    expect(await prof.json()).toEqual([{ plan: 'free', email }]);

    // No token: refused.
    const anon = await POST(new Request('http://localhost/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ task: 'ask', question: 'Salut', history: [], person: null, style }) }));
    expect(anon.status).toBe(401);

    // Free plan: a free feature works and counts once…
    const replies = await aiCall(token, { task: 'replies', purpose: 'reply', transcript: [{ from: 'them', text: 'Tu fais quoi ce soir ?' }], person: null, style, intensity: 0.5, modifiers: [], instruction: '', avoid: [] });
    expect(replies.status).toBe(200);
    expect(await usedToday(userId)).toBe(1);

    // …Ask Fil is for Gold and VIP, refused before spending anything.
    const gated = await aiCall(token, { task: 'ask', question: 'Salut', history: [], person: null, style });
    expect(gated).toMatchObject({ status: 403, json: { error: { code: 'plan_required' } } });
    expect(await usedToday(userId)).toBe(1);

    // Upgraded to Gold (server side, as payment would): Ask Fil works.
    await fetch(`${URL_}/rest/v1/profiles?id=eq.${userId}`, { method: 'PATCH', headers: admin, body: JSON.stringify({ plan: 'gold' }) });
    const ask = await aiCall(token, { task: 'ask', question: 'Salut Fil, ça va ?', history: [], person: null, style });
    expect(ask.status).toBe(200);
    expect(await usedToday(userId)).toBe(2);

    // A user can't make themselves VIP with their own token.
    const self = await fetch(`${URL_}/rest/v1/profiles?id=eq.${userId}`, { method: 'PATCH', headers: { apikey: PUB!, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify({ plan: 'vip' }) });
    const after = await fetch(`${URL_}/rest/v1/profiles?select=plan&id=eq.${userId}`, { headers: admin });
    expect([self.status, await after.json()]).toEqual([expect.any(Number), [{ plan: 'gold' }]]);
  }, 120_000);
});
