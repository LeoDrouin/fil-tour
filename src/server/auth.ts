/**
 * Server-only: who is calling, and may they use the AI right now. Uses the
 * Supabase secret key, which must never reach the app bundle.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isPlan, PLAN_INFO, type Plan } from '@/domain/plans';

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

/** The account's plan, read with the server key. Null when it can't be read. */
export async function planOf(userId: string): Promise<Plan | null> {
  const client = adminClient();
  if (!client) return null;
  const { data, error } = await client.from('profiles').select('plan').eq('id', userId).maybeSingle();
  if (error) return null;
  const plan = (data as { plan?: unknown } | null)?.plan;
  return isPlan(plan) ? plan : 'free';
}

let warnedLegacyQuota = false;

export type QuotaResult = { allowed: boolean; used: number; quota: number; plan: Plan } | null;

/** Counts one request against today's quota. Null when the check itself failed. */
export async function consumeQuota(userId: string): Promise<QuotaResult> {
  const client = adminClient();
  if (!client) return null;
  let { data, error } = await client.rpc('consume_ai_quota', {
    p_user: userId,
    p_free: PLAN_INFO.free.dailyAI,
    p_plus: PLAN_INFO.plus.dailyAI,
    p_gold: PLAN_INFO.gold.dailyAI,
    p_vip: PLAN_INFO.vip.dailyAI,
  });
  if (error?.code === 'PGRST202') {
    // Database without migration 0004 (no Plus plan yet): its 4-argument function is
    // exactly right there, since no account can be on Plus. Without this, every AI
    // request from a signed-in user failed with "Couldn't check your account".
    if (!warnedLegacyQuota) {
      warnedLegacyQuota = true;
      console.warn('[fil-ai] consume_ai_quota(…, p_plus, …) missing: apply supabase/migrations/0004_plus_plan.sql');
    }
    ({ data, error } = await client.rpc('consume_ai_quota', {
      p_user: userId,
      p_free: PLAN_INFO.free.dailyAI,
      p_gold: PLAN_INFO.gold.dailyAI,
      p_vip: PLAN_INFO.vip.dailyAI,
    }));
  }
  const row = Array.isArray(data) ? (data[0] as NonNullable<QuotaResult> | undefined) : undefined;
  if (error || !row) return null;
  return row;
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
