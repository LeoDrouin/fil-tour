/**
 * Ready-to-send messages to confirm a planned date, written on the phone
 * from the date itself, so confirming never depends on the AI being up.
 */
import type { DatePlan, ReplyStyle } from './types';
import { clock, startOfDay, weekday, shortDate } from '@/utils/time';
import { atPlace, getLanguage, t, type Key } from '@/i18n';

export interface ConfirmMessage {
  style: ReplyStyle;
  label: string;
  why: string;
  text: string;
}

const DAY = 24 * 60 * 60 * 1000;

/** "tonight at 19:30", "tomorrow at 19:30", "Thursday at 19:30", "12 Mar at 19:30" ("le 12 mars à 19:30"). */
export function whenPhrase(iso: string, now: Date): string {
  const then = new Date(iso);
  const time = clock(iso);
  const days = Math.round((startOfDay(then).getTime() - startOfDay(now).getTime()) / DAY);
  if (days <= 0) return then.getHours() >= 17 ? t('time.tonightAt', { time }) : t('time.todayAt', { time });
  if (days === 1) return t('time.tomorrowAt', { time });
  if (days < 7) return t('time.dayAt', { day: weekday(iso, true), time });
  // A date further out reads "le 1er déc." in French, never "pour 1 déc.".
  const day = getLanguage() === 'fr' && then.getDate() === 1 ? shortDate(iso).replace(/^1(?=\D)/, '1er') : shortDate(iso);
  return t('time.dateAt', { day, time });
}

const lowerFirst = (s: string) => s.charAt(0).toLocaleLowerCase() + s.slice(1);

const VARIANTS: { style: ReplyStyle; key: 'simple' | 'warm' | 'playful' }[] = [
  { style: 'safe', key: 'simple' },
  { style: 'playful', key: 'warm' },
  { style: 'bold', key: 'playful' },
];

export function confirmMessages(name: string, date: Pick<DatePlan, 'at' | 'activity' | 'place'>, now: Date): ConfirmMessage[] {
  const params = {
    name,
    when: whenPhrase(date.at, now),
    place: atPlace(date.place),
    // The activity sits mid-sentence: "Still good for sushi?", not "for Sushi?".
    activity: lowerFirst(date.activity.trim()) || t('confirm.ourDate'),
  };
  return VARIANTS.map(({ style, key }) => ({
    style,
    label: t(`confirm.label.${key}` as Key),
    why: t(`confirm.why.${key}` as Key),
    text: t(`confirm.msg.${key}` as Key, params),
  }));
}
