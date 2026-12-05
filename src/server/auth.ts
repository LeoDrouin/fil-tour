/**
 * Server-only: who is calling, and may they use the AI right now. Uses the
 * Supabase secret key, which must never reach the app bundle.
 */
import { createHash, randomBytes } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { effectivePlan, PLAN_INFO, type Plan } from '@/domain/plans';

let admin: SupabaseClient | null = null;

function adminClient(): SupabaseClient | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return null;
  if (!admin) admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

/**
 * Accounts are enforced whenever Supabase is configured on the server. A
 * production server without it refuses AI calls rather than run open.
 */
export function authMode(): 'required' | 'off' | 'misconfigured' {
  if (adminClient()) return 'required';
  return process.env.NODE_ENV === 'production' ? 'misconfigured' : 'off';
}

export async function userFromRequest(request: Request): Promise<string | null> {
  const client = adminClient();
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!client || !token) return null;
  const { data, error } = await client.auth.getUser(token);
  return error || !data.user ? null : data.user.id;
}

/* ----------------------------- Keyboard keys ----------------------------- */

/** The header the Fil keyboard sends its key in (it has no sign-in of its own). */
export const KEYBOARD_HEADER = 'x-fil-keyboard';

const hashKey = (key: string) => createHash('sha256').update(key, 'utf8').digest('hex');

/** A new key for the account's keyboard; the one before stops working. Null when it can't be saved. */
export async function issueKeyboardKey(userId: string): Promise<string | null> {
  const client = adminClient();
  if (!client) return null;
  const key = `fk_${randomBytes(24).toString('base64url')}`;
  const { error } = await client.from('keyboard_keys').upsert({ user_id: userId, key_hash: hashKey(key), created_at: new Date().toISOString(), last_used_at: null }, { onConflict: 'user_id' });
  return error ? null : key;
}

export async function revokeKeyboardKey(userId: string): Promise<boolean> {
  const client = adminClient();
  if (!client) return false;
  const { error } = await client.from('keyboard_keys').delete().eq('user_id', userId);
  return !error;
}

/** The account a keyboard key belongs to, or null. */
export async function userFromKeyboardKey(request: Request): Promise<string | null> {
  const client = adminClient();
  const key = request.headers.get(KEYBOARD_HEADER)?.trim() ?? '';
  if (!client || !key.startsWith('fk_') || key.length > 100) return null;
  const { data, error } = await client.from('keyboard_keys').select('user_id').eq('key_hash', hashKey(key)).maybeSingle();
  const row = data as { user_id?: string } | null;
  if (error || !row?.user_id) return null;
  void client.from('keyboard_keys').update({ last_used_at: new Date().toISOString() }).eq('user_id', row.user_id).then(
    () => undefined,
    () => undefined,
  );
  return row.user_id;
}

/**
 * The account's plan as it counts now (a given plan past its end date is free,
 * the admin has everything), read with the server key. Null when it can't be read.
 */
export async function planOf(userId: string): Promise<Plan | null> {
  const client = adminClient();
  if (!client) return null;
  const { data, error } = await client.from('profiles').select('plan, plan_until, is_admin').eq('id', userId).maybeSingle();
  if (error) return null;
  const row = data as { plan?: unknown; plan_until?: string | null; is_admin?: boolean } | null;
  return effectivePlan(row?.plan, row?.plan_until, row?.is_admin === true);
}

export type QuotaResult = {
  allowed: boolean;
  used: number;
  quota: number;
  plan: Plan;
  blocked: boolean;
  /** The plan's requests were used up: a credit paid for this one. */
  fromCredit: boolean;
  /** Credits left. */
  credits: number;
} | null;

/**
 * Counts one request against the quota (today's, or the free trial's in all); once it is
 * used up, a credit pays for it if there is one. Null when the check itself failed.
 */
export async function consumeQuota(userId: string): Promise<QuotaResult> {
  const client = adminClient();
  if (!client) return null;
  const { data, error } = await client.rpc('consume_ai_quota', {
    p_user: userId,
    p_free_total: PLAN_INFO.free.ai,
    p_plus: PLAN_INFO.plus.ai,
    p_gold: PLAN_INFO.gold.ai,
    p_vip: PLAN_INFO.vip.ai,
  });
  const row = Array.isArray(data) ? (data[0] as Partial<NonNullable<QuotaResult>> | undefined) : undefined;
  if (error || !row) return null;
  return {
    allowed: row.allowed === true,
    used: row.used ?? 0,
    quota: row.quota ?? 0,
    plan: row.plan ?? 'free',
    blocked: row.blocked === true,
    fromCredit: row.fromCredit === true || (row as { from_credit?: boolean }).from_credit === true,
    credits: row.credits ?? 0,
  };
}

export interface AIUsage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

/**
 * Adds one AI request to the admin's figures: which feature, whether it worked,
 * and its tokens (for the cost). Never the content. A failure here never
 * affects the user's answer.
 */
export async function recordAICall(userId: string, task: string, ok: boolean, usage: AIUsage | undefined): Promise<void> {
  const client = adminClient();
  if (!client) return;
  try {
    const { error } = await client.rpc('record_ai_call', {
      p_user: userId,
      p_task: task,
      p_ok: ok,
      p_input: usage?.input ?? 0,
      p_output: usage?.output ?? 0,
      p_cache_read: usage?.cacheRead ?? 0,
      p_cache_write: usage?.cacheWrite ?? 0,
    });
    if (error) console.warn(`[fil-ai] usage not recorded (${error.code ?? 'error'})`);
  } catch {
    console.warn('[fil-ai] usage not recorded');
  }
}

/**
 * Deletes the account for good. Everything else (profile, AI usage, cloud
 * backup) goes with it: those tables cascade on the auth user.
 */
export async function deleteUser(userId: string): Promise<boolean> {
  const client = adminClient();
  if (!client) return false;
  const { error } = await client.auth.admin.deleteUser(userId);
  return !error;
}
