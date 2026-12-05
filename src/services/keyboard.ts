/**
 * The Fil keyboard, connected to the account: the app asks the server for a key
 * (app/api/keyboard+api.ts), then hands the keyboard everything it needs. The
 * keyboard only ever asks for replies to a message it is given.
 */
import { t, type Key } from '@/i18n';
import { API_BASE } from '@/services/ai/client';
import type { RequestFor } from '@/services/ai/schemas';
import { deviceOffline } from '@/services/online';
import { accessToken, supabase } from '@/services/supabase';
import { styleContext } from '@/state/actions';
import type { UserProfile } from '@/domain/types';
import { forgetKeyboard, revokeKeyboard, savedKeyboardKey, saveKeyboardKey } from './keyboardKey';
import { keyboardSupported, setKeyboardConfig } from '../../modules/fil-keyboard';

const STRINGS = ['paste', 'hint', 'empty', 'loading', 'pick', 'notConnected', 'fullAccess', 'offline', 'auth_required', 'trial_over', 'quota_exceeded', 'plan_required', 'error', 'keySwitch', 'keySpace', 'keyDelete', 'keyEnter'] as const;

/** The request the keyboard sends, but for the message, which it adds. */
export function keyboardTemplate(profile: UserProfile): Omit<RequestFor<'replies'>, 'transcript'> {
  return { task: 'replies', purpose: 'reply', person: null, style: styleContext(profile), intensity: 0.5, modifiers: [], instruction: '', avoid: [] };
}

/** Everything the keyboard reads: where Fil is, its key, the request to send, its texts in the app's language. */
export function keyboardConfig(profile: UserProfile, key: string): object {
  return {
    v: 1,
    apiUrl: API_BASE,
    key,
    template: keyboardTemplate(profile),
    strings: Object.fromEntries(STRINGS.map((s) => [s, t(`kb.${s}` as Key)])),
  };
}

/** Writes the keyboard's settings again (style or language changed), when it is connected. */
export async function refreshKeyboard(profile: UserProfile): Promise<void> {
  if (!keyboardSupported) return;
  const key = await savedKeyboardKey();
  if (key !== null) setKeyboardConfig(keyboardConfig(profile, key));
}

export type ConnectResult = 'ok' | 'signed_out' | 'offline' | 'no_server' | 'failed';

/** Connects the keyboard to the account: a fresh key, handed to the keyboard with the settings. */
export async function connectKeyboard(profile: UserProfile): Promise<ConnectResult> {
  if (!API_BASE) return 'no_server';
  if (await deviceOffline()) return 'offline';
  const token = supabase ? await accessToken().catch(() => null) : null;
  if (supabase && !token) return 'signed_out';
  try {
    const res = await fetch(`${API_BASE}/api/keyboard`, { method: 'POST', headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
    const body = (await res.json()) as { ok?: boolean; key?: string | null };
    if (!res.ok || !body.ok) return res.status === 401 ? 'signed_out' : 'failed';
    const key = body.key ?? '';
    await saveKeyboardKey(key);
    setKeyboardConfig(keyboardConfig(profile, key));
    return 'ok';
  } catch {
    return 'failed';
  }
}

/** Disconnects: the server forgets the key, the keyboard forgets its settings. */
export async function disconnectKeyboard(): Promise<void> {
  const token = supabase ? await accessToken().catch(() => null) : null;
  await revokeKeyboard(token);
}

export { forgetKeyboard, savedKeyboardKey };
