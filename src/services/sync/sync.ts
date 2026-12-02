/**
 * Keeps the user's data the same on all their devices (phone, computer),
 * end-to-end encrypted.
 *
 * The cloud holds one sealed document per account (table `backups`), with a
 * revision number. To sync, a device reads it, merges it with its own data
 * (doc.ts / merge.ts: three-way, against the last version it synced, so
 * changes made on each side are all kept), writes the result back into its
 * stores, and sends it up only if nobody else sent a newer revision meanwhile
 * (`sync_push`, supabase/migrations/0006_sync.sql); otherwise it starts over.
 *
 * The server never sees anything readable: the document is compressed, then
 * sealed with a key derived from the recovery code (backup.ts).
 */
import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';
import { create } from 'zustand';
import { kv } from '@/state/kv';
import { useProfileStore } from '@/state/profileStore';
import { STORE_KEYS } from '@/state/storage';
import { normalizeCode, openBytes, open as openText, savedCode, saveCode, sealBytes } from '../backup';
import { supabase } from '../supabase';
import { applyLocal, docFromV1, emptyDoc, mergeDocs, readLocal, type SyncDoc } from './doc';
import { deepEqual } from './merge';

const FORMAT = 2;
const BASE_KEY = 'fil.sync.base';
const REV_KEY = 'fil.sync.rev';
const AT_KEY = 'fil.sync.at';
/** Longest one sync may take before it's given up (and tried again later). */
export const SYNC_TIMEOUT_MS = 45_000;
/** Same limit as the `backups` table (size_bytes). */
const MAX_BYTES = 10 * 1024 * 1024;

export type SyncFailure = 'not_configured' | 'signed_out' | 'no_code' | 'not_found' | 'wrong_code' | 'network' | 'too_large' | 'wiped';
export type SyncResult = { ok: true; at: string } | { ok: false; reason: SyncFailure };

export interface SyncStatus {
  /** idle: nothing running; syncing: in progress; error: last attempt failed (see reason). */
  state: 'idle' | 'syncing' | 'error';
  reason?: SyncFailure;
  /** Last successful sync on this device. */
  at?: string;
}

export const useSyncStatus = create<SyncStatus>()(() => ({ state: 'idle' }));

/* --------------------------------------------------------------- crypto */

function sealDoc(doc: SyncDoc, code: string): { ciphertext: string; nonce: string } {
  const bytes = gzipSync(strToU8(JSON.stringify({ format: FORMAT, doc })), { level: 6 });
  return sealBytes(bytes, code);
}

/** Null when the code doesn't open it (wrong code, or tampered). */
export function openDoc(row: { ciphertext: string; nonce: string; format: number | null }, code: string): SyncDoc | null {
  if ((row.format ?? 1) < 2) {
    // A backup from before sync: plain JSON of each store.
    const text = openText(row.ciphertext, row.nonce, code);
    if (!text) return null;
    try {
      const parsed = JSON.parse(text) as { stores?: Record<string, string | null> };
      return docFromV1(parsed.stores ?? {}, STORE_KEYS);
    } catch {
      return null;
    }
  }
  const bytes = openBytes(row.ciphertext, row.nonce, code);
  if (!bytes) return null;
  try {
    const parsed = JSON.parse(strFromU8(gunzipSync(bytes))) as { doc?: SyncDoc };
    return parsed.doc ? { ...emptyDoc(), ...parsed.doc } : null;
  } catch {
    return null;
  }
}

/* ----------------------------------------------------- local sync state */

async function readBase(): Promise<{ base: SyncDoc | null; rev: number }> {
  const [raw, rev] = await Promise.all([kv.getItem(BASE_KEY), kv.getItem(REV_KEY)]);
  let base: SyncDoc | null = null;
  try {
    base = raw ? (JSON.parse(raw) as SyncDoc) : null;
  } catch {
    base = null;
  }
  return { base, rev: Number(rev ?? 0) || 0 };
}

async function writeBase(base: SyncDoc, rev: number, at: string): Promise<void> {
  await Promise.all([kv.setItem(BASE_KEY, JSON.stringify(base)), kv.setItem(REV_KEY, String(rev)), kv.setItem(AT_KEY, at)]);
}

/** Forgets what this device last synced (signing out, another account, data deleted). */
export async function forgetSyncState(): Promise<void> {
  await Promise.all([kv.removeItem(BASE_KEY), kv.removeItem(REV_KEY), kv.removeItem(AT_KEY)]);
  useSyncStatus.setState({ state: 'idle', reason: undefined, at: undefined });
}

/** Last successful sync on this device, for the status line. */
export async function lastSyncAt(): Promise<string | null> {
  return kv.getItem(AT_KEY);
}

