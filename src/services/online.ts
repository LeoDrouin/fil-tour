/**
 * Is the device offline? One answer for the whole app.
 *
 * Phones (the apps): NetInfo, as before.
 * Browsers: the browser's own `navigator.onLine`, which flips the moment the
 * connection comes back. NetInfo on the web listens to `navigator.connection`
 * changes only, which browsers don't send when the network goes or returns
 * (computers never; phones not reliably): its answer stayed "offline" for up to
 * a few seconds after the connection was back, and Fil refused to call the AI
 * ("Tu es hors ligne") while online. startWebOnlineEvents() also refreshes
 * NetInfo on the browser's online / offline events, so the offline banners
 * and everything listening to NetInfo follow at once.
 */
import { Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';

export async function deviceOffline(): Promise<boolean> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') return !navigator.onLine;
  const net = await NetInfo.fetch().catch(() => null);
  return !!net && net.isConnected === false;
}

let started = false;
export function startWebOnlineEvents(): void {
  if (started || Platform.OS !== 'web' || typeof window === 'undefined') return;
  started = true;
  const refresh = (): void => {
    void NetInfo.refresh().catch(() => undefined);
  };
  window.addEventListener('online', refresh);
  window.addEventListener('offline', refresh);
}
