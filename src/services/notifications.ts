/**
 * Local notifications. Fil has no access to dating apps, so every
 * notification is scheduled on device from the user's own data.
 *
 * Computer (web): the browser's notifications. A web page can't schedule
 * them for later on its own, so they are shown while Fil is open (a tab, or
 * the installed app's window, even in the background).
 */
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type { PlannedNotification } from '@/domain/notifyPlan';

const native = Platform.OS === 'ios' || Platform.OS === 'android';
const web = Platform.OS === 'web' && typeof window !== 'undefined' && 'Notification' in window;

export const notificationsSupported = native || web;
/** On a computer, notifications only come while Fil is open (see above). */
export const notificationsOnlyWhileOpen = web;

/* ------------------------------------------------------------- computer */

let openPath: ((path: string) => void) | null = null;
/** What to do when a notification is clicked on a computer (open its page). */
export function onWebNotificationOpen(handler: ((path: string) => void) | null): void {
  openPath = handler;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();
/** setTimeout's longest wait (~24.8 days); later ones are planned again before then. */
const MAX_WAIT = 2_147_000_000;
/** A computer asleep past the time: a notification over an hour late isn't shown. */
const TOO_LATE_MS = 60 * 60 * 1000;

function clearWebTimers(): void {
  timers.forEach((timer) => clearTimeout(timer));
  timers.clear();
}

function showWeb(n: PlannedNotification): void {
  try {
    const shown = new Notification(n.title, { body: n.body, icon: '/icons/icon-192.png', tag: n.id });
    shown.onclick = () => {
      window.focus();
      if (n.path) openPath?.(n.path);
      shown.close();
    };
  } catch {
    // Some browsers only allow notifications from a service worker: nothing shown then.
  }
}

function scheduleWeb(plan: PlannedNotification[]): void {
  clearWebTimers();
  if (Notification.permission !== 'granted') return;
  const now = Date.now();
  for (const n of plan.slice(0, 40)) {
    const wait = n.at.getTime() - now;
    if (wait > MAX_WAIT) continue;
    timers.set(
      n.id,
      setTimeout(() => {
        timers.delete(n.id);
        if (Date.now() - n.at.getTime() <= TOO_LATE_MS) showWeb(n);
      }, Math.max(0, wait)),
    );
  }
}

let configured = false;

/** Date mode's notifications: they must be noticed (a banner and a sound, even with Fil open). */
const SAFETY_CHANNEL = 'fil-safety';
const isSafety = (kind: string | undefined) => kind === 'safety_live' || kind === 'safety_check';

export function configureNotifications(): void {
  if (!native || configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: isSafety((notification.request.content.data as { kind?: string } | undefined)?.kind),
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    Notifications.setNotificationChannelAsync('fil', {
      name: 'Fil',
      importance: Notifications.AndroidImportance.DEFAULT,
      lightColor: '#B794FF',
    }).catch(() => undefined);
    // Safety: a banner over any app, a sound and a vibration.
    Notifications.setNotificationChannelAsync(SAFETY_CHANNEL, {
      name: 'Mode date',
      description: 'Tout va bien ?, ton excuse pour partir, ton retour',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [0, 400, 200, 400],
      lightColor: '#B794FF',
    }).catch(() => undefined);
  }
}

export async function notificationPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  if (web) return Notification.permission === 'default' ? 'undetermined' : Notification.permission;
  if (!notificationsSupported) return 'denied';
  try {
    const { status } = await Notifications.getPermissionsAsync();
    return status;
  } catch {
    return 'denied';
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (web) {
    try {
      if (Notification.permission === 'granted') return true;
      if (Notification.permission === 'denied') return false;
      return (await Notification.requestPermission()) === 'granted';
    } catch {
      return false;
    }
  }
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
  if (web) return scheduleWeb(plan);
  if (!notificationsSupported) return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (plan.length === 0) return;
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') return;
    for (const n of plan.slice(0, 40)) {
      const safety = isSafety(n.kind);
      await Notifications.scheduleNotificationAsync({
        identifier: n.id,
        content: { title: n.title, body: n.body, data: { path: n.path, kind: n.kind }, ...(safety ? { sound: 'default', priority: Notifications.AndroidNotificationPriority.MAX } : {}) },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.at, channelId: safety ? SAFETY_CHANNEL : 'fil' },
      });
    }
  } catch {
    // Scheduling is best-effort; the app remains fully usable without it.
  }
}

export async function cancelAllNotifications(): Promise<void> {
  if (web) return clearWebTimers();
  if (!notificationsSupported) return;
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
}
