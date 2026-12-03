/**
 * When to write: the part of the day when the other person answers the
 * fastest, or failing that, when they write the most. Needs real times.
 */
import type { Message } from './types';
import { formatMins } from './signals';
import { median } from './text';
import { MINUTE } from '@/utils/time';
import { labels, t } from '@/i18n';

export const SLOTS = ['morning', 'lunch', 'afternoon', 'evening', 'night', 'late'] as const;
export type Slot = (typeof SLOTS)[number];

export const SLOT_LABEL: Record<Slot, string> = labels({
  morning: 'slot.morning',
  lunch: 'slot.lunch',
  afternoon: 'slot.afternoon',
  evening: 'slot.evening',
  night: 'slot.night',
  late: 'slot.late',
});

export const SLOT_SHORT: Record<Slot, string> = labels({
  morning: 'slot.morning.short',
  lunch: 'slot.lunch.short',
  afternoon: 'slot.afternoon.short',
  evening: 'slot.evening.short',
  night: 'slot.night.short',
  late: 'slot.late.short',
});

export function slotOf(date: Date): Slot {
  const h = date.getHours();
  if (h >= 6 && h < 11) return 'morning';
  if (h >= 11 && h < 14) return 'lunch';
  if (h >= 14 && h < 18) return 'afternoon';
  if (h >= 18 && h < 22) return 'evening';
  if (h >= 22 || h < 2) return 'night';
  return 'late';
}

export interface SlotStat {
  slot: Slot;
  /** Their messages in this part of the day. */
  messages: number;
  /** Share of the busiest part of the day, 0..1. */
  activity: number;
  /** Their usual delay when the user writes in this part of the day. */
  replyMins: number | null;
}

export interface BestTime {
  best: Slot | null;
  reason: 'fastest' | 'active' | null;
  /** The best part of the day is now. */
  isNow: boolean;
  /** They write mostly on weekends, or mostly on weekdays. */
  week: 'weekend' | 'weekday' | null;
  title: string;
  detail: string;
  slots: SlotStat[];
}

const MIN_MESSAGES = 6;

export function analyzeBestTime(input: Message[], name: string, now: Date): BestTime {
  const messages = [...input].filter((m) => m.text.trim()).sort((a, b) => a.at.localeCompare(b.at));
  const theirs = messages.filter((m) => m.from === 'them' && m.timeKnown);
  if (theirs.length < MIN_MESSAGES) {
    return { best: null, reason: null, isNow: false, week: null, title: t('best.title.unknown'), detail: t('best.detail.unknown', { name }), slots: [] };
  }

  const count = new Map<Slot, number>();
  const delays = new Map<Slot, number[]>();
  for (const m of theirs) {
    const s = slotOf(new Date(m.at));
    count.set(s, (count.get(s) ?? 0) + 1);
  }
  messages.forEach((m, i) => {
    const prev = messages[i - 1];
    if (!prev || m.from !== 'them' || prev.from !== 'me' || !m.timeKnown || !prev.timeKnown) return;
    const s = slotOf(new Date(prev.at));
    delays.set(s, [...(delays.get(s) ?? []), (new Date(m.at).getTime() - new Date(prev.at).getTime()) / MINUTE]);
  });

  const max = Math.max(...SLOTS.map((s) => count.get(s) ?? 0));
  const slots: SlotStat[] = SLOTS.map((slot) => {
    const d = delays.get(slot) ?? [];
    return { slot, messages: count.get(slot) ?? 0, activity: max ? (count.get(slot) ?? 0) / max : 0, replyMins: d.length >= 2 ? median(d) : null };
  });

  let best: Slot | null = null;
  let reason: BestTime['reason'] = null;
  const timed = slots.filter((s) => s.replyMins !== null);
  if (timed.length >= 2) {
    best = [...timed].sort((a, b) => (a.replyMins ?? 0) - (b.replyMins ?? 0) || b.messages - a.messages)[0]?.slot ?? null;
    reason = 'fastest';
  }
  if (!best) {
    const busiest = [...slots].sort((a, b) => b.messages - a.messages)[0];
    if (busiest && busiest.messages >= 3) {
      best = busiest.slot;
      reason = 'active';
    }
  }

  let week: BestTime['week'] = null;
  if (theirs.length >= 8) {
    const weekend = theirs.filter((m) => [0, 6].includes(new Date(m.at).getDay())).length / theirs.length;
    if (weekend >= 0.55) week = 'weekend';
    else if (weekend <= 0.1) week = 'weekday';
  }

  if (!best) {
    return { best: null, reason: null, isNow: false, week, title: t('best.title.unknown'), detail: t('best.detail.spread', { name }), slots };
  }
  const stat = slots.find((s) => s.slot === best);
  const detail =
    reason === 'fastest' && stat?.replyMins != null
      ? t('best.detail.fastest', { name, time: formatMins(stat.replyMins) })
      : t('best.detail.active', { name });
  return {
    best,
    reason,
    isNow: slotOf(now) === best,
    week,
    title: t('best.title', { slot: SLOT_LABEL[best] }),
    detail: week ? `${detail} ${t(week === 'weekend' ? 'best.weekend' : 'best.weekday', { name })}` : detail,
    slots,
  };
}
