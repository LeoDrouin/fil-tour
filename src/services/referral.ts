/**
 * Referrals: every account has a short code to share. A new account (first week)
 * can enter a friend's code once, and both get a few AI credits
 * (supabase/migrations/0008_growth.sql).
 */
import { refreshAccount } from '@/services/account';
import { supabase } from '@/services/supabase';

export interface ReferralInfo {
  code: string;
  /** Friends who joined with this code. */
  invited: number;
  credits: number;
  /** This account may still enter a friend's code. */
  canClaim: boolean;
}

/** The signed-in account's code and figures; null offline, signed out or without the server part. */
export async function myReferral(): Promise<ReferralInfo | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('my_referral');
  const row = Array.isArray(data) ? (data[0] as { code?: string; invited?: number; credits?: number; can_claim?: boolean } | undefined) : undefined;
  if (error || !row?.code) return null;
  return { code: row.code, invited: row.invited ?? 0, credits: row.credits ?? 0, canClaim: row.can_claim === true };
}

export type ClaimResult = 'ok' | 'not_found' | 'own' | 'already' | 'too_late' | 'network';

/** Letters and digits only, upper case: how a code is typed doesn't matter. */
export function cleanCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

/** Enters a friend's code. The credits show at once (the account is read again). */
export async function claimReferral(code: string): Promise<ClaimResult> {
  const clean = cleanCode(code);
  if (!clean) return 'not_found';
  if (!supabase) return 'network';
  const { data, error } = await supabase.rpc('claim_referral', { p_code: clean });
  if (error) return 'network';
  const out = String(data) as ClaimResult;
  if (out === 'ok') await refreshAccount();
  return ['ok', 'not_found', 'own', 'already', 'too_late'].includes(out) ? out : 'network';
}
