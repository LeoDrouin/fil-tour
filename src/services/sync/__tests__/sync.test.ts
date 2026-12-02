/**
 * The sync protocol against a stand-in for the `backups` table and
 * `sync_push` (same rules as supabase/migrations/0006_sync.sql). "The other
 * device" is played by writing the cloud copy directly, sealed with the code.
 */
import { forgetCode, saveCode, sealBytes } from '../../backup';
import { gzipSync, strToU8 } from 'fflate';
import { usePeopleStore } from '@/state/peopleStore';
import { useDatesStore } from '@/state/datesStore';
import { useProfileStore } from '@/state/profileStore';
import { useHistoryStore } from '@/state/historyStore';
import { useRewardsStore } from '@/state/rewardsStore';
import { useToastStore } from '@/state/toastStore';
import type { SyncDoc } from '../doc';

const CODE = 'K7P2M-9QXR4-T8VNW-3HJC6-ZB5DF';
const OTHER_CODE = 'A7P2M-9QXR4-T8VNW-3HJC6-ZB5DF';

type Row = { rev: number; ciphertext: string; nonce: string; format: number; updated_at: string; size_bytes: number };
const server: { row: Row | null; user: string | null; pushes: number; beforePush: (() => void) | null; hang: boolean } = { row: null, user: 'u1', pushes: 0, beforePush: null, hang: false };

jest.mock('@/services/supabase', () => {
  const select = () => ({ maybeSingle: () => (server.hang ? new Promise(() => undefined) : Promise.resolve({ data: server.row ? { ...server.row } : null, error: null })) });
  return {
    supabase: {
      auth: {
        getSession: () => Promise.resolve({ data: { session: server.user ? { user: { id: server.user } } : null } }),
        getUser: () => Promise.resolve({ data: { user: server.user ? { id: server.user } : null } }),
      },
      from: () => ({
        select,
        delete: () => ({
          eq: () => {
            server.row = null;
            return Promise.resolve({ error: null });
          },
        }),
      }),
      rpc: (_fn: string, a: { p_base_rev: number; p_ciphertext: string; p_nonce: string; p_size: number; p_format: number }) => {
        server.beforePush?.();
        server.beforePush = null;
        server.pushes++;
        const row = server.row;
        const base = a.p_base_rev;
        if (base > 0 ? !row || row.rev !== base : base === 0 && row && row.rev !== 0) return Promise.resolve({ data: -1, error: null });
        const rev = (row?.rev ?? 0) + 1;
        server.row = { rev, ciphertext: a.p_ciphertext, nonce: a.p_nonce, format: a.p_format, size_bytes: a.p_size, updated_at: new Date().toISOString() };
        return Promise.resolve({ data: rev, error: null });
      },
    },
  };
});

// jest.mock calls are hoisted above every import, so these get the stand-in too.
// eslint-disable-next-line import/first
import { joinWithCode, openDoc, startSync, syncNow, setWipeHandler, useSyncStatus, forgetSyncState } from '../sync';
// eslint-disable-next-line import/first
import { resetLocalData } from '@/state/actions';

function cloud(code = CODE): SyncDoc {
  const doc = openDoc(server.row!, code);
  if (!doc) throw new Error('cloud copy does not open');
  return doc;
}

/** Another device writes the cloud copy. */
function otherDeviceWrites(change: (doc: SyncDoc) => SyncDoc, code = CODE): void {
  const next = change(cloud(code));
  const { ciphertext, nonce } = sealBytes(gzipSync(strToU8(JSON.stringify({ format: 2, doc: next }))), code);
  server.row = { ...server.row!, rev: server.row!.rev + 1, ciphertext, nonce, format: 2, updated_at: new Date().toISOString() };
}

const person = (id: string, name: string, extra: Partial<SyncDoc['people'][number]> = {}): SyncDoc['people'][number] => ({
  id,
  name,
  source: 'hinge',
  channel: 'hinge',
  archived: false,
  notes: '',
  messages: [],
  memories: [],
  events: [],
  hue: 10,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  ...extra,
});

beforeEach(async () => {
  server.row = null;
  server.user = 'u1';
  server.pushes = 0;
  server.beforePush = null;
  server.hang = false;
  usePeopleStore.getState().reset();
  useDatesStore.getState().reset();
  useHistoryStore.getState().reset();
  useRewardsStore.getState().reset();
  useProfileStore.getState().reset();
  useProfileStore.getState().update({ accountId: 'u1', name: 'Leo' });
  await forgetCode();
  await forgetSyncState();
});

it('turning sync on sends this device’s data, sealed', async () => {
  usePeopleStore.getState().addPerson({ name: 'Maya', source: 'hinge' });
  const res = await startSync(CODE);
  expect(res.ok).toBe(true);
  expect(server.row!.rev).toBe(1);
  expect(server.row!.ciphertext).not.toContain('Maya');
  expect(cloud().people.map((p) => p.name)).toEqual(['Maya']);
  expect(openDoc(server.row!, OTHER_CODE)).toBeNull();
});

