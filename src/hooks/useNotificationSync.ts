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
  const contactName = useProfileStore((s) => s.profile.trustedContact?.name);
  const plan = useMemo(() => planNotifications(readings, dates, prefs, now, contactName), [readings, dates, prefs, now, contactName]);
  const planRef = useRef(plan);
  planRef.current = plan;

  // Debounced resync whenever the plan changes.
  const signature = plan.map((p) => `${p.id}@${p.at.getTime()}`).join('|');
  useEffect(() => {
    const t = setTimeout(() => {
      // Notifications off: only date mode's, which the user turned on for a date in progress.
      if (!prefs.enabled && planRef.current.length === 0) void cancelAllNotifications();
      else void syncNotifications(planRef.current);
    }, 1500);
    return () => clearTimeout(t);
  }, [signature, prefs.enabled]);

  // Always flush when the app goes to the background; and again on coming back,
  // so a permission turned on in the settings meanwhile (exact times on Android)
  // applies to what is already scheduled.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if ((s === 'background' || s === 'active') && (prefs.enabled || planRef.current.length > 0)) void syncNotifications(planRef.current);
    });
    return () => sub.remove();
  }, [prefs.enabled]);
}
