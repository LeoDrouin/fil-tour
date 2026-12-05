/**
 * Date mode: while a date is on, Fil keeps an eye out. Pure helpers: when to ask
 * "all good?", what to send the trusted contact, topics to restart a quiet moment.
 * Nothing leaves the phone by itself: messages go through the phone's own
 * Messages app, sent by the user.
 */
import type { DatePlan, DateSafety, Message, Person } from './types';
import { TOPIC_LABEL, TOPICS, topicsIn, type TopicId } from './topics';
import { HOUR, MINUTE } from '@/utils/time';

/** First "all good?" this long after the date starts. */
export const CHECK_IN_AFTER_START = 2.5 * HOUR;
/** No answer to "all good?": a second, firmer reminder this long after. */
export const MISSED_CHECK_IN_AFTER = 30 * MINUTE;
/** The exit excuse arrives this long after asking for it. */
export const EXCUSE_DELAY = 60 * 1000;
/** Date mode turns itself off this long after the start (forgotten "I'm home"). */
export const LIVE_MAX = 12 * HOUR;
/** "All good, ask me later" pushes the next check-in back by one of these. */
export const SNOOZES = [30 * MINUTE, HOUR, 2 * HOUR] as const;

/** Date mode is on: started, not ended, not forgotten. */
export function isDateModeOn(d: DatePlan, now: Date): boolean {
  const s = d.safety;
  if (!s?.liveSince || s.homeAt || d.status === 'cancelled') return false;
  const start = Math.min(new Date(d.at).getTime(), new Date(s.liveSince).getTime());
  return now.getTime() - start < LIVE_MAX;
}

/** Turning date mode on: the first check-in comes 2½ h after the start, never in under 30 min. */
export function startDateMode(d: DatePlan, now: Date): DateSafety {
  const first = Math.max(new Date(d.at).getTime() + CHECK_IN_AFTER_START, now.getTime() + 30 * MINUTE);
  return { checkIn: d.safety?.checkIn ?? false, ...d.safety, liveSince: now.toISOString(), checkInAt: new Date(first).toISOString(), excuseAt: undefined, homeAt: undefined };
}

/** "All good": the next check-in moves later. */
export function snoozeCheckIn(s: DateSafety, ms: number, now: Date): DateSafety {
  return { ...s, checkInAt: new Date(now.getTime() + ms).toISOString() };
}

export function endDateMode(s: DateSafety, now: Date): DateSafety {
  return { ...s, homeAt: now.toISOString(), excuseAt: undefined };
}

/** A link that opens the position in any maps app (or a browser). */
export function mapsLink(lat: number, lng: number): string {
  return `https://maps.google.com/?q=${lat.toFixed(5)},${lng.toFixed(5)}`;
}

/** Phone numbers as the phone's apps want them: digits and a leading +. */
export function cleanPhone(phone: string): string {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/[^\d]/g, '');
  return trimmed.startsWith('+') ? `+${digits}` : digits;
}

export function validPhone(phone: string): boolean {
  const digits = cleanPhone(phone).replace('+', '');
  return digits.length >= 6 && digits.length <= 15;
}

export interface RescueTopic {
  id: TopicId;
  label: string;
  /** Their own words about it, from the messages, to bounce off; absent for a general topic. */
  quote?: string;
}

/**
 * Topics to restart a quiet moment: what they wrote about in the messages first
 * (most mentioned first, with their words), then general ones.
 */
export function rescueTopics(person: Pick<Person, 'messages'>, limit = 5): RescueTopic[] {
  const counts = new Map<TopicId, { n: number; quote: string }>();
  for (const m of person.messages as Message[]) {
    if (m.from !== 'them' || !m.text.trim()) continue;
    for (const id of topicsIn(m.text)) {
      const cur = counts.get(id);
      // The latest thing they said about it is the freshest to bring up.
      counts.set(id, { n: (cur?.n ?? 0) + 1, quote: m.text.trim() });
    }
  }
  const theirs = [...counts.entries()]
    .sort((a, b) => b[1].n - a[1].n || TOPICS.indexOf(a[0]) - TOPICS.indexOf(b[0]))
    .map(([id, v]): RescueTopic => ({ id, label: TOPIC_LABEL[id], quote: v.quote.length > 140 ? `${v.quote.slice(0, 139)}…` : v.quote }));
  const used = new Set(theirs.map((x) => x.id));
  const general = TOPICS.filter((id) => !used.has(id)).map((id): RescueTopic => ({ id, label: TOPIC_LABEL[id] }));
  return [...theirs, ...general].slice(0, limit);
}
