/**
 * The Fil keyboard's key on this phone (a secret: the keyboard's way to use the
 * account's AI). Kept in the phone's keychain; no other import, so signing out
 * can turn it off without import loops.
 */
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { clearKeyboardConfig } from '../../modules/fil-keyboard';

const KEY = 'fil.keyboard.key';
const ENDPOINT = `${(process.env.EXPO_PUBLIC_FIL_API_URL ?? '').replace(/\/$/, '')}/api/keyboard`;

/** '' when connected without accounts (development), null when not connected. */
export async function savedKeyboardKey(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  return SecureStore.getItemAsync(KEY).catch(() => null);
}

export async function saveKeyboardKey(key: string): Promise<void> {
  if (Platform.OS === 'web') return;
  await SecureStore.setItemAsync(KEY, key);
}

/** Forgets the key here and empties the keyboard (it then asks to be connected again). */
export async function forgetKeyboard(): Promise<void> {
  clearKeyboardConfig();
  if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(KEY).catch(() => undefined);
}

/** Before signing out: the server stops accepting the key (best effort, 4 s at most), then it's forgotten here. */
export async function revokeKeyboard(token: string | null): Promise<void> {
  const known = await savedKeyboardKey();
  if (known === null) return;
  if (token) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    await fetch(ENDPOINT, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, signal: controller.signal }).catch(() => undefined);
    clearTimeout(timer);
  }
  await forgetKeyboard();
}
