/**
 * Supabase client for accounts and encrypted backups. Null when the project
 * isn't configured, so the app keeps working fully on-device without it.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { isPlan, type Plan } from '@/domain/plans';
import { useAccountStore } from '@/state/accountStore';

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

export type AuthResult = { ok: true } | { ok: false; reason: 'not_configured' | 'invalid' | 'exists' | 'weak' | 'network' };

function authReason(error: { message: string; status?: number; code?: string }): AuthResult {
  const code = error.code ?? '';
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
  await supabase?.auth.signOut();
}

/** Today's AI usage for the signed-in user (UTC day), or null. */
export async function aiUsageToday(): Promise<number | null> {
  if (!supabase) return null;
  const day = new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase.from('ai_usage').select('count').eq('day', day).maybeSingle();
  if (error) return null;
  return (data as { count: number } | null)?.count ?? 0;
}

/** The signed-in user's plan; free when signed out or not known yet. */
export function usePlan(): Plan {
  return useAccountStore((st) => st.plan);
}

/** The signed-in user's profile row: plan and username. Null when it can't be read. */
export async function fetchAccount(userId: string): Promise<{ plan: Plan; username: string | null } | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('profiles').select('plan, username').eq('id', userId).maybeSingle();
  if (error) return null;
  const row = data as { plan?: unknown; username?: string | null } | null;
  return { plan: isPlan(row?.plan) ? row.plan : 'free', username: row?.username?.trim() || null };
}

export async function saveUsername(userId: string, username: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from('profiles').update({ username: username.trim() }).eq('id', userId);
  return !error;
}
