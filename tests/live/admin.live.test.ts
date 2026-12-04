/**
 * The admin space, live, against the real Supabase project: the admin_*
 * functions, who may call them, the activity signal, the AI figures, given
 * plans with an end date, the AI bonus, suspension and deletion. Claude is
 * never called, so this costs nothing. Two throwaway accounts are created and
 * deleted; the real admin account (if any) is set aside during the run and
 * restored at the end, whatever happens.
 *
 * Run on purpose only: npm run test:admin-live
 */
import fs from 'fs';
import path from 'path';
import { OverviewSchema, UserDetailSchema, UserListSchema } from '@/domain/admin';
import { PLAN_INFO } from '@/domain/plans';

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
const service = { apikey: SECRET ?? '', Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' };

jest.setTimeout(180000);

interface Account {
  id: string;
  email: string;
  password: string;
  token: string;
}

async function signIn(email: string, password: string): Promise<{ status: number; token: string; code?: string }> {
  const res = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: PUB!, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const body = (await res.json()) as { access_token?: string; error_code?: string; code?: string };
  return { status: res.status, token: body.access_token ?? '', code: body.error_code ?? body.code };
}

async function createAccount(tag: string): Promise<Account> {
  const email = `fil-admin-${tag}-${Date.now()}@example.com`;
  const password = `Pw-${Math.random().toString(36).slice(2)}-x9`;
  const created = (await (await fetch(`${URL_}/auth/v1/admin/users`, { method: 'POST', headers: service, body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { username: tag } }) })).json()) as { id: string };
  const { token } = await signIn(email, password);
  expect(created.id).toBeTruthy();
  expect(token).toBeTruthy();
  return { id: created.id, email, password, token };
}

/** Calls a database function as a signed-in account (or with the server key). */
async function rpc(fn: string, args: Record<string, unknown>, token: string | 'service'): Promise<{ status: number; data: unknown; code?: string }> {
  const headers = token === 'service' ? service : { apikey: PUB!, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const res = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args) });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : null;
  return { status: res.status, data, code: (data as { code?: string } | null)?.code };
}

async function patchProfile(id: string, patch: Record<string, unknown>): Promise<void> {
  const res = await fetch(`${URL_}/rest/v1/profiles?id=eq.${id}`, { method: 'PATCH', headers: service, body: JSON.stringify(patch) });
  expect(res.status).toBeLessThan(300);
}

async function quota(id: string): Promise<{ allowed: boolean; used: number; quota: number; plan: string; blocked: boolean }> {
  const res = await rpc('consume_ai_quota', { p_user: id, p_free_total: PLAN_INFO.free.ai, p_plus: PLAN_INFO.plus.ai, p_gold: PLAN_INFO.gold.ai, p_vip: PLAN_INFO.vip.ai }, 'service');
  expect(res.status).toBe(200);
  return (res.data as never[])[0]!;
}

