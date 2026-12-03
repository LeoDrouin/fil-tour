/**
 * The Radar: everything that says where the user stands with someone, in one
 * pass, and the ranking of everyone by how interested they seem.
 */
import type { DatePlan } from './types';
import type { PersonReading } from './reading';
import { analyzeFriendzone, type FriendzoneReading } from './friendzone';
import { analyzeInvestment, type Investment } from './investment';
import { detectFlags, type Flag } from './flags';
import { analyzeBestTime, type BestTime } from './bestTime';
import { doubleTextAdvice, type DoubleText } from './doubleText';
import { dateReadiness, type DateReadiness } from './dateReady';
import { analyzeTopics, type TopicsReading } from './topics';

export interface Radar {
  friendzone: FriendzoneReading;
  investment: Investment;
  flags: Flag[];
  bestTime: BestTime;
  doubleText: DoubleText;
  ready: DateReadiness;
  topics: TopicsReading;
  /** How interested they seem overall, 0..100, for the ranking; null when it's too early. */
  score: number | null;
}

export function readRadar(reading: PersonReading, dates: DatePlan[], now: Date): Radar {
  const { person, signals: s } = reading;
  const friendzone = analyzeFriendzone(person, s, dates);
  const ready = dateReadiness(person, s, friendzone, dates, now);
  const engagement = s.metrics.engagement.value;
  const score =
    engagement === null
      ? null
      : Math.round(engagement * 0.4 + (s.metrics.momentum.value ?? engagement) * 0.25 + (friendzone.score ?? 50) * 0.2 + (ready.score ?? 50) * 0.15);
  return {
    friendzone,
    investment: analyzeInvestment(person.messages, s, person.name),
    flags: detectFlags(person, s, dates),
    bestTime: analyzeBestTime(person.messages, person.name, now),
    doubleText: doubleTextAdvice(s, person.name),
    ready,
    topics: analyzeTopics(person.messages),
    score,
  };
}

export interface RankedPerson {
  reading: PersonReading;
  radar: Radar;
}

/**
 * Everyone still in play, the most interested first; people too new to read
 * come last, newest first. Examples count only when they're all there is.
 */
export function rankPeople(readings: PersonReading[], dates: DatePlan[], now: Date): RankedPerson[] {
  const active = readings.filter((r) => !r.person.archived);
  const real = active.filter((r) => !r.person.isSample);
  const pool = real.length ? real : active;
  return pool
    .map((reading) => ({ reading, radar: readRadar(reading, dates, now) }))
    .sort((a, b) => {
      if (a.radar.score === null && b.radar.score === null) return b.reading.person.updatedAt.localeCompare(a.reading.person.updatedAt);
      if (a.radar.score === null) return 1;
      if (b.radar.score === null) return -1;
      return b.radar.score - a.radar.score;
    });
}

/** Red flags across everyone, the safety ones first: for the Radar tab. */
export function radarAlerts(ranked: RankedPerson[]): { reading: PersonReading; flag: Flag }[] {
  const order = ['money', 'pressure', 'love_bombing', 'breadcrumbing', 'dodging', 'hot_cold', 'late_night', 'one_word', 'ex_talk'];
  return ranked
    .flatMap((r) => r.radar.flags.filter((f) => f.kind === 'red').map((flag) => ({ reading: r.reading, flag })))
    .sort((a, b) => order.indexOf(a.flag.id) - order.indexOf(b.flag.id));
}
