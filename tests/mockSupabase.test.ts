/**
 * The stand-in Supabase used by the "accounts" phone tour
 * (scripts/mock-supabase.mjs, served by scripts/mock-ai.mjs) must speak to
 * the real supabase-js client like Supabase does, and give answers the admin
 * space accepts, or the tour would only test the stand-in.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { OverviewSchema, UserDetailSchema, UserListSchema } from '@/domain/admin';
import { open as openPoll } from '@/services/polls';

const PORT = 8798;
const BASE = `http://localhost:${PORT}`;
let server: ChildProcess;

const client = (): SupabaseClient => createClient(BASE, 'mock-key', { auth: { persistSession: false, autoRefreshToken: false } });

beforeAll(async () => {
  server = spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'mock-ai.mjs'), String(PORT)], {
    env: { ...process.env, MOCK_AI_DELAY_MS: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise<void>((resolve) => server.stdout!.once('data', () => resolve()));
});

afterAll(() => {
  server.kill();
});

beforeEach(async () => {
  await fetch(`${BASE}/__mock/reset`, { method: 'POST' });
});

async function signedIn(email: string, password: string): Promise<SupabaseClient> {
  const c = client();
  const { error } = await c.auth.signInWithPassword({ email, password });
  expect(error).toBeNull();
  return c;
}

it('signs in, reads the profile and today’s usage like the app does', async () => {
  const c = await signedIn('admin@fil.test', 'fil-admin-2026');
  const { data: session } = await c.auth.getSession();
  expect(session.session?.user.email).toBe('admin@fil.test');
  const { data: profile, error } = await c.from('profiles').select('plan, username, is_admin, plan_until, ai_bonus').eq('id', session.session!.user.id).maybeSingle();
  expect(error).toBeNull();
  expect(profile).toEqual({ plan: 'free', username: 'Leo', is_admin: true, plan_until: null, ai_bonus: 0 });
  const { data: usage } = await c.from('ai_usage').select('count').eq('day', '2026-01-01').maybeSingle();
  expect(usage).toBeNull();
  const { data: user } = await c.auth.getUser();
  expect(user.user?.id).toBe('u-admin');
});

it('refuses a wrong password', async () => {
  const { error } = await client().auth.signInWithPassword({ email: 'admin@fil.test', password: 'nope' });
  expect(error?.code).toBe('invalid_credentials');
});

it('gives the admin a dashboard, pages of users and accounts the app accepts', async () => {
  const c = await signedIn('admin@fil.test', 'fil-admin-2026');
  const o = await c.rpc('admin_overview', { p_days: 30 });
  expect(o.error).toBeNull();
  const overview = OverviewSchema.parse(o.data);
  expect(overview.totals.users).toBe(59);
  expect(overview.series).toHaveLength(30);
  expect(overview.tasks.length).toBeGreaterThan(0);
  expect(overview.totals.online).toBeGreaterThan(0);

  const first = UserListSchema.parse((await c.rpc('admin_users', { p_search: null, p_filter: 'all', p_sort: 'recent', p_limit: 50, p_offset: 0 })).data);
  expect(first.total).toBe(60);
  expect(first.users).toHaveLength(50);
  const next = UserListSchema.parse((await c.rpc('admin_users', { p_limit: 50, p_offset: 50 })).data);
  expect(next.users).toHaveLength(10);

  const maya = UserListSchema.parse((await c.rpc('admin_users', { p_search: 'maya' })).data);
  expect(maya.users[0]?.username).toBe('Maya');
  const detail = UserDetailSchema.parse((await c.rpc('admin_user', { p_id: maya.users[0]!.id })).data);
  expect(detail.series).toHaveLength(30);
});

it('applies changes with the same rules as the database', async () => {
  const c = await signedIn('admin@fil.test', 'fil-admin-2026');
  const until = new Date(Date.now() + 30 * 86_400_000).toISOString();
  const gold = UserDetailSchema.parse((await c.rpc('admin_update_user', { p_id: 'u-member', p_changes: { plan: 'gold', planUntil: until } })).data);
  expect(gold.plan).toBe('gold');
  expect(gold.log[0]?.action).toBe('plan');
  expect((await c.rpc('admin_update_user', { p_id: 'u-member', p_changes: { plan: 'gold', planUntil: '2020-01-01T00:00:00Z' } })).error?.code).toBe('22023');
  expect((await c.rpc('admin_update_user', { p_id: 'u-admin', p_changes: { banned: true } })).error?.code).toBe('42501');
  expect((await c.rpc('admin_delete_user', { p_id: 'u-admin' })).error?.code).toBe('42501');

  await c.rpc('admin_update_user', { p_id: 'u-member', p_changes: { banned: true } });
  const refused = await client().auth.signInWithPassword({ email: 'membre@fil.test', password: 'fil-membre-2026' });
  expect(refused.error?.code).toBe('user_banned');
  await c.rpc('admin_update_user', { p_id: 'u-member', p_changes: { banned: false } });
  await signedIn('membre@fil.test', 'fil-membre-2026');

  expect((await c.rpc('admin_delete_user', { p_id: 'u-member' })).data).toBe(true);
  expect((await c.rpc('admin_user', { p_id: 'u-member' })).data).toBeNull();
});

it('refuses every admin function to a regular account, and lets it change only its username', async () => {
  const c = await signedIn('membre@fil.test', 'fil-membre-2026');
  for (const fn of ['admin_overview', 'admin_users', 'admin_user', 'admin_update_user', 'admin_delete_user']) {
    expect([fn, (await c.rpc(fn, { p_id: 'u-admin', p_changes: {} })).error?.code]).toEqual([fn, '42501']);
  }
  expect((await c.from('profiles').update({ username: 'Cam' }).eq('id', 'u-member')).error).toBeNull();
  expect((await c.from('profiles').update({ plan: 'vip' }).eq('id', 'u-member')).error?.code).toBe('42501');
  const { data } = await c.from('profiles').select('plan, username').eq('id', 'u-member').maybeSingle();
  expect(data).toEqual({ plan: 'plus', username: 'Cam' });
});

it('records the app’s activity signal', async () => {
  const c = await signedIn('membre@fil.test', 'fil-membre-2026');
  expect((await c.rpc('touch_activity', { p_open: true, p_platform: 'android', p_version: '2.0.0', p_language: 'fr', p_stats: { people: 2 } })).error).toBeNull();
  const admin = await signedIn('admin@fil.test', 'fil-admin-2026');
  const u = UserDetailSchema.parse((await admin.rpc('admin_user', { p_id: 'u-member' })).data);
  expect(u.platform).toBe('android');
  expect(u.stats.people).toBe(2);
  expect(u.opensTotal).toBe(1);
});

describe('the AI server’s plan rules, for the phone tour', () => {
  const ai = async (token: string | null, body: object) => {
    const res = await fetch(`${BASE}/api/ai`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    return { status: res.status, json: (await res.json()) as { ok: boolean; error?: { code: string } } };
  };
  const tokenOf = async (c: SupabaseClient) => (await c.auth.getSession()).data.session!.access_token;
  const set = (body: object) => fetch(`${BASE}/__mock/set`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'membre@fil.test', ...body }) });
  const person = { name: 'Maya', stage: 'talking', channel: 'Hinge', memories: [], notes: '' };
  const decode = { task: 'decode', message: 'haha on verra', person };
  const compat = { task: 'compatibility', person, aboutMe: '' };
  const photos = { task: 'photoRank', images: [{}, {}] };

  it('Plus: Gold and VIP features refused, the others answered', async () => {
    const token = await tokenOf(await signedIn('membre@fil.test', 'fil-membre-2026'));
    expect(await ai(token, compat)).toMatchObject({ status: 403, json: { ok: false, error: { code: 'plan_required' } } });
    expect(await ai(token, photos)).toMatchObject({ status: 403, json: { error: { code: 'plan_required' } } });
    expect(await ai(token, decode)).toMatchObject({ status: 200, json: { ok: true } });
  });

  it('VIP: everything answered', async () => {
    await set({ plan: 'vip' });
    const token = await tokenOf(await signedIn('membre@fil.test', 'fil-membre-2026'));
    for (const body of [compat, photos, decode]) expect((await ai(token, body)).status).toBe(200);
  });

  it('free: 2 requests in all, then the trial is over (refusals don’t count)', async () => {
    await set({ plan: 'free', aiUsed: 1 });
    const c = await signedIn('membre@fil.test', 'fil-membre-2026');
    const token = await tokenOf(c);
    expect(await ai(token, compat)).toMatchObject({ status: 403, json: { error: { code: 'plan_required' } } });
    expect((await ai(token, decode)).status).toBe(200);
    expect(await ai(token, decode)).toMatchObject({ status: 429, json: { error: { code: 'trial_over' } } });
    const { data } = await c.from('ai_usage').select('day, count');
    expect((data as { count: number }[]).reduce((s, r) => s + r.count, 0)).toBe(2);
  });

  it('a paid plan’s daily quota, then quota_exceeded', async () => {
    await set({ plan: 'plus', aiUsed: 50 });
    const token = await tokenOf(await signedIn('membre@fil.test', 'fil-membre-2026'));
    expect(await ai(token, decode)).toMatchObject({ status: 429, json: { error: { code: 'quota_exceeded' } } });
  });

  it('the admin has no limit; signed out (the tour build) everything stays open', async () => {
    const token = await tokenOf(await signedIn('admin@fil.test', 'fil-admin-2026'));
    expect((await ai(token, photos)).status).toBe(200);
    expect((await ai(null, photos)).status).toBe(200);
  });
});

describe('referrals, credits, polls and the keyboard, for the phone tour', () => {
  const set = (body: object) => fetch(`${BASE}/__mock/set`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'membre@fil.test', ...body }) });
  const tokenOf = async (c: SupabaseClient) => (await c.auth.getSession()).data.session!.access_token;
  const decode = { task: 'decode', message: 'haha on verra', person: { name: 'Maya', stage: 'talking', channel: 'Hinge', memories: [], notes: '' } };

  it('a new account enters a friend’s code once: both get 3 credits', async () => {
    const member = await signedIn('membre@fil.test', 'fil-membre-2026');
    const { data: mine } = await member.rpc('my_referral');
    expect(mine).toEqual([{ code: 'CAMI23', invited: 0, credits: 0, can_claim: false }]);
    // An old account can no longer enter a code.
    expect((await member.rpc('claim_referral', { p_code: 'CAMI23' })).data).toBe('too_late');

    const fresh = client();
    const { error } = await fresh.auth.signUp({ email: 'nouveau@fil.test', password: 'nouveau-2026' });
    expect(error).toBeNull();
    expect((await fresh.rpc('claim_referral', { p_code: 'NOPE99' })).data).toBe('not_found');
    const { data: own } = await fresh.rpc('my_referral');
    expect((await fresh.rpc('claim_referral', { p_code: (own as { code: string }[])[0]!.code })).data).toBe('own');
    expect((await fresh.rpc('claim_referral', { p_code: 'cami-23' })).data).toBe('ok');
    expect((await fresh.rpc('claim_referral', { p_code: 'CAMI23' })).data).toBe('already');
    expect(((await fresh.rpc('my_referral')).data as { credits: number }[])[0]!.credits).toBe(3);
    expect((await member.rpc('my_referral')).data).toEqual([{ code: 'CAMI23', invited: 1, credits: 3, can_claim: false }]);
    const { data: row } = await fresh.from('profiles').select('ai_credits').maybeSingle();
    expect(row).toEqual({ ai_credits: 3 });
  });

  it('a credit pays for a request once the plan’s are used up', async () => {
    await set({ plan: 'free', aiUsed: 2, credits: 1 });
    const token = await tokenOf(await signedIn('membre@fil.test', 'fil-membre-2026'));
    const ai = () => fetch(`${BASE}/api/ai`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(decode) });
    expect((await ai()).status).toBe(200);
    const res = await ai();
    expect(res.status).toBe(429);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('trial_over');
  });

  it('a poll: created signed in, read and voted on signed out, deleted by its owner only', async () => {
    const member = await signedIn('membre@fil.test', 'fil-membre-2026');
    const { data: id } = await member.rpc('create_poll', { p_ciphertext: 'c', p_nonce: 'n', p_options: 3 });
    expect(typeof id).toBe('string');
    const anon = client();
    const { data: poll } = await anon.rpc('get_poll', { p_id: id });
    expect(poll).toMatchObject({ ciphertext: 'c', nonce: 'n', options: 3, open: true, counts: [0, 0, 0] });
    await anon.rpc('vote_poll', { p_id: id, p_voter: 'voter-a-123456789', p_choice: 1 });
    const { data: after } = await anon.rpc('vote_poll', { p_id: id, p_voter: 'voter-b-123456789', p_choice: 1 });
    expect((after as { counts: number[] }).counts).toEqual([0, 2, 0]);
    // A vote changed, not added.
    const { data: changed } = await anon.rpc('vote_poll', { p_id: id, p_voter: 'voter-a-123456789', p_choice: 2 });
    expect((changed as { counts: number[] }).counts).toEqual([0, 1, 1]);
    expect((await anon.rpc('vote_poll', { p_id: id, p_voter: 'x-123456789012', p_choice: 7 })).error).not.toBeNull();
    expect((await anon.rpc('delete_poll', { p_id: id })).data).toBe(false);
    expect((await member.rpc('delete_poll', { p_id: id })).data).toBe(true);
    expect((await anon.rpc('get_poll', { p_id: id })).data).toBeNull();
    expect((await anon.rpc('vote_poll', { p_id: id, p_voter: 'voter-a-123456789', p_choice: 0 })).error?.code).toBe('P0002');
    expect((await anon.rpc('create_poll', { p_ciphertext: 'c', p_nonce: 'n', p_options: 2 })).error).not.toBeNull();
  });

  it('the keyboard: a key from the signed-in app, replies only, off once revoked', async () => {
    const token = await tokenOf(await signedIn('membre@fil.test', 'fil-membre-2026'));
    const { key } = (await (await fetch(`${BASE}/api/keyboard`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })).json()) as { key: string };
    expect(key).toMatch(/^fk_/);
    const kb = (body: object) => fetch(`${BASE}/api/ai`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Fil-Keyboard': key }, body: JSON.stringify(body) });
    const replies = { task: 'replies', transcript: [{ from: 'them', text: 'salut' }], purpose: 'reply' };
    expect((await kb(replies)).status).toBe(200);
    expect((await kb(decode)).status).toBe(400);
    await fetch(`${BASE}/api/keyboard`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    // Another account keeps a key, so the stand-in still checks keys.
    const admin = await tokenOf(await signedIn('admin@fil.test', 'fil-admin-2026'));
    await fetch(`${BASE}/api/keyboard`, { method: 'POST', headers: { Authorization: `Bearer ${admin}` } });
    expect((await kb(replies)).status).toBe(401);
  });
});

it('has two friends’ polls the tour opens by link, sealed with a key the app can read', async () => {
  const key = Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 7 + 3) % 256));
  expect(key.toString('base64url')).toBe('AwoRGB8mLTQ7QklQV15lbHN6gYiPlp2kq7K5wMfO1dw');
  const anon = client();
  const { data: openOne } = await anon.rpc('get_poll', { p_id: 'tour-poll-open' });
  const raw = openOne as { ciphertext: string; nonce: string; open: boolean; counts: number[] };
  expect(raw.open).toBe(true);
  expect(raw.counts).toEqual([1, 0, 1]);
  expect(openPoll(raw.ciphertext, raw.nonce, new Uint8Array(key))?.options[2]).toBe('Un concert ! Tu viens ?');
  const { data: closed } = await anon.rpc('get_poll', { p_id: 'tour-poll-closed' });
  expect((closed as { open: boolean }).open).toBe(false);
  expect((await anon.rpc('vote_poll', { p_id: 'tour-poll-closed', p_voter: 'voter-a-123456789', p_choice: 0 })).error?.code).toBe('55000');
});