describeLive('Admin — live', () => {
  let admin: Account;
  let user: Account;
  let realAdmin: string | null = null;

  beforeAll(async () => {
    const rows = (await (await fetch(`${URL_}/rest/v1/profiles?select=id&is_admin=eq.true`, { headers: service })).json()) as { id: string }[];
    realAdmin = rows[0]?.id ?? null;
    if (realAdmin) await patchProfile(realAdmin, { is_admin: false });
    admin = await createAccount('boss');
    user = await createAccount('member');
    await patchProfile(admin.id, { is_admin: true });
  });

  afterAll(async () => {
    for (const a of [admin, user]) {
      if (a?.id) await fetch(`${URL_}/auth/v1/admin/users/${a.id}`, { method: 'DELETE', headers: service });
    }
    // The admin's change history outlives deleted accounts by design: remove what this test wrote.
    for (const a of [admin, user]) {
      if (a?.email) await fetch(`${URL_}/rest/v1/admin_log?target_email=eq.${encodeURIComponent(a.email)}`, { method: 'DELETE', headers: service });
    }
    if (realAdmin) await patchProfile(realAdmin, { is_admin: true });
    const rows = (await (await fetch(`${URL_}/rest/v1/profiles?select=id&is_admin=eq.true`, { headers: service })).json()) as { id: string }[];
    expect(rows.map((r) => r.id)).toEqual(realAdmin ? [realAdmin] : []);
  });

  describe('a regular account', () => {
    it('can’t call any admin function', async () => {
      for (const [fn, args] of [
        ['admin_overview', { p_days: 30 }],
        ['admin_users', {}],
        ['admin_user', { p_id: admin.id }],
        ['admin_update_user', { p_id: user.id, p_changes: { plan: 'vip' } }],
        ['admin_delete_user', { p_id: admin.id }],
      ] as const) {
        const res = await rpc(fn, args, user.token);
        expect([fn, res.code]).toEqual([fn, '42501']);
      }
    });

    it('can’t make itself admin, give itself a plan, a bonus, or a fake "last seen"', async () => {
      for (const patch of [{ is_admin: true }, { plan: 'vip' }, { plan_until: null }, { ai_bonus: 100 }, { last_seen_at: new Date().toISOString() }, { stats: {} }]) {
        const res = await fetch(`${URL_}/rest/v1/profiles?id=eq.${user.id}`, { method: 'PATCH', headers: { apikey: PUB!, Authorization: `Bearer ${user.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
        expect(res.status).toBeGreaterThanOrEqual(400);
      }
      const me = (await (await fetch(`${URL_}/rest/v1/profiles?select=is_admin,plan,ai_bonus&id=eq.${user.id}`, { headers: service })).json()) as { is_admin: boolean; plan: string; ai_bonus: number }[];
      expect(me[0]).toEqual({ is_admin: false, plan: 'free', ai_bonus: 0 });
    });

    it('can’t read the admin’s tables', async () => {
      for (const table of ['activity_days', 'ai_task_days', 'admin_notes', 'admin_log']) {
        const res = await fetch(`${URL_}/rest/v1/${table}?select=*`, { headers: { apikey: PUB!, Authorization: `Bearer ${user.token}` } });
        const rows = res.ok ? ((await res.json()) as unknown[]) : [];
        expect([table, rows]).toEqual([table, []]);
      }
    });

    it('can’t record AI calls (server only)', async () => {
      const res = await rpc('record_ai_call', { p_user: user.id, p_task: 'replies', p_ok: true, p_input: 1, p_output: 1, p_cache_read: 0, p_cache_write: 0 }, user.token);
      expect(res.status).toBeGreaterThanOrEqual(400);
    });
  });

  describe('the activity signal', () => {
    it('counts an opening, ignores a second signal within 40 s, and keeps the counts sent', async () => {
      const stats = { people: 3, archived: 1, messages: 42, memories: 5, dates: 2, upcoming: 1, debriefs: 1, badges: 4, saved: 2, askTurns: 6, objective: 'relationship', apps: ['hinge', 'tinder'], notifications: true };
      expect((await rpc('touch_activity', { p_open: true, p_platform: 'android', p_version: '2.0.0', p_language: 'fr', p_stats: stats }, user.token)).status).toBeLessThan(300);
      expect((await rpc('touch_activity', { p_open: false, p_platform: 'android', p_version: '2.0.0', p_language: 'fr', p_stats: stats }, user.token)).status).toBeLessThan(300);
      const detail = UserDetailSchema.parse((await rpc('admin_user', { p_id: user.id }, admin.token)).data);
      expect(detail.platform).toBe('android');
      expect(detail.language).toBe('fr');
      expect(detail.appVersion).toBe('2.0.0');
      expect(detail.stats.people).toBe(3);
      expect(detail.stats.apps).toEqual(['hinge', 'tinder']);
      expect(detail.opensTotal).toBe(1);
      expect(detail.minutesTotal).toBe(0);
      expect(detail.activeDays).toBe(1);
    });

    it('drops junk without breaking the dashboard', async () => {
      await patchProfile(user.id, { last_seen_at: new Date(Date.now() - 60_000).toISOString() });
      const junk = { people: 'lots', messages: -5, dates: 1e30, apps: 'tinder', objective: 42 };
      expect((await rpc('touch_activity', { p_open: false, p_platform: 'toaster', p_version: 'x'.repeat(200), p_language: 'de', p_stats: junk }, user.token)).status).toBeLessThan(300);
      const res = await rpc('admin_overview', { p_days: 30 }, admin.token);
      expect(res.status).toBe(200);
      expect(OverviewSchema.safeParse(res.data).success).toBe(true);
      const detail = UserDetailSchema.parse((await rpc('admin_user', { p_id: user.id }, admin.token)).data);
      expect(detail.platform).toBe('android'); // unknown platform ignored
      expect(detail.language).toBe('fr');
      expect(detail.appVersion).toHaveLength(20);
      expect(detail.minutesTotal).toBe(1);
      // Put sane counts back for the next checks.
      await rpc('touch_activity', { p_open: true, p_platform: 'android', p_version: '2.0.0', p_language: 'fr', p_stats: { people: 3, messages: 42 } }, user.token);
    });
  });

  describe('the dashboard', () => {
    it('shows the period, counts the user, leaves the admin out, and sees them online', async () => {
      await rpc('record_ai_call', { p_user: user.id, p_task: 'replies', p_ok: true, p_input: 1000, p_output: 500, p_cache_read: 2000, p_cache_write: 0 }, 'service');
      await rpc('record_ai_call', { p_user: user.id, p_task: 'replies', p_ok: false, p_input: 10, p_output: 0, p_cache_read: 0, p_cache_write: 0 }, 'service');
      await rpc('record_ai_call', { p_user: admin.id, p_task: 'ask', p_ok: true, p_input: 1, p_output: 1, p_cache_read: 0, p_cache_write: 0 }, 'service');
      const res = await rpc('admin_overview', { p_days: 7 }, admin.token);
      expect(res.status).toBe(200);
      const o = OverviewSchema.parse(res.data);
      expect(o.days).toBe(7);
      expect(o.series).toHaveLength(7);
      expect(o.totals.online).toBeGreaterThanOrEqual(1);
      expect(o.totals.newToday).toBeGreaterThanOrEqual(1);
      const replies = o.tasks.find((t) => t.task === 'replies');
      expect(replies).toBeDefined();
      expect(replies!.calls).toBeGreaterThanOrEqual(2);
      expect(replies!.failures).toBeGreaterThanOrEqual(1);
      // The admin's own "ask" isn't counted (unless real users used it).
      expect(o.top.some((u) => u.id === admin.id)).toBe(false);
      expect(o.top.some((u) => u.id === user.id)).toBe(true);
      expect(o.series[o.series.length - 1]!.active).toBeGreaterThanOrEqual(1);
    });

    it('finds the user by email, username and ID, with filters', async () => {
      for (const q of [user.email, 'member', user.id]) {
        const list = UserListSchema.parse((await rpc('admin_users', { p_search: q }, admin.token)).data);
        expect(list.users.some((u) => u.id === user.id)).toBe(true);
      }
      const online = UserListSchema.parse((await rpc('admin_users', { p_search: user.email, p_filter: 'online' }, admin.token)).data);
      expect(online.total).toBe(1);
      const vip = UserListSchema.parse((await rpc('admin_users', { p_search: user.email, p_filter: 'vip' }, admin.token)).data);
      expect(vip.total).toBe(0);
      const row = UserListSchema.parse((await rpc('admin_users', { p_search: user.email, p_sort: 'ai' }, admin.token)).data).users[0]!;
      expect(row.ai30).toBeGreaterThanOrEqual(2);
      expect(row.people).toBe(3);
    });
  });

  describe('changing an account', () => {
    it('gives Gold for a week: the AI gets Gold’s quota, the change is logged', async () => {
      const until = new Date(Date.now() + 7 * 86_400_000).toISOString();
      const res = await rpc('admin_update_user', { p_id: user.id, p_changes: { plan: 'gold', planUntil: until } }, admin.token);
      expect(res.status).toBe(200);
      const u = UserDetailSchema.parse(res.data);
      expect(u.plan).toBe('gold');
      expect(Date.parse(u.planUntil!)).toBeCloseTo(Date.parse(until), -4);
      expect(u.log[0]?.action).toBe('plan');
      const q = await quota(user.id);
      expect(q.plan).toBe('gold');
      expect(q.quota).toBe(PLAN_INFO.gold.ai);
    });

    it('ends a given plan on its date: back to free, everywhere', async () => {
      await patchProfile(user.id, { plan_until: new Date(Date.now() - 60_000).toISOString() });
      const u = UserDetailSchema.parse((await rpc('admin_user', { p_id: user.id }, admin.token)).data);
      expect(u.plan).toBe('free');
      expect(u.basePlan).toBe('gold');
      expect((await quota(user.id)).plan).toBe('free');
      const freeList = UserListSchema.parse((await rpc('admin_users', { p_search: user.email, p_filter: 'free' }, admin.token)).data);
      expect(freeList.total).toBe(1);
    });

    it('refuses an end date in the past, an unknown plan, a bonus out of range, a bad username', async () => {
      for (const changes of [{ plan: 'gold', planUntil: new Date(Date.now() - 86_400_000).toISOString() }, { plan: 'platinum' }, { aiBonus: -1 }, { aiBonus: 20000 }, { username: 'x' }]) {
        const res = await rpc('admin_update_user', { p_id: user.id, p_changes: changes }, admin.token);
        expect([JSON.stringify(changes), res.code]).toEqual([JSON.stringify(changes), '22023']);
      }
    });

    it('adds a daily AI bonus on top of the plan, and resets today’s count', async () => {
      await rpc('admin_update_user', { p_id: user.id, p_changes: { plan: 'plus', planUntil: null, aiBonus: 25 } }, admin.token);
      const q = await quota(user.id);
      expect(q.quota).toBe(PLAN_INFO.plus.ai + 25);
      expect(q.used).toBeGreaterThanOrEqual(1);
      const reset = UserDetailSchema.parse((await rpc('admin_update_user', { p_id: user.id, p_changes: { resetToday: true } }, admin.token)).data);
      expect(reset.aiToday).toBe(0);
      expect(reset.aiBonus).toBe(25);
    });

    it('on the free plan, a bonus adds to the trial (in all), and resetting today gives that day back', async () => {
      await rpc('admin_update_user', { p_id: user.id, p_changes: { plan: 'free', planUntil: null, aiBonus: 1 } }, admin.token);
      const first = await quota(user.id);
      expect(first).toMatchObject({ allowed: true, plan: 'free', quota: PLAN_INFO.free.ai + 1 });
      // Used up: 2 + 1 in all.
      while ((await quota(user.id)).allowed);
      expect((await quota(user.id)).allowed).toBe(false);
      await rpc('admin_update_user', { p_id: user.id, p_changes: { resetToday: true } }, admin.token);
      expect((await quota(user.id)).allowed).toBe(true);
      await rpc('admin_update_user', { p_id: user.id, p_changes: { aiBonus: 0 } }, admin.token);
    });

    it('renames, and keeps a private note only the admin can read', async () => {
      const u = UserDetailSchema.parse((await rpc('admin_update_user', { p_id: user.id, p_changes: { username: 'Renamed', note: 'Tester friend' } }, admin.token)).data);
      expect(u.username).toBe('Renamed');
      expect(u.note).toBe('Tester friend');
      const mine = (await (await fetch(`${URL_}/rest/v1/profiles?select=username&id=eq.${user.id}`, { headers: { apikey: PUB!, Authorization: `Bearer ${user.token}` } })).json()) as { username: string }[];
      expect(mine[0]?.username).toBe('Renamed');
      const cleared = UserDetailSchema.parse((await rpc('admin_update_user', { p_id: user.id, p_changes: { note: '' } }, admin.token)).data);
      expect(cleared.note).toBeNull();
    });

    it('gives the admin account everything with no AI limit', async () => {
      const q = await quota(admin.id);
      expect(q.plan).toBe('vip');
      expect(q.quota).toBeGreaterThanOrEqual(1_000_000);
    });
  });

  describe('suspending and deleting', () => {
    it('suspends: sign-in refused, AI blocked; reactivating lets them back', async () => {
      const ban = UserDetailSchema.parse((await rpc('admin_update_user', { p_id: user.id, p_changes: { banned: true } }, admin.token)).data);
      expect(ban.banned).toBe(true);
      const refused = await signIn(user.email, user.password);
      expect(refused.status).toBeGreaterThanOrEqual(400);
      expect(refused.code).toBe('user_banned');
      expect((await quota(user.id)).blocked).toBe(true);
      const unban = UserDetailSchema.parse((await rpc('admin_update_user', { p_id: user.id, p_changes: { banned: false } }, admin.token)).data);
      expect(unban.banned).toBe(false);
      const back = await signIn(user.email, user.password);
      expect(back.token).toBeTruthy();
      user.token = back.token;
      expect((await quota(user.id)).blocked).toBe(false);
    });

    it('never suspends or deletes the admin account', async () => {
      expect((await rpc('admin_update_user', { p_id: admin.id, p_changes: { banned: true } }, admin.token)).code).toBe('42501');
      expect((await rpc('admin_delete_user', { p_id: admin.id }, admin.token)).code).toBe('42501');
    });

    it('deletes an account for good, and remembers it in the log', async () => {
      const res = await rpc('admin_delete_user', { p_id: user.id }, admin.token);
      expect(res.data).toBe(true);
      const gone = await rpc('admin_user', { p_id: user.id }, admin.token);
      expect(gone.data).toBeNull();
      expect((await signIn(user.email, user.password)).token).toBe('');
      const log = (await (await fetch(`${URL_}/rest/v1/admin_log?select=action,target_email&target_id=eq.${user.id}&order=at.desc&limit=1`, { headers: service })).json()) as { action: string; target_email: string }[];
      expect(log[0]).toEqual({ action: 'delete', target_email: user.email });
      for (const table of ['activity_days', 'ai_task_days', 'ai_usage']) {
        const rows = (await (await fetch(`${URL_}/rest/v1/${table}?select=user_id&user_id=eq.${user.id}`, { headers: service })).json()) as unknown[];
        expect([table, rows]).toEqual([table, []]);
      }
      user.id = '';
    });
  });
});
