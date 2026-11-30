import { useEffect } from 'react';
import { AppState } from 'react-native';
import { activityAvailable, touchActivity } from '@/services/activity';
import { useAccountStore } from '@/state/accountStore';

/** One signal a minute while the app is open; the server ignores closer ones. */
export const ACTIVITY_INTERVAL_MS = 60_000;

/**
 * While signed in and in the foreground, tells the server the app is open
 * (see src/services/activity.ts): once on arrival, then every minute. Stops in
 * the background, so "online" and minutes spent mean the app was really open.
 */
export function useActivity(): void {
  const userId = useAccountStore((s) => s.userId);

  useEffect(() => {
    if (!userId || !activityAvailable()) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const stop = () => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    const start = () => {
      stop();
      void touchActivity(true);
      timer = setInterval(() => void touchActivity(false), ACTIVITY_INTERVAL_MS);
    };
    // Web pages report "active" while visible, like the app in the foreground.
    if (AppState.currentState === 'active' || AppState.currentState == null) start();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        if (timer === undefined) start();
      } else stop();
    });
    return () => {
      stop();
      sub.remove();
    };
  }, [userId]);
}
