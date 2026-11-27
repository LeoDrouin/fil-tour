/**
 * One shared definition of where a planned date sits in time, so the home
 * brief, the Dates tab, stages and next moves never disagree.
 */
import type { DatePlan } from './types';
import { HOUR, relativeFuture, startOfDay } from '@/utils/time';
import { t } from '@/i18n';

/** A date is treated as "happening now" for this long after its start. */
export const DATE_LIVE_HOURS = 2;

const at = (d: DatePlan) => new Date(d.at).getTime();

/** Planned and not over yet (includes a date in progress). */
export function isUpcomingDate(d: DatePlan, now: Date): boolean {
  return d.status === 'planned' && at(d) > now.getTime() - DATE_LIVE_HOURS * HOUR;
}

/** Started less than DATE_LIVE_HOURS ago. */
export function isLiveDate(d: DatePlan, now: Date): boolean {
  return isUpcomingDate(d, now) && at(d) <= now.getTime();
}

/** Over, but no debrief yet. */
export function needsDebrief(d: DatePlan, now: Date): boolean {
  return d.status === 'planned' && !isUpcomingDate(d, now);
}

/** "tomorrow at 19:30", or "happening now" while the date is in progress. */
export function dateWhenLabel(d: DatePlan, now: Date): string {
  return isLiveDate(d, now) ? t('date.happeningNow') : relativeFuture(d.at, now);
}

/** "Today", "Tomorrow", "In 3 days", or "Happening now": the big countdown on a date. */
export function dateCountdown(d: DatePlan, now: Date): string {
  if (isLiveDate(d, now)) return t('date.happeningNow');
  const days = Math.round((startOfDay(new Date(d.at)).getTime() - startOfDay(now).getTime()) / (24 * HOUR));
  if (days <= 0) return t('date.today');
  if (days === 1) return t('date.tomorrow');
  return t('date.inDays', { count: days });
}

export function byDateAsc(a: DatePlan, b: DatePlan): number {
  return at(a) - at(b);
}