it('brings in what another device added and keeps what was added here', async () => {
  usePeopleStore.getState().addPerson({ name: 'Maya', source: 'hinge' });
  await startSync(CODE);
  otherDeviceWrites((d) => ({ ...d, people: [person('p-ines', 'Inès'), ...d.people] }));
  usePeopleStore.getState().addPerson({ name: 'Tom', source: 'tinder' });

  const res = await syncNow();
  expect(res.ok).toBe(true);
  const here = usePeopleStore.getState().people.map((p) => p.name).sort();
  expect(here).toEqual(['Inès', 'Maya', 'Tom']);
  expect(cloud().people.map((p) => p.name).sort()).toEqual(['Inès', 'Maya', 'Tom']);
});

it('messages added to the same person on both devices are all kept', async () => {
  const id = usePeopleStore.getState().addPerson({ name: 'Maya', source: 'hinge' });
  await startSync(CODE);
  otherDeviceWrites((d) => ({
    ...d,
    people: d.people.map((p) => ({ ...p, updatedAt: '2030-01-01T00:00:00.000Z', messages: [...p.messages, { id: 'm-remote', from: 'them', text: 'Salut !', at: '2026-12-01T12:00:00.000Z', timeKnown: true, source: 'manual' }] })),
  }));
  usePeopleStore.getState().addMessages(id, [{ id: 'm-local', from: 'me', text: 'Coucou', at: '2026-12-01T11:00:00.000Z', timeKnown: true, source: 'manual' }]);
  await syncNow();
  const texts = usePeopleStore.getState().people[0]!.messages.map((m) => m.text);
  expect(texts).toEqual(['Coucou', 'Salut !']);
});

it('a person deleted on another device goes here too, with their dates', async () => {
  const id = usePeopleStore.getState().addPerson({ name: 'Maya', source: 'hinge' });
  useDatesStore.getState().addDate({ personId: id, at: '2026-12-10T19:00:00.000Z', activity: 'Verre', place: '', notes: '' });
  await startSync(CODE);
  otherDeviceWrites((d) => ({ ...d, people: [], dates: [] }));
  await syncNow();
  expect(usePeopleStore.getState().people).toEqual([]);
  expect(useDatesStore.getState().dates).toEqual([]);
});

it('if another device sends first, merges again and retries instead of overwriting', async () => {
  usePeopleStore.getState().addPerson({ name: 'Maya', source: 'hinge' });
  await startSync(CODE);
  usePeopleStore.getState().addPerson({ name: 'Tom', source: 'tinder' });
  // Right before this device's push, the other device pushes a change.
  server.beforePush = () => otherDeviceWrites((d) => ({ ...d, people: [person('p-ines', 'Inès'), ...d.people] }));
  const res = await syncNow();
  expect(res.ok).toBe(true);
  expect(cloud().people.map((p) => p.name).sort()).toEqual(['Inès', 'Maya', 'Tom']);
  expect(usePeopleStore.getState().people.map((p) => p.name).sort()).toEqual(['Inès', 'Maya', 'Tom']);
});

it('does nothing (sends nothing) when nothing changed anywhere', async () => {
  usePeopleStore.getState().addPerson({ name: 'Maya', source: 'hinge' });
  await startSync(CODE);
  const pushes = server.pushes;
  expect((await syncNow()).ok).toBe(true);
  expect((await syncNow()).ok).toBe(true);
  expect(server.pushes).toBe(pushes);
});

it('a new device joins with the code: the account’s data arrives, its own is kept', async () => {
  // The account's data, from the phone.
  usePeopleStore.getState().addPerson({ name: 'Maya', source: 'hinge' });
  useProfileStore.getState().update({ objective: 'casual', onboardedAt: '2026-11-01T10:00:00.000Z' });
  await startSync(CODE);
  // A computer that started on its own meanwhile.
  resetLocalData({ keepIntro: true });
  await new Promise((r) => setTimeout(r, 0));
  useProfileStore.getState().update({ accountId: 'u1', objective: 'relationship' });
  usePeopleStore.getState().addPerson({ name: 'Tom', source: 'tinder' });

  expect((await joinWithCode('k7p2m 9qxr4 t8vnw 3hjc6 zb5df')).ok).toBe(true);
  expect(usePeopleStore.getState().people.map((p) => p.name).sort()).toEqual(['Maya', 'Tom']);
  // Where both had something different, the account's (older) data wins.
  expect(useProfileStore.getState().profile.objective).toBe('casual');
  expect(useProfileStore.getState().profile.onboardedAt).toBe('2026-11-01T10:00:00.000Z');
  expect(cloud().people.map((p) => p.name).sort()).toEqual(['Maya', 'Tom']);
});

