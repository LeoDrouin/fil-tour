/** Time helpers. All functions take `now` explicitly so they stay pure and testable. */
import { t, tn, type Key } from '@/i18n';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export function hoursBetween(a: string | number | Date, b: string | number | Date): number {
  return (new Date(b).getTime() - new Date(a).getTime()) / HOUR;
}

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, days: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + days);
  return x;
}

export function isSameDay(a: Date, b: Date): boolean {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}

/** "8 min ago", "3 h ago", "yesterday", "4 days ago", "12 Mar". */
export function relativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const diff = now.getTime() - then.getTime();
  // The app's shared clock ticks once a minute: something saved since is up to a
  // minute 'ahead' of it, and was still made just now.
  if (diff < -MINUTE) return relativeFuture(iso, now);
  if (diff < MINUTE) return t('time.justNow');
  if (diff < HOUR) return t('time.minAgo', { count: Math.round(diff / MINUTE) });
  if (diff < DAY && isSameDay(then, now)) return t('time.hAgo', { count: Math.round(diff / HOUR) });
  const days = Math.round((startOfDay(now).getTime() - startOfDay(then).getTime()) / DAY);
  if (days === 1) return t('time.yesterday');
  if (days < 7) return t('time.daysAgo', { count: days });
  if (days < 30) return t('time.weeksAgo', { count: Math.round(days / 7) });
  return shortDate(iso);
}

/** "in 40 min", "tonight at 20:00", "tomorrow at 19:30", "Fri at 19:30", "12 Mar at 19:30". */
export function relativeFuture(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const diff = then.getTime() - now.getTime();
  if (diff <= 0) return relativeTime(iso, now);
  if (diff < HOUR) return t('time.inMin', { count: Math.max(1, Math.round(diff / MINUTE)) });
  const days = Math.round((startOfDay(then).getTime() - startOfDay(now).getTime()) / DAY);
  const time = clock(iso);
  if (days === 0) return then.getHours() >= 17 ? t('time.tonightAt', { time }) : t('time.todayAt', { time });
  if (days === 1) return t('time.tomorrowAt', { time });
  if (days < 7) return t('time.dayAt', { day: weekday(iso), time });
  return t('time.dayAt', { day: shortDate(iso), time });
}

export function clock(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const list = (key: Key): string[] => t(key).split(',');

export function weekday(iso: string, long = false): string {
  const d = new Date(iso).getDay();
  return list(long ? 'time.weekdaysLong' : 'time.weekdays')[d] ?? '';
}

export function monthName(month: number, long = false): string {
  return list(long ? 'time.monthsLong' : 'time.months')[month] ?? '';
}

/** Monday-first one-letter day initials. */
export function weekInitials(): string[] {
  return list('time.weekHead');
}

export function shortDate(iso: string): string {
  const d = new Date(iso);
  return t('time.shortDate', { day: d.getDate(), month: monthName(d.getMonth()) });
}

/** "Wednesday 30 Sep" / "Mercredi 30 sept." */
export function longDate(iso: string): string {
  const d = new Date(iso);
  const s = t('time.longDate', { weekday: weekday(iso, true), day: d.getDate(), month: monthName(d.getMonth()) });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h < 5) return t('time.upLate');
  if (h < 12) return t('time.morning');
  if (h < 18) return t('time.afternoon');
  return t('time.evening');
}

/** "2 h", "3 days" — compact durations for signals. */
export function durationLabel(hours: number): string {
  if (hours < 1) return t('time.min', { count: Math.max(1, Math.round(hours * 60)) });
  if (hours < 36) return t('time.h', { count: Math.round(hours) });
  const days = Math.round(hours / 24);
  return tn('time.day', 'time.days', days);
}
