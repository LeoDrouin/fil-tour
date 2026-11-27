/**
 * Deleting the account for good, from inside the app (the App Store and
 * Google Play require it). The server deletes the account and, with it, the
 * profile, AI usage and cloud backup; then this device is wiped too.
 */
import NetInfo from '@react-native-community/netinfo';
import { API_BASE } from '@/services/ai/client';
import { cancelAllNotifications } from '@/services/notifications';
import { accessToken } from '@/services/supabase';
import { deleteAllData } from '@/state/actions';

export type DeleteAccountResult = 'deleted' | 'offline' | 'signed_out' | 'error';

export async function deleteAccount(fetchImpl: typeof fetch = fetch): Promise<DeleteAccountResult> {
  const net = await NetInfo.fetch().catch(() => null);
  if (net && net.isConnected === false) return 'offline';
  const token = await accessToken().catch(() => null);
  if (!token) return 'signed_out';
  try {
    const res = await fetchImpl(`${API_BASE}/api/account`, { method: 'DELETE', headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } });
    if (!res.ok) return res.status === 401 ? 'signed_out' : 'error';
  } catch {
    return 'error';
  }
  // The account is gone: nothing of it may stay on the phone either.
  await cancelAllNotifications().catch(() => undefined);
  await deleteAllData();
  return 'deleted';
}