/* -------------------------------------------------------------- server */

interface Row {
  rev: number;
  ciphertext: string;
  nonce: string;
  format: number | null;
  updated_at: string;
}

export interface CloudInfo {
  at: string;
  sizeBytes: number;
  rev: number;
}

/** What the cloud holds for this account (null: nothing yet). */
export async function cloudInfo(): Promise<CloudInfo | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('backups').select('updated_at, size_bytes, rev').maybeSingle();
  if (error) throw new Error(error.message);
  const row = data as { updated_at: string; size_bytes: number; rev: number | null } | null;
  return row ? { at: row.updated_at, sizeBytes: row.size_bytes, rev: row.rev ?? 0 } : null;
}

async function fetchRev(): Promise<number | null> {
  const { data, error } = await supabase!.from('backups').select('rev').maybeSingle();
  if (error) throw new Error(error.message);
  const row = data as { rev: number | null } | null;
  return row ? (row.rev ?? 0) : null;
}

async function fetchRow(): Promise<Row | null> {
  const { data, error } = await supabase!.from('backups').select('rev, ciphertext, nonce, format, updated_at').maybeSingle();
  if (error) throw new Error(error.message);
  const row = data as (Omit<Row, 'rev'> & { rev: number | null }) | null;
  return row ? { ...row, rev: row.rev ?? 0 } : null;
}

/** The new revision, or null when someone else pushed first (or the copy was deleted). */
async function push(doc: SyncDoc, code: string, baseRev: number): Promise<{ rev: number } | { conflict: true } | { tooLarge: true }> {
  const { ciphertext, nonce } = sealDoc(doc, code);
  if (ciphertext.length > MAX_BYTES) return { tooLarge: true };
  const { data, error } = await supabase!.rpc('sync_push', { p_base_rev: baseRev, p_ciphertext: ciphertext, p_nonce: nonce, p_size: ciphertext.length, p_format: FORMAT });
  if (error) throw new Error(error.message);
  const rev = Number(data);
  return rev > 0 ? { rev } : { conflict: true };
}

/** Removes the cloud copy. Used when the user deletes all their data (every device then wipes its own). */
export async function deleteCloudCopy(): Promise<void> {
  if (!supabase) return;
  const { data: auth } = await supabase.auth.getUser();
  if (auth.user) await supabase.from('backups').delete().eq('user_id', auth.user.id);
}

/* ---------------------------------------------------------------- sync */

/** Set while the stores are being written by a sync, so that write doesn't schedule another sync. */
let applying = false;
export function isApplyingSync(): boolean {
  return applying;
}

function apply(doc: SyncDoc): void {
  applying = true;
  try {
    applyLocal(doc);
  } finally {
    applying = false;
  }
}

/**
 * Called when the cloud copy was deleted from another device ("delete all my
 * data"): this device deletes its copy too. Set by useSync (it needs the
 * app's reset, which this module can't import without a cycle).
 */
let onWiped: (() => Promise<void>) | null = null;
export function setWipeHandler(handler: (() => Promise<void>) | null): void {
  onWiped = handler;
}

async function runOnce(code: string, joining: boolean): Promise<SyncResult> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { base, rev } = await readBase();
    const local = readLocal();
    // Nothing changed here since the last sync, and nothing new up there: done.
    if (!joining && base && deepEqual(base, local)) {
      const now = await fetchRev();
      if (now === rev) {
        const at = new Date().toISOString();
        await kv.setItem(AT_KEY, at);
        return { ok: true, at };
      }
    }
    const row = await fetchRow();
    if (!row) {
      // Deleted from another device after this one synced: everything goes, like there.
      if (rev > 0 && !joining) {
        await onWiped?.();
        return { ok: false, reason: 'wiped' };
      }
      if (joining) return { ok: false, reason: 'not_found' };
      const result = await push(local, code, 0);
      if ('tooLarge' in result) return { ok: false, reason: 'too_large' };
      if ('conflict' in result) continue;
      return done(local, result.rev);
    }
    const remote = openDoc(row, code);
    if (!remote) return { ok: false, reason: 'wrong_code' };

    // The base only counts for the copy it was taken from (same revision line).
    const usable = joining || row.rev < rev ? null : base;
    const merged = mergeDocs(usable, local, remote);
    // Whatever was changed on this device while the cloud copy was read stays.
    const current = readLocal();
    const next = deepEqual(current, local) ? merged : mergeDocs(local, current, merged);
    apply(next);
    if (deepEqual(merged, remote) && (row.format ?? 1) >= FORMAT) return done(merged, row.rev);
    const result = await push(merged, code, row.rev);
    if ('tooLarge' in result) return { ok: false, reason: 'too_large' };
    if ('conflict' in result) continue;
    return done(merged, result.rev);
  }
  return { ok: false, reason: 'network' };
}

