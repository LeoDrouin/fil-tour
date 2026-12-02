/**
 * Sync between devices, live, against the real Supabase project
 * (supabase/migrations/0006_sync.sql): one sealed copy per account, sent
 * only from the revision a device started from; a forced replace (new code);
 * nobody reads or writes another account's copy; deleting it. Claude is
 * never called, so this costs nothing. Two throwaway accounts are created and
 * deleted, whatever happens.
 *
 * Run on purpose only: npm run test:sync-live
 */
import fs from 'fs';
import path from 'path';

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

jest.setTimeout(120000);

interface Account {
  id: string;
  token: string;
}

async function createAccount(tag: string): Promise<Account> {
  const email = `fil-sync-${tag}-${Date.now()}@example.com`;
  const password = `Pw-${Math.random().toString(36).slice(2)}-x9`;
  const created = (await (await fetch(`${URL_}/auth/v1/admin/users`, { method: 'POST', headers: service, body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { username: tag } }) })).json()) as { id: string };
  const res = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: PUB!, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const { access_token } = (await res.json()) as { access_token: string };
  expect(created.id).toBeTruthy();
  expect(access_token).toBeTruthy();
  return { id: created.id, token: access_token };
}

const asUser = (a: Account) => ({ apikey: PUB!, Authorization: `Bearer ${a.token}`, 'Content-Type': 'application/json' });

async function push(a: Account, baseRev: number, ciphertext: string): Promise<{ status: number; rev: number }> {
  const res = await fetch(`${URL_}/rest/v1/rpc/sync_push`, {
    method: 'POST',
    headers: asUser(a),
    body: JSON.stringify({ p_base_rev: baseRev, p_ciphertext: ciphertext, p_nonce: 'nonce', p_size: ciphertext.length, p_format: 2 }),
  });
  return { status: res.status, rev: Number(await res.text()) };
}

async function read(a: Account): Promise<{ rev: number; ciphertext: string }[]> {
  const res = await fetch(`${URL_}/rest/v1/backups?select=rev,ciphertext`, { headers: asUser(a) });
  return (await res.json()) as { rev: number; ciphertext: string }[];
}

describeLive('sync, live', () => {
  const made: Account[] = [];
  afterAll(async () => {
    for (const a of made) await fetch(`${URL_}/auth/v1/admin/users/${a.id}`, { method: 'DELETE', headers: service });
  });

  it('keeps one sealed copy, sent only from the revision a device started from', async () => {
    const a = await createAccount('dev-a');
    const b = await createAccount('dev-b');
    made.push(a, b);
    expect(await read(a)).toEqual([]);

    // First copy: from revision 0.
    expect(await push(a, 0, 'v1')).toEqual({ status: 200, rev: 1 });
    // A second device that also thought there was nothing: refused, it must merge first.
    expect((await push(a, 0, 'other')).rev).toBe(-1);
    // From the right revision: accepted, one more.
    expect((await push(a, 1, 'v2')).rev).toBe(2);
    // From an old one: refused, nothing changes.
    expect((await push(a, 1, 'stale')).rev).toBe(-1);
    expect(await read(a)).toEqual([{ rev: 2, ciphertext: 'v2' }]);

    // A new code: replaces whatever is there, the revision still goes up.
    expect((await push(a, -1, 'new-code')).rev).toBe(3);
    expect(await read(a)).toEqual([{ rev: 3, ciphertext: 'new-code' }]);

    // Another account sees nothing of it, and can't write it.
    expect(await read(b)).toEqual([]);
    expect((await push(b, 3, 'intruder')).rev).toBe(-1);
    expect(await read(a)).toEqual([{ rev: 3, ciphertext: 'new-code' }]);

    // Not signed in: refused.
    const anon = await fetch(`${URL_}/rest/v1/rpc/sync_push`, { method: 'POST', headers: { apikey: PUB!, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_base_rev: 0, p_ciphertext: 'x', p_nonce: 'n', p_size: 1, p_format: 2 }) });
    expect(anon.status).toBeGreaterThanOrEqual(400);

    // Deleted ("delete all my data"): a device that had synced is refused (it then wipes itself).
    const del = await fetch(`${URL_}/rest/v1/backups?user_id=eq.${a.id}`, { method: 'DELETE', headers: asUser(a) });
    expect(del.status).toBeLessThan(300);
    expect(await read(a)).toEqual([]);
    expect((await push(a, 3, 'late')).rev).toBe(-1);
    expect(await read(a)).toEqual([]);
  });

  it('upgrades a backup made before sync (revision 0) once', async () => {
    const a = await createAccount('old');
    made.push(a);
    const old = await fetch(`${URL_}/rest/v1/backups`, { method: 'POST', headers: asUser(a), body: JSON.stringify({ user_id: a.id, ciphertext: 'v1-backup', nonce: 'n', format: 1, size_bytes: 9 }) });
    expect(old.status).toBeLessThan(300);
    expect(await read(a)).toEqual([{ rev: 0, ciphertext: 'v1-backup' }]);
    expect((await push(a, 0, 'merged')).rev).toBe(1);
    expect((await push(a, 0, 'again')).rev).toBe(-1);
  });
});
