import type { DatePlan, Message, Person } from '../types';

export const NOW = new Date('2026-09-30T15:00:00Z');
const MIN = 60_000;

let n = 0;
export function msg(from: 'me' | 'them', minutesAgo: number, text: string, timeKnown = true): Message {
  n += 1;
  return { id: `m${n}`, from, text, at: new Date(NOW.getTime() - minutesAgo * MIN).toISOString(), timeKnown, source: 'manual' };
}

export function person(messages: Message[], patch: Partial<Person> = {}): Person {
  return {
    id: patch.id ?? 'p1',
    name: 'Emma',
    source: 'hinge',
    channel: 'hinge',
    archived: false,
    notes: '',
    messages,
    memories: [],
    events: [],
    hue: 0,
    createdAt: new Date(NOW.getTime() - 10 * 24 * 60 * MIN).toISOString(),
    updatedAt: NOW.toISOString(),
    ...patch,
  };
}

export function date(patch: Partial<DatePlan> & Pick<DatePlan, 'at'>): DatePlan {
  return { id: 'd1', personId: 'p1', activity: 'Drinks', place: 'Bar', notes: '', status: 'planned', createdAt: NOW.toISOString(), ...patch };
}

/** An engaged conversation: long, curious, warm replies that arrive fast. */
export function engagedThread(): Message[] {
  const out: Message[] = [];
  for (let i = 0; i < 8; i++) {
    const base = (8 - i) * 180;
    out.push(msg('me', base + 40, `Question number ${i}? I was curious about your weekend plans`));
    out.push(msg('them', base, `Haha that is such a good question! I went hiking with friends and it was amazing, what about you? 😄`));
  }
  return out;
}

/** A fading conversation: replies get slower and shorter, then silence after my messages. */
export function fadingThread(): Message[] {
  return [
    msg('me', 9 * 1440, 'Hey! How was your trip?'),
    msg('them', 9 * 1440 - 10, 'It was incredible, we saw so many places and ate way too much, what have you been up to lately?'),
    msg('me', 8 * 1440, 'Mostly work, but I tried that ramen place you mentioned. So good'),
    msg('them', 8 * 1440 - 20, 'Oh nice!! Which dish did you get? The spicy one is my favorite honestly'),
    msg('me', 6 * 1440, 'The spicy one of course. Want to go together sometime?'),
    msg('them', 5 * 1440, 'maybe'),
    msg('me', 4 * 1440, 'How is your week going?'),
    msg('them', 3 * 1440, 'busy'),
    msg('me', 2 * 1440, 'Hope it calms down soon!'),
    msg('me', 1440, 'Hey?'),
  ];
}
