import { useEffect } from 'react';
import { AppState } from 'react-native';
import NetInfo, { useNetInfo } from '@react-native-community/netinfo';

/** How often the connection is checked again while the app is open. */
export const ONLINE_RECHECK_MS = 5000;

/**
 * True unless the device reports it is definitely offline.
 * Android doesn't always tell the app when the connection goes (airplane mode
 * was only noticed at the next AI request), so it is asked again every few
 * seconds while the app is in front, and when it comes back. A fresh answer
 * reaches every NetInfo listener, e.g. Ask Fil's resend once back online.
 */
export function useOnline(): boolean {
  const info = useNetInfo();
  useEffect(() => {
    const recheck = () => {
      if (AppState.currentState !== 'background') void NetInfo.refresh().catch(() => undefined);
    };
    const timer = setInterval(recheck, ONLINE_RECHECK_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') recheck();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  return info.isConnected !== false;
}
