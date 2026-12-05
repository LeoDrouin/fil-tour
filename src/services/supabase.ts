/**
 * Supabase client for accounts and encrypted backups. Null when the project
 * isn't configured, so the app keeps working fully on-device without it.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { aiIsTrial, effectivePlan, type Plan } from '@/domain/plans';
import { useAccountStore } from '@/state/accountStore';
import { revokeKeyboard } from './keyboardKey';

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

/** Web pages are also rendered on the server, where there is no storage and no session. */
const SERVER_RENDER = Platform.OS === 'web' && typeof window === 'undefined';

export const supabase: SupabaseClient | null =
  URL && KEY
    ? createClient(URL, KEY, {
        auth: {
          storage: SERVER_RENDER ? undefined : AsyncStorage,
          autoRefreshToken: !SERVER_RENDER,
          persistSession: !SERVER_RENDER,
          detectSessionInUrl: false,
        },
      })
    : null;

// Refresh tokens only while the app is in the foreground (Expo's Supabase guide).
if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();
  });
}

/** The signed-in session, or null. `undefined` while it is still loading. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null);
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => alive && setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);
  return session;
}

/** Current access token for calls to Fil's server, if signed in. */
export async function accessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export type AuthResult = { ok: true } | { ok: false; reason: 'not_configured' | 'invalid' | 'exists' | 'weak' | 'network' | 'banned' };

function authReason(error: { message: string; status?: number; code?: string }): AuthResult {
  const code = error.code ?? '';
  // Blocked by the admin: say so, rather than "wrong password".
  if (code === 'user_banned') return { ok: false, reason: 'banned' };
  if (code === 'user_already_exists' || code === 'email_exists') return { ok: false, reason: 'exists' };
  if (code === 'weak_password') return { ok: false, reason: 'weak' };
  if (code === 'invalid_credentials' || error.status === 400) return { ok: false, reason: 'invalid' };
  return { ok: false, reason: 'network' };
}

/** Creates an account. Email confirmation is off, so this signs the user in right away. */
export async function signUp(email: string, password: string, username: string): Promise<AuthResult> {
  if (!supabase) return { ok: false, reason: 'not_configured' };
  const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { username: username.trim() } } });
  if (error) return authReason(error);
  // An existing email comes back as a user with no identities and no session.
  if (!data.session) return { ok: false, reason: 'exists' };
  return { ok: true };
}

export async function signIn(email: string, password: string): Promise<AuthResult> {
  if (!supabase) return { ok: false, reason: 'not_configured' };
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  return error ? authReason(error) : { ok: true };
}

export async function signOut(): Promise<void> {
  // The Fil keyboard's key stops working with the session.
  if (supabase) await revokeKeyboard(await accessToken().catch(() => null)).catch(() => undefined);
  await supabase?.auth.signOut();
}

export interface AIUsageCounts {
  /** Today's requests (UTC day): what a paid plan's daily quota counts. */
  today: number;
  /** Every request the account ever made: what the free trial counts. */
  total: number;
}

/** The signed-in user's AI use, or null when it can't be read. */
export async function aiUsageCounts(): Promise<AIUsageCounts | null> {
  if (!supabase) return null;
  const day = new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase.from('ai_usage').select('day, count');
  if (error) return null;
  const rows = (data ?? []) as { day: string; count: number }[];
  return {
    today: rows.find((r) => r.day === day)?.count ?? 0,
    total: rows.reduce((sum, r) => sum + (r.count ?? 0), 0),
  };
}

/** What the plan's quota counts: the trial's use in all on the free plan, today's on a paid plan. */
export function usedForPlan(counts: AIUsageCounts | null, plan: Plan): number | null {
  if (!counts) return null;
  return aiIsTrial(plan) ? counts.total : counts.today;
}

/** The signed-in user's plan; free when signed out or not known yet. */
export function usePlan(): Plan {
  return useAccountStore((st) => st.plan);
}

export interface AccountRow {
  /** The plan that counts now (a given plan past its end date is free; the admin has everything). */
  plan: Plan;
  username: string | null;
  isAdmin: boolean;
  /** Extra AI requests per day given by the admin. */
  aiBonus: number;
  /** Single AI requests kept until used. */
  aiCredits: number;
}

/** The signed-in user's profile row. Null when it can't be read. */
export async function fetchAccount(userId: string): Promise<AccountRow | null> {
  if (!supabase) return null;
  let { data, error } = await supabase.from('profiles').select('plan, username, is_admin, plan_until, ai_bonus, ai_credits').eq('id', userId).maybeSingle();
  // A database without migration 0008 (credits) or 0005 (admin columns): read what it has.
  if (error?.code === '42703') ({ data, error } = await supabase.from('profiles').select('plan, username, is_admin, plan_until, ai_bonus').eq('id', userId).maybeSingle());
  if (error?.code === '42703') ({ data, error } = await supabase.from('profiles').select('plan, username').eq('id', userId).maybeSingle());
  if (error) return null;
  const row = data as { plan?: unknown; username?: string | null; is_admin?: boolean; plan_until?: string | null; ai_bonus?: number; ai_credits?: number } | null;
  const isAdmin = row?.is_admin === true;
  return {
    plan: effectivePlan(row?.plan, row?.plan_until, isAdmin),
    username: row?.username?.trim() || null,
    isAdmin,
    aiBonus: typeof row?.ai_bonus === 'number' ? row.ai_bonus : 0,
    aiCredits: typeof row?.ai_credits === 'number' ? row.ai_credits : 0,
  };
}

export async function saveUsername(userId: string, username: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from('profiles').update({ username: username.trim() }).eq('id', userId);
  return !error;
}
