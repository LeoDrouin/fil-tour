/**
 * The month in review ("Wrapped"): what the user's dating month looked like,
 * as a card they can share. The shared text never names anyone.
 */
import type { DatePlan, Message, Person } from './types';
import { median } from './text';
import { formatMins } from './signals';
import { t, tn } from '@/i18n';
import { DAY, MINUTE, monthName, weekday as weekdayName } from '@/utils/time';

const EMOJI_RE = /\p{Extended_Pictographic}(?:️)?(?:‍\p{Extended_Pictographic}(?:️)?)*/gu;

export interface Wrapped {
  /** First day of the month, local time. */
  month: Date;
  label: string;
  hasData: boolean;
  sent: number;
  received: number;
  conversations: number;
  newPeople: number;
  dates: number;
  activeDays: number;
  /** Longest run of days in a row with a message sent. */
  streak: number;
  /** Weekday the user wrote the most, as a word ("Saturday"). */
  bestDay: string | null;
  topEmoji: string | null;
  /** The person most talked with this month. */
  topPerson: { id: string; name: string; messages: number } | null;
  /** The user's usual reply time this month. */
  myReply: string | null;
  /** Times Fil's AI helped this month. */
  filHelps: number;
  takeaway: string;
}

export function monthStart(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

/** When a message happened, as far as the app knows: its own time, or when it was added. */
function whenOf(m: Message): number | null {
  if (m.timeKnown) return new Date(m.at).getTime();
  return m.addedAt ? new Date(m.addedAt).getTime() : null;
}

function monthLabel(month: Date): string {
  const s = `${monthName(month.getMonth(), true)} ${month.getFullYear()}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function buildWrapped(people: Person[], dates: DatePlan[], aiEntries: readonly { createdAt: string }[], month: Date): Wrapped {
  const from = monthStart(month).getTime();
  const to = addMonths(month, 1).getTime();
  const inMonth = (ms: number | null) => ms !== null && ms >= from && ms < to;
  const real = people.filter((p) => !p.isSample);

  let sent = 0;
  let received = 0;
  const days = new Set<string>();
  const weekday = new Array<number>(7).fill(0);
  const emoji = new Map<string, number>();
  const perPerson = new Map<string, number>();
  const myDelays: number[] = [];

  for (const p of real) {
    const msgs = [...p.messages].sort((a, b) => a.at.localeCompare(b.at));
    msgs.forEach((m, i) => {
      const when = whenOf(m);
      if (!inMonth(when) || when === null) return;
      perPerson.set(p.id, (perPerson.get(p.id) ?? 0) + 1);
      if (m.from === 'them') {
        received++;
        return;
      }
      sent++;
      days.add(dayKey(when));
      weekday[new Date(when).getDay()] = (weekday[new Date(when).getDay()] ?? 0) + 1;
      for (const e of m.text.match(EMOJI_RE) ?? []) emoji.set(e, (emoji.get(e) ?? 0) + 1);
      const prev = msgs[i - 1];
      if (prev && prev.from === 'them' && prev.timeKnown && m.timeKnown) myDelays.push((new Date(m.at).getTime() - new Date(prev.at).getTime()) / MINUTE);
    });
  }

  // Longest run of consecutive days with a message sent.
  let streak = 0;
  let run = 0;
  for (let ms = from; ms < to; ms += DAY) {
    // Midday avoids daylight-saving days of 23 or 25 hours.
    const day = new Date(new Date(ms).getFullYear(), new Date(ms).getMonth(), new Date(ms).getDate(), 12).getTime();
    run = days.has(dayKey(day)) ? run + 1 : 0;
    streak = Math.max(streak, run);
  }

  const conversations = perPerson.size;
  const newPeople = real.filter((p) => inMonth(new Date(p.createdAt).getTime())).length;
  const ids = new Set(real.map((p) => p.id));
  const monthDates = dates.filter((d) => ids.has(d.personId) && d.status !== 'cancelled' && inMonth(new Date(d.at).getTime())).length;
  const filHelps = aiEntries.filter((e) => inMonth(new Date(e.createdAt).getTime())).length;

  const topDay = weekday.reduce((best, n, i) => (n > (weekday[best] ?? 0) ? i : best), 0);
  // 1 January 2023 was a Sunday: day i of that week has getDay() === i.
  const bestDay = sent > 0 ? weekdayName(new Date(2023, 0, 1 + topDay).toISOString(), true) : null;
  const topEmojiEntry = [...emoji.entries()].sort((a, b) => b[1] - a[1])[0];
  const topEntry = [...perPerson.entries()].sort((a, b) => b[1] - a[1])[0];
  const top = topEntry ? real.find((p) => p.id === topEntry[0]) : undefined;
  const myMedian = median(myDelays);

  // Fil's help alone is no month of dating: a card of zeros would say nothing.
  const hasData = sent + received + monthDates + newPeople > 0;
  let takeaway: string;
  if (!hasData) takeaway = t('wrapped.take.empty');
  else if (monthDates >= 2) takeaway = t('wrapped.take.dates', { count: monthDates });
  else if (monthDates === 1) takeaway = t('wrapped.take.oneDate');
  else if (sent >= received * 1.6 && sent >= 10) takeaway = t('wrapped.take.gave');
  else if (conversations >= 5) takeaway = t('wrapped.take.busy', { count: conversations });
  else if (streak >= 5) takeaway = t('wrapped.take.streak', { count: streak });
  else takeaway = t('wrapped.take.calm');

  return {
    month: monthStart(month),
    label: monthLabel(monthStart(month)),
    hasData,
    sent,
    received,
    conversations,
    newPeople,
    dates: monthDates,
    activeDays: days.size,
    streak,
    bestDay,
    topEmoji: topEmojiEntry?.[0] ?? null,
    topPerson: top && topEntry ? { id: top.id, name: top.name, messages: topEntry[1] } : null,
    myReply: myMedian !== null ? formatMins(myMedian) : null,
    filHelps,
    takeaway,
  };
}

/** The months that have something to show, newest first, always including this one. */
export function wrappedMonths(people: Person[], dates: DatePlan[], now: Date): Date[] {
  const current = monthStart(now);
  let earliest = current.getTime();
  for (const p of people) {
    if (p.isSample) continue;
    for (const m of p.messages) {
      const w = whenOf(m);
      if (w !== null && w < earliest) earliest = w;
    }
    earliest = Math.min(earliest, new Date(p.createdAt).getTime());
  }
  for (const d of dates) earliest = Math.min(earliest, new Date(d.at).getTime());
  const out: Date[] = [];
  for (let m = current; m.getTime() >= monthStart(new Date(earliest)).getTime() && out.length < 24; m = addMonths(m, -1)) out.push(m);
  return out;
}

/** The card as text to share: numbers only, never a name. */
export function wrappedShareText(w: Wrapped): string {
  const lines = [
    t('wrapped.share.head', { month: w.label }),
    `• ${tn('wrapped.share.sent.one', 'wrapped.share.sent.other', w.sent)} · ${tn('wrapped.share.received.one', 'wrapped.share.received.other', w.received)}`,
    `• ${tn('wrapped.share.convs.one', 'wrapped.share.convs.other', w.conversations)}`,
    w.dates ? `• ${tn('wrapped.share.dates.one', 'wrapped.share.dates.other', w.dates)}` : null,
    w.streak >= 2 ? `• ${t('wrapped.share.streak', { count: w.streak })}` : null,
    w.topEmoji ? `• ${t('wrapped.share.emoji', { emoji: w.topEmoji })}` : null,
    w.bestDay ? `• ${t('wrapped.share.day', { day: w.bestDay })}` : null,
    '',
    w.takeaway,
  ];
  return lines.filter((l): l is string => l !== null).join('\n');
}
