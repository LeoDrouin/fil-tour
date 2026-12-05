/**
 * "Ask your friends": a poll on which reply to send. The question and the replies
 * are sealed on the phone with a fresh key that only travels in the link (after
 * the #, which browsers never send to a server), so Supabase stores ciphertext and
 * vote counts only (supabase/migrations/0008_growth.sql). Polls take votes 48 h.
 */
import { getRandomBytes } from 'expo-crypto';
import nacl from 'tweetnacl';
import { decodeBase64, decodeUTF8, encodeBase64, encodeUTF8 } from 'tweetnacl-util';
import { API_BASE } from '@/services/ai/client';
import { supabase } from '@/services/supabase';
import { kv } from '@/state/kv';

nacl.setPRNG((out, n) => {
  const bytes = getRandomBytes(n);
  for (let i = 0; i < n; i++) out[i] = bytes[i]!;
});

export const POLL_MIN_OPTIONS = 2;
export const POLL_MAX_OPTIONS = 4;
export const POLL_HOURS = 48;

/** What friends see: never names (the screen swaps them out before), never the whole chat. */
export interface PollContent {
  v: 1;
  /** The message received, or a line of context; may be empty. */
  context: string;
  options: string[];
  /** The poll's language, so the vote page reads like the person who sent it. */
  lang: 'en' | 'fr';
}

export interface PollState {
  content: PollContent;
  counts: number[];
  open: boolean;
  expiresAt: string;
}

const b64url = (b: Uint8Array) => encodeBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function fromB64url(s: string): Uint8Array | null {
  try {
    const std = s.replace(/-/g, '+').replace(/_/g, '/');
    return decodeBase64(std + '='.repeat((4 - (std.length % 4)) % 4));
  } catch {
    return null;
  }
}

/** The link friends open: the web page once Fil is online, else the app's own link. */
export function pollLink(id: string, key: string): string {
  if (/^https:\/\//.test(API_BASE)) return `${API_BASE}/vote/${id}#k=${key}`;
  return `fil://vote/${id}?k=${key}`;
}

/** The key from a link's #k=… (web) or ?k=… (app). */
export function keyFromLink(hashOrParam: string | undefined | null): string | null {
  if (!hashOrParam) return null;
  const m = /(?:^|[#&?])k=([A-Za-z0-9_-]{40,50})/.exec(hashOrParam) ?? /^([A-Za-z0-9_-]{40,50})$/.exec(hashOrParam);
  return m?.[1] ?? null;
}

export function seal(content: PollContent, key: Uint8Array): { ciphertext: string; nonce: string } {
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const box = nacl.secretbox(decodeUTF8(JSON.stringify(content)), nonce, key);
  return { ciphertext: encodeBase64(box), nonce: encodeBase64(nonce) };
}

export function open(ciphertext: string, nonce: string, key: Uint8Array): PollContent | null {
  try {
    const plain = nacl.secretbox.open(decodeBase64(ciphertext), decodeBase64(nonce), key);
    if (!plain) return null;
    const c = JSON.parse(encodeUTF8(plain)) as PollContent;
    if (c?.v !== 1 || !Array.isArray(c.options) || c.options.length < POLL_MIN_OPTIONS) return null;
    return { v: 1, context: String(c.context ?? ''), options: c.options.map(String).slice(0, POLL_MAX_OPTIONS), lang: c.lang === 'en' ? 'en' : 'fr' };
  } catch {
    return null;
  }
}

export type CreateResult = { ok: true; id: string; key: string } | { ok: false; reason: 'signed_out' | 'too_many' | 'network' };

export async function createPoll(content: PollContent): Promise<CreateResult> {
  if (!supabase) return { ok: false, reason: 'network' };
  const { data: session } = await supabase.auth.getSession();
  if (!session.session) return { ok: false, reason: 'signed_out' };
  const key = nacl.randomBytes(nacl.secretbox.keyLength);
  const sealed = seal(content, key);
  const { data, error } = await supabase.rpc('create_poll', { p_ciphertext: sealed.ciphertext, p_nonce: sealed.nonce, p_options: content.options.length });
  if (error) return { ok: false, reason: error.code === '54000' ? 'too_many' : 'network' };
  if (typeof data !== 'string') return { ok: false, reason: 'network' };
  return { ok: true, id: data, key: b64url(key) };
}

interface RawPoll {
  ciphertext: string;
  nonce: string;
  options: number;
  expiresAt: string;
  open: boolean;
  counts: number[];
}

function toState(raw: RawPoll | null, key: string): PollState | 'not_found' | 'bad_key' {
  if (!raw) return 'not_found';
  const k = fromB64url(key);
  const content = k && k.length === nacl.secretbox.keyLength ? open(raw.ciphertext, raw.nonce, k) : null;
  if (!content) return 'bad_key';
  return { content, counts: Array.from({ length: content.options.length }, (_, i) => Number(raw.counts?.[i] ?? 0)), open: raw.open === true, expiresAt: raw.expiresAt };
}

export type PollRead = PollState | 'not_found' | 'bad_key' | 'network';

export async function readPoll(id: string, key: string): Promise<PollRead> {
  if (!supabase) return 'network';
  const { data, error } = await supabase.rpc('get_poll', { p_id: id });
  if (error) return error.code === '22P02' ? 'not_found' : 'network';
  return toState(data as RawPoll | null, key);
}

const VOTER_KEY = 'fil.voter';
/** This phone or browser's anonymous voter id: one vote per poll, which can be changed. */
async function voterId(): Promise<string> {
  const known = await kv.getItem(VOTER_KEY).catch(() => null);
  if (known && known.length >= 16) return known;
  const id = b64url(getRandomBytes(18));
  await kv.setItem(VOTER_KEY, id).catch(() => undefined);
  return id;
}

export type VoteResult = PollState | 'closed' | 'not_found' | 'bad_key' | 'network';

export async function vote(id: string, key: string, choice: number): Promise<VoteResult> {
  if (!supabase) return 'network';
  const { data, error } = await supabase.rpc('vote_poll', { p_id: id, p_voter: await voterId(), p_choice: choice });
  if (error) {
    if (error.code === '55000') return 'closed';
    if (error.code === 'P0002') return 'not_found';
    return 'network';
  }
  return toState(data as RawPoll | null, key);
}

export async function deletePoll(id: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('delete_poll', { p_id: id });
  return !error && data === true;
}

/** Swaps a name out of a text (whole word, any case), so friends never see who it's about. */
export function hideName(text: string, name: string | undefined, stand: string): string {
  const n = name?.trim();
  if (!n || n.length < 2) return text;
  const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(`(^|[^\\p{L}])${escaped}(?=$|[^\\p{L}])`, 'giu'), `$1${stand}`);
}