it('a wrong code is refused and not kept', async () => {
  await startSync(CODE);
  await forgetCode();
  const res = await joinWithCode(OTHER_CODE);
  expect(res).toEqual({ ok: false, reason: 'wrong_code' });
  // Nothing else to sync with: the code wasn't saved.
  expect(await syncNow()).toEqual({ ok: false, reason: 'no_code' });
});

it('a code changed on another device stops the sync here and says so', async () => {
  await startSync(CODE);
  otherDeviceWrites((d) => d, CODE);
  // The other device made a new code: the copy no longer opens with this one.
  const doc = cloud();
  const { ciphertext, nonce } = sealBytes(gzipSync(strToU8(JSON.stringify({ format: 2, doc }))), OTHER_CODE);
  server.row = { ...server.row!, rev: server.row!.rev + 1, ciphertext, nonce };
  expect(await syncNow()).toEqual({ ok: false, reason: 'wrong_code' });
  expect(useSyncStatus.getState().reason).toBe('wrong_code');
});

it('when everything was deleted from another device, deletes it here too', async () => {
  const wiped = jest.fn(async () => {
    resetLocalData({ keepIntro: true });
  });
  setWipeHandler(wiped);
  usePeopleStore.getState().addPerson({ name: 'Maya', source: 'hinge' });
  await startSync(CODE);
  server.row = null;
  expect(await syncNow()).toEqual({ ok: false, reason: 'wiped' });
  expect(wiped).toHaveBeenCalled();
  expect(usePeopleStore.getState().people).toEqual([]);
  setWipeHandler(null);
});

it('never sends a previous account’s data to the account just signed in', async () => {
  usePeopleStore.getState().addPerson({ name: 'Maya', source: 'hinge' });
  await saveCode(CODE);
  // Signed in as someone else; this device's data still says u1 until it is cleared.
  server.user = 'u2';
  expect(await syncNow()).toEqual({ ok: false, reason: 'signed_out' });
  expect(server.row).toBeNull();
});

it('reads a backup made before sync existed (format 1) and upgrades it', async () => {
  const stores = {
    'fil.people.v2': JSON.stringify({ state: { people: [person('p-old', 'Léa')] }, version: 1 }),
    'fil.profile.v2': JSON.stringify({ state: { profile: { ...useProfileStore.getState().profile, name: 'Leo', objective: 'open' } }, version: 1 }),
  };
  const { seal } = jest.requireActual<typeof import('../../backup')>('../../backup');
  const { ciphertext, nonce } = seal(JSON.stringify({ format: 1, at: '2026-11-01T00:00:00.000Z', stores }), CODE);
  server.row = { rev: 0, ciphertext, nonce, format: 1, size_bytes: ciphertext.length, updated_at: '2026-11-01T00:00:00.000Z' };
  expect((await joinWithCode(CODE)).ok).toBe(true);
  expect(usePeopleStore.getState().people.map((p) => p.name)).toEqual(['Léa']);
  expect(useProfileStore.getState().profile.objective).toBe('open');
  expect(server.row!.format).toBe(2);
  expect(server.row!.rev).toBe(1);
});

it('keeps this device’s notification permission and owner out of the shared copy', async () => {
  useProfileStore.getState().updateNotifications({ enabled: true });
  await startSync(CODE);
  const doc = cloud();
  expect('enabled' in doc.profile.notifications).toBe(false);
  expect(doc.profile.accountId).toBeUndefined();
  otherDeviceWrites((d) => ({ ...d, profile: { ...d.profile, name: 'Léo' } }));
  await syncNow();
  expect(useProfileStore.getState().profile.notifications.enabled).toBe(true);
  expect(useProfileStore.getState().profile.accountId).toBe('u1');
  expect(useProfileStore.getState().profile.name).toBe('Léo');
});

it('no toast leaks from a quiet sync', async () => {
  useToastStore.getState().dismiss();
  await startSync(CODE);
  await syncNow();
  expect(useToastStore.getState().current).toBeNull();
});

it('a request that never answers does not hold sync up for good', async () => {
  await startSync(CODE);
  server.hang = true;
  jest.useFakeTimers();
  try {
    const stuck = syncNow();
    await jest.advanceTimersByTimeAsync(46_000);
    expect(await stuck).toEqual({ ok: false, reason: 'network' });
    expect(useSyncStatus.getState().state).toBe('error');
  } finally {
    jest.useRealTimers();
  }
  // The connection is back: the next sync goes through.
  server.hang = false;
  usePeopleStore.getState().addPerson({ name: 'Après', source: 'hinge' });
  expect((await syncNow()).ok).toBe(true);
  expect(cloud().people.map((p) => p.name)).toContain('Après');
});