async function done(base: SyncDoc, rev: number): Promise<SyncResult> {
  const at = new Date().toISOString();
  await writeBase(base, rev, at);
  return { ok: true, at };
}

let running: Promise<SyncResult> | null = null;
let again = false;

/**
 * Syncs now. Calls made while a sync runs are folded into one more run right
 * after it, so a change made mid-sync is never left behind.
 */
export function syncNow(): Promise<SyncResult> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    let result: SyncResult;
    do {
      again = false;
      result = await syncStep(false);
    } while (again && result.ok);
    return result;
  })().finally(() => {
    running = null;
  });
  return running;
}

/**
 * Signed in, and this device's data already belongs to that account: right
 * after switching accounts, the previous account's data is still here for a
 * moment (useAccountSync clears it) and must never be sent to the new one.
 */
async function signedInOwner(): Promise<boolean> {
  const { data } = await supabase!.auth.getSession();
  const user = data.session?.user.id;
  return !!user && useProfileStore.getState().profile.accountId === user;
}

async function preflight(): Promise<{ code: string } | { fail: SyncFailure }> {
  if (!supabase) return { fail: 'not_configured' };
  if (!(await signedInOwner())) return { fail: 'signed_out' };
  const code = await savedCode();
  if (!code) return { fail: 'no_code' };
  return { code };
}

async function syncStep(joining: boolean, givenCode?: string): Promise<SyncResult> {
  const pre = givenCode ? (!supabase ? { fail: 'not_configured' as const } : (await signedInOwner()) ? { code: givenCode } : { fail: 'signed_out' as const }) : await preflight();
  if ('fail' in pre) {
    // Sync not set up here: nothing to show as an error.
    useSyncStatus.setState({ state: 'idle', reason: pre.fail === 'no_code' || pre.fail === 'signed_out' || pre.fail === 'not_configured' ? undefined : pre.fail });
    return { ok: false, reason: pre.fail };
  }
  useSyncStatus.setState({ state: 'syncing' });
  let result: SyncResult;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // A request that never answers (a bad mobile connection) must not hold sync up
    // forever: past this, this attempt counts as failed and the next one starts afresh.
    // What it may still send later is harmless (the revision check refuses stale copies).
    result = await Promise.race([
      runOnce(pre.code, joining),
      new Promise<SyncResult>((resolve) => {
        timer = setTimeout(() => resolve({ ok: false, reason: 'network' }), SYNC_TIMEOUT_MS);
      }),
    ]);
  } catch {
    result = { ok: false, reason: 'network' };
  } finally {
    clearTimeout(timer);
  }
  if (result.ok) useSyncStatus.setState({ state: 'idle', reason: undefined, at: result.at });
  else useSyncStatus.setState({ state: result.reason === 'wiped' ? 'idle' : 'error', reason: result.reason });
  return result;
}

/**
 * Turns sync on with a new recovery code: this device's data becomes the
 * cloud copy (replacing one sealed with an older code, if any; the other
 * devices then ask for the new code).
 */
export async function startSync(code: string): Promise<SyncResult> {
  if (!supabase) return { ok: false, reason: 'not_configured' };
  if (running) await running.catch(() => undefined);
  if (!(await signedInOwner())) return { ok: false, reason: 'signed_out' };
  useSyncStatus.setState({ state: 'syncing' });
  try {
    const local = readLocal();
    const result = await push(local, normalizeCode(code), -1);
    if ('tooLarge' in result) {
      useSyncStatus.setState({ state: 'error', reason: 'too_large' });
      return { ok: false, reason: 'too_large' };
    }
    if ('conflict' in result) throw new Error('replace refused');
    await saveCode(code);
    const res = await done(local, result.rev);
    useSyncStatus.setState({ state: 'idle', reason: undefined, at: res.ok ? res.at : undefined });
    return res;
  } catch {
    useSyncStatus.setState({ state: 'error', reason: 'network' });
    return { ok: false, reason: 'network' };
  }
}

/**
 * Brings this device into the account's sync with its recovery code: the
 * cloud copy and what's already here are merged (nothing here is lost). The
 * code is kept only if it opens the cloud copy.
 */
export async function joinWithCode(code: string): Promise<SyncResult> {
  const normalized = normalizeCode(code);
  if (running) await running.catch(() => undefined);
  await forgetSyncState();
  const result = await syncStep(true, normalized);
  if (result.ok) await saveCode(normalized);
  return result;
}
