/**
 * Turns the day and clock labels read off a screenshot ("Yesterday", "Mon",
 * "21:14") into real timestamps, and keeps a conversation's times ordered when
 * only some messages carry one.
 */
import { MINUTE } from '@/utils/time';

const DAY = 24 * 60 * MINUTE;
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

/** A label like "21:14" or "9:05". */
function parseClock(time: string): { h: number; m: number } | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  return h < 24 && m < 60 ? { h, m } : null;
}

/**
 * The AI is asked for English codes ("today", "mon"), but it sometimes copies
 * the label shown on the screenshot instead ("Hier", "Lundi", "Monday").
 */
const DAY_ALIASES: Record<string, string> = {
  "aujourd'hui": 'today',
  auj: 'today',
  hier: 'yesterday',
  ...Object.fromEntries(
    [
      ['sun', 'sunday', 'dim', 'dimanche'],
      ['mon', 'monday', 'lun', 'lundi'],
      ['tue', 'tuesday', 'mar', 'mardi'],
      ['wed', 'wednesday', 'mer', 'mercredi'],
      ['thu', 'thursday', 'jeu', 'jeudi'],
      ['fri', 'friday', 'ven', 'vendredi'],
      ['sat', 'saturday', 'sam', 'samedi'],
    ].flatMap(([code, ...names]) => names.map((n) => [n, code!])),
  ),
};

function normalizeDay(day: string): string {
  const d = day
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’`]/g, "'")
    .replace(/\.$/, '');
  return DAY_ALIASES[d] ?? d;
}

/** Midnight of the day a label points to, or null when it can't be placed. */
function dayStart(day: string, now: Date): Date | null {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const d = normalizeDay(day);
  if (d === 'today') return today;
  if (d === 'yesterday') return new Date(today.getTime() - DAY);
  const weekday = WEEKDAYS.indexOf(d as (typeof WEEKDAYS)[number]);
  if (weekday >= 0) {
    // Chat apps name the weekday for the last week, after "Today" and "Yesterday".
    const back = (today.getDay() - weekday + 7) % 7 || 7;
    const out = new Date(today);
    out.setDate(out.getDate() - back);
    return out;
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (iso) {
    const out = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return Number.isNaN(out.getTime()) ? null : out;
  }
  return null;
}

/**
 * Resolves one message's labels to an ISO time. Needs a clock: a day alone
 * isn't precise enough for reply-speed signals. A clock with no day is taken
 * as today, or yesterday when that would be in the future.
 */
export function resolveStamp(day: string | null | undefined, time: string | null | undefined, now: Date): string | undefined {
  if (!time) return undefined;
  const clock = parseClock(time);
  if (!clock) return undefined;
  const start = day ? dayStart(day, now) : dayStart('today', now);
  if (!start) return undefined;
  const at = new Date(start);
  at.setHours(clock.h, clock.m, 0, 0);
  const slack = 5 * MINUTE;
  if (at.getTime() > now.getTime() + slack) {
    if (day) return undefined;
    at.setDate(at.getDate() - 1);
  }
  return at.toISOString();
}

/**
 * Gives every message a time while keeping order. Known times are kept unless
 * they go backwards; the rest are spread between their known neighbours, or a
 * minute apart around them, never past `now`. `known` flags real times.
 */
export function fillTimes(times: (string | undefined)[], now: Date): { at: string; known: boolean }[] {
  const n = times.length;
  const ms: (number | null)[] = [];
  let last = -Infinity;
  for (const t of times) {
    const v = t ? new Date(t).getTime() : NaN;
    if (Number.isFinite(v) && v >= last && v <= now.getTime() + 5 * MINUTE) {
      ms.push(v);
      last = v;
    } else ms.push(null);
  }

  const knownIdx = ms.flatMap((v, i) => (v === null ? [] : [i]));
  if (knownIdx.length === 0) {
    const base = now.getTime() - n * MINUTE;
    return times.map((_, i) => ({ at: new Date(base + i * MINUTE).toISOString(), known: false }));
  }

  const out = ms.slice();
  const first = knownIdx[0]!;
  const lastKnown = knownIdx[knownIdx.length - 1]!;
  for (let i = 0; i < first; i++) out[i] = ms[first]! - (first - i) * MINUTE;
  for (let k = 0; k < knownIdx.length - 1; k++) {
    const a = knownIdx[k]!;
    const b = knownIdx[k + 1]!;
    for (let i = a + 1; i < b; i++) out[i] = ms[a]! + ((ms[b]! - ms[a]!) * (i - a)) / (b - a);
  }
  const tail = n - 1 - lastKnown;
  if (tail > 0) {
    const room = Math.max(0, now.getTime() - ms[lastKnown]!);
    const step = Math.min(MINUTE, room / tail);
    for (let i = lastKnown + 1; i < n; i++) out[i] = ms[lastKnown]! + (i - lastKnown) * step;
  }
  return out.map((v, i) => ({ at: new Date(Math.round(v!)).toISOString(), known: ms[i] !== null }));
}
