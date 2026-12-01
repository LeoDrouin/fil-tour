/**
 * End-to-end encryption of the user's data (see sync/sync.ts, which keeps it
 * in step between their devices). Everything is sealed on the device with a
 * key derived from the user's recovery code, and only the ciphertext goes to
 * Supabase. Losing the code means losing the cloud copy.
 */
import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import nacl from 'tweetnacl';
import { decodeBase64, decodeUTF8, encodeBase64, encodeUTF8 } from 'tweetnacl-util';
import { kv } from '@/state/kv';

nacl.setPRNG((out, n) => {
  const bytes = getRandomBytes(n);
  for (let i = 0; i < n; i++) out[i] = bytes[i]!;
});

const CODE_KEY = 'fil.backup.code';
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

export function sealBytes(plain: Uint8Array, code: string): { ciphertext: string; nonce: string } {
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const box = nacl.secretbox(plain, nonce, keyFrom(code));
  return { ciphertext: encodeBase64(box), nonce: encodeBase64(nonce) };
}

/** Null when the code is wrong or the data was tampered with. */
export function openBytes(ciphertext: string, nonce: string, code: string): Uint8Array | null {
  try {
    return nacl.secretbox.open(decodeBase64(ciphertext), decodeBase64(nonce), keyFrom(code));
  } catch {
    return null;
  }
}

export function seal(plain: string, code: string): { ciphertext: string; nonce: string } {
  return sealBytes(decodeUTF8(plain), code);
}

/** Null when the code is wrong or the data was tampered with. */
export function open(ciphertext: string, nonce: string, code: string): string | null {
  const plain = openBytes(ciphertext, nonce, code);
  try {
    return plain ? encodeUTF8(plain) : null;
  } catch {
    return null;
  }
}

/* --------------------------------------------------------- code storage */

// SecureStore has no web implementation; on a computer the code is kept with Fil's data (kv.web.ts).
export async function savedCode(): Promise<string | null> {
  return Platform.OS === 'web' ? kv.getItem(CODE_KEY) : SecureStore.getItemAsync(CODE_KEY);
}

export async function saveCode(code: string): Promise<void> {
  const c = normalizeCode(code);
  if (Platform.OS === 'web') await kv.setItem(CODE_KEY, c);
  else await SecureStore.setItemAsync(CODE_KEY, c);
}

export async function forgetCode(): Promise<void> {
  if (Platform.OS === 'web') await kv.removeItem(CODE_KEY);
  else await SecureStore.deleteItemAsync(CODE_KEY);
}

