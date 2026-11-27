/**
 * Local notifications. Fil has no access to dating apps, so every
 * notification is scheduled on device from the user's own data.
 */
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type { PlannedNotification } from '@/domain/notifyPlan';

export const notificationsSupported = Platform.OS === 'ios' || Platform.OS === 'android';

let configured = false;

export function configureNotifications(): void {
  if (!notificationsSupported || configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    Notifications.setNotificationChannelAsync('fil', {
      name: 'Fil',
      importance: Notifications.AndroidImportance.DEFAULT,
      lightColor: '#B794FF',
    }).catch(() => undefined);
  }
}

export async function notificationPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  if (!notificationsSupported) return 'denied';
  try {
    const { status } = await Notifications.getPermissionsAsync();
    return status;
  } catch {
    return 'denied';
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (!notificationsSupported) return false;
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.status === 'granted') return true;
    if (!current.canAskAgain) return false;
    const next = await Notifications.requestPermissionsAsync();
    return next.status === 'granted';
  } catch {
    return false;
  }
}

/** Replaces every scheduled Fil notification with the given plan. */
export async function syncNotifications(plan: PlannedNotification[]): Promise<void> {
  if (!notificationsSupported) return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (plan.length === 0) return;
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') return;
    for (const n of plan.slice(0, 40)) {
      await Notifications.scheduleNotificationAsync({
        identifier: n.id,
        content: { title: n.title, body: n.body, data: { path: n.path } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.at, channelId: 'fil' },
      });
    }
  } catch {
    // Scheduling is best-effort; the app remains fully usable without it.
  }
}

export async function cancelAllNotifications(): Promise<void> {
  if (!notificationsSupported) return;
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
}
