import type { DatePlan, Person, TimelineKind } from './types';
import type { GhostAnalysis } from './ghosting';
import { truncate } from './text';
import { shortDate } from '@/utils/time';
import { labels, t, quote } from '@/i18n';

export interface TimelineEntry {
  id: string;
  kind: TimelineKind;
  title: string;
  note?: string;
  at: string;
  /** Derived entries cannot be edited or deleted. */
  derived: boolean;
  /** Upcoming entries render in the future section. */
  future: boolean;
}

export const TIMELINE_LABEL: Record<TimelineKind, string> = labels({
  matched: 'timeline.matched',
  first_message: 'timeline.first_message',
  moved_platform: 'timeline.moved_platform',
  number_shared: 'timeline.number_shared',
  date: 'timeline.date',
  slowdown: 'timeline.slowdown',
  notable: 'timeline.notable',
  note: 'timeline.note',
  planned: 'timeline.planned',
});

function ordinal(i: number): string {
  if (i === 0) return t('timeline.ord1');
  if (i === 1) return t('timeline.ord2');
  if (i === 2) return t('timeline.ord3');
  return t('timeline.ordN', { count: i + 1 });
}

/** How far behind the real time the app's shared clock (useNow) can be. */
const CLOCK_LAG_MS = 60_000;

export function buildTimeline(person: Person, dates: DatePlan[], ghost: GhostAnalysis, now: Date): TimelineEntry[] {
  // `now` is the app's shared clock, up to a minute behind: a moment added just now isn't upcoming.
  const entries: TimelineEntry[] = person.events.map((e) => ({ ...e, derived: false, future: new Date(e.at).getTime() > now.getTime() + CLOCK_LAG_MS }));

  const msgs = [...person.messages].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  const first = msgs[0];
  if (first && first.timeKnown) {
    entries.push({
      id: `first-${person.id}`,
      kind: 'first_message',
      title: first.from === 'me' ? t('timeline.firstByMe') : t('timeline.firstByThem', { name: person.name }),
      note: quote(truncate(first.text, 80)),
      at: first.at,
      derived: true,
      future: false,
    });
  }

  for (const m of msgs) {
    if (!m.starred) continue;
    entries.push({
      id: `star-${m.id}`,
      kind: 'notable',
      title: m.from === 'me' ? t('timeline.youSaid') : t('timeline.theySaid', { name: person.name }),
      note: quote(truncate(m.text, 110)),
      at: m.at,
      derived: true,
      future: false,
    });
  }

  const personDates = dates.filter((d) => d.personId === person.id && d.status !== 'cancelled');
  const sorted = [...personDates].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  sorted.forEach((d, i) => {
    const ord = ordinal(i);
    const future = new Date(d.at).getTime() > now.getTime();
    entries.push({
      id: `date-${d.id}`,
      kind: future ? 'planned' : 'date',
      title: future ? t('timeline.datePlannedTitle', { ordinal: ord }) : t('timeline.dateTitle', { ordinal: ord }),
      note: [d.activity, d.place, d.debrief ? t('timeline.vibe', { vibe: d.debrief.vibe }) : ''].filter(Boolean).join(' · '),
      at: d.at,
      derived: true,
      future,
    });
  });

  if ((ghost.level === 'elevated' || ghost.level === 'high') && msgs.length) {
    const last = msgs[msgs.length - 1];
    if (last) {
      entries.push({
        id: `slow-${person.id}`,
        kind: 'slowdown',
        title: t('timeline.slowTitle'),
        note: t('timeline.slowNote', { date: shortDate(last.at) }),
        at: new Date(Math.min(now.getTime(), new Date(last.at).getTime() + 60_000)).toISOString(),
        derived: true,
        future: false,
      });
    }
  }

  return entries.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
}
