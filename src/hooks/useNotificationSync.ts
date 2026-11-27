import { useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';
import { planNotifications } from '@/domain/notifyPlan';
import { cancelAllNotifications, syncNotifications } from '@/services/notifications';
import { useDatesStore } from '@/state/datesStore';
import { useProfileStore } from '@/state/profileStore';
import { useReadings } from './useReadings';

/** Keeps scheduled local notifications in line with the user's data and prefs. */
export function useNotificationSync(): void {
  const { readings, now } = useReadings();
  const dates = useDatesStore((s) => s.dates);
  const prefs = useProfileStore((s) => s.profile.notifications);
  const plan = useMemo(() => planNotifications(readings, dates, prefs, now), [readings, dates, prefs, now]);
  const planRef = useRef(plan);
  planRef.current = plan;

  // Debounced resync whenever the plan changes.
  const signature = plan.map((p) => `${p.id}@${p.at.getTime()}`).join('|');
  useEffect(() => {
    const t = setTimeout(() => {
      if (!prefs.enabled) void cancelAllNotifications();
      else void syncNotifications(planRef.current);
    }, 1500);
    return () => clearTimeout(t);
  }, [signature, prefs.enabled]);

  // Always flush when the app goes to the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background' && prefs.enabled) void syncNotifications(planRef.current);
    });
    return () => sub.remove();
  }, [prefs.enabled]);
}
