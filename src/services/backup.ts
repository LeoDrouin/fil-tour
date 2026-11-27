/**
 * End-to-end encrypted backup. Every store is snapshotted, sealed on the
 * phone with a key derived from the user's recovery code, and only the
 * ciphertext goes to Supabase. Losing the code means losing the backup.
 *
 * Photos stay on the device and are not part of the backup.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import nacl from 'tweetnacl';
import { decodeBase64, decodeUTF8, encodeBase64, encodeUTF8 } from 'tweetnacl-util';
import { STORE_KEYS } from '@/state/storage';
import { useDatesStore } from '@/state/datesStore';
import { useHistoryStore } from '@/state/historyStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { useRewardsStore } from '@/state/rewardsStore';
import { supabase } from './supabase';

nacl.setPRNG((out, n) => {
  const bytes = getRandomBytes(n);
  for (let i = 0; i < n; i++) out[i] = bytes[i]!;
});

const CODE_KEY = 'fil.backup.code';
const FORMAT = 1;
/** Crockford base32: no I, L, O, U, so codes survive being written by hand. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** 25 characters, 125 bits, shown as XXXXX-XXXXX-XXXXX-XXXXX-XXXXX. */
export function newRecoveryCode(): string {
  const bytes = getRandomBytes(25);
  const chars = Array.from(bytes, (b) => ALPHABET[b & 31]);
  return Array.from({ length: 5 }, (_, i) => chars.slice(i * 5, i * 5 + 5).join('')).join('-');
}

/** Uppercase, no separators, common look-alikes fixed. */
export function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
}

export function isValidCode(code: string): boolean {
  const c = normalizeCode(code);
  return c.length === 25 && [...c].every((ch) => ALPHABET.includes(ch));
}

function keyFrom(code: string): Uint8Array {
  return nacl.hash(decodeUTF8(`fil-backup-v1:${normalizeCode(code)}`)).slice(0, nacl.secretbox.keyLength);
}

export function seal(plain: string, code: string): { ciphertext: string; nonce: string } {
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const box = nacl.secretbox(decodeUTF8(plain), nonce, keyFrom(code));
  return { ciphertext: encodeBase64(box), nonce: encodeBase64(nonce) };
}

/** Null when the code is wrong or the data was tampered with. */
export function open(ciphertext: string, nonce: string, code: string): string | null {
  try {
    const plain = nacl.secretbox.open(decodeBase64(ciphertext), decodeBase64(nonce), keyFrom(code));
    return plain ? encodeUTF8(plain) : null;
  } catch {
    return null;
  }
}

/* --------------------------------------------------------- code storage */

// SecureStore has no web implementation; the web build keeps it in local storage.
export async function savedCode(): Promise<string | null> {
  return Platform.OS === 'web' ? AsyncStorage.getItem(CODE_KEY) : SecureStore.getItemAsync(CODE_KEY);
}

export async function saveCode(code: string): Promise<void> {
  const c = normalizeCode(code);
  if (Platform.OS === 'web') await AsyncStorage.setItem(CODE_KEY, c);
  else await SecureStore.setItemAsync(CODE_KEY, c);
}

export async function forgetCode(): Promise<void> {
  if (Platform.OS === 'web') await AsyncStorage.removeItem(CODE_KEY);
  else await SecureStore.deleteItemAsync(CODE_KEY);
}

/* ------------------------------------------------------ backup / restore */

const STORES = [
  { key: STORE_KEYS.profile, store: useProfileStore },
  { key: STORE_KEYS.people, store: usePeopleStore },
  { key: STORE_KEYS.dates, store: useDatesStore },
  { key: STORE_KEYS.history, store: useHistoryStore },
  // XP, tiers, badges and the celebrations already shown: without them a restore
  // loses the progress and replays every "Bien joué !".
  { key: STORE_KEYS.rewards, store: useRewardsStore },
] as const;

export type BackupResult = { ok: true; at: string } | { ok: false; reason: 'not_configured' | 'signed_out' | 'no_code' | 'not_found' | 'wrong_code' | 'network' };

export interface BackupInfo {
  at: string;
  sizeBytes: number;
}

export async function backupInfo(): Promise<BackupInfo | null> {
  if (!supabase) return null;
  const { data } = await supabase.from('backups').select('updated_at, size_bytes').maybeSingle();
  const row = data as { updated_at: string; size_bytes: number } | null;
  return row ? { at: row.updated_at, sizeBytes: row.size_bytes } : null;
}

export async function backUpNow(): Promise<BackupResult> {
  if (!supabase) return { ok: false, reason: 'not_configured' };
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, reason: 'signed_out' };
  const code = await savedCode();
  if (!code) return { ok: false, reason: 'no_code' };

  const snapshot: Record<string, string | null> = {};
  for (const { key } of STORES) snapshot[key] = await AsyncStorage.getItem(key);
  const plain = JSON.stringify({ format: FORMAT, at: new Date().toISOString(), stores: snapshot });
  const { ciphertext, nonce } = seal(plain, code);
  const at = new Date().toISOString();
  const { error } = await supabase
    .from('backups')
    .upsert({ user_id: auth.user.id, ciphertext, nonce, format: FORMAT, size_bytes: ciphertext.length, updated_at: at });
  return error ? { ok: false, reason: 'network' } : { ok: true, at };
}

/** Replaces everything on this phone with the backup. Saves the code on success. */
export async function restore(code: string): Promise<BackupResult> {
  if (!supabase) return { ok: false, reason: 'not_configured' };
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, reason: 'signed_out' };
  const { data, error } = await supabase.from('backups').select('ciphertext, nonce, updated_at').maybeSingle();
  if (error) return { ok: false, reason: 'network' };
  const row = data as { ciphertext: string; nonce: string; updated_at: string } | null;
  if (!row) return { ok: false, reason: 'not_found' };
  const plain = open(row.ciphertext, row.nonce, code);
  if (!plain) return { ok: false, reason: 'wrong_code' };

  const parsed = JSON.parse(plain) as { stores: Record<string, string | null> };
  for (const { key, store } of STORES) {
    const raw = parsed.stores[key];
    // A backup made before this store was included says nothing about it: keep what's here.
    if (raw === undefined) continue;
    if (raw) await AsyncStorage.setItem(key, raw);
    else await AsyncStorage.removeItem(key);
    await store.persist.rehydrate();
  }
  await saveCode(code);
  return { ok: true, at: row.updated_at };
}

/** Removes the cloud copy. Used when the user deletes all their data. */
export async function deleteBackup(): Promise<void> {
  if (!supabase) return;
  const { data: auth } = await supabase.auth.getUser();
  if (auth.user) await supabase.from('backups').delete().eq('user_id', auth.user.id);
}
