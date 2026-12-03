import { useMemo } from 'react';
import { readAll, readPerson, type PersonReading } from '@/domain/reading';
import { buildBrief, type DailyBrief } from '@/domain/brief';
import { deriveFilPresence, type FilPresence } from '@/domain/filMood';
import { buildInsights, type Insights } from '@/domain/insights';
import { buildWeekGoals, type WeekGoals } from '@/domain/goals';
import { radarAlerts, rankPeople, readRadar, type Radar, type RankedPerson } from '@/domain/radar';
import { usePeopleStore } from '@/state/peopleStore';
import { useDatesStore } from '@/state/datesStore';
import { useHistoryStore } from '@/state/historyStore';
import { useProfileStore } from '@/state/profileStore';
import { useNow } from './useNow';
import type { DatePlan, Person } from '@/domain/types';
import { getLanguage, type Lang } from '@/i18n';

/** Last computed readings, shared by every screen that renders the same inputs. */
let cache: { people: Person[]; dates: DatePlan[]; now: Date; lang: Lang; readings: PersonReading[] } | null = null;

function sharedReadings(people: Person[], dates: DatePlan[], now: Date): PersonReading[] {
  // Readings carry translated texts, so a language change must recompute them.
  const lang = getLanguage();
  if (cache && cache.people === people && cache.dates === dates && cache.now === now && cache.lang === lang) return cache.readings;
  const readings = readAll(people, dates, now);
  cache = { people, dates, now, lang, readings };
  return readings;
}

export function useReadings(): { readings: PersonReading[]; now: Date } {
  const people = usePeopleStore((s) => s.people);
  const dates = useDatesStore((s) => s.dates);
  const now = useNow();
  const readings = useMemo(() => sharedReadings(people, dates, now), [people, dates, now]);
  return { readings, now };
}

export function useReading(personId: string | undefined): PersonReading | null {
  const person = usePeopleStore((s) => (personId ? s.people.find((p) => p.id === personId) : undefined));
  const dates = useDatesStore((s) => s.dates);
  const now = useNow();
  return useMemo(() => (person ? readPerson(person, dates, now) : null), [person, dates, now]);
}

export function useBrief(): { brief: DailyBrief; presence: FilPresence; readings: PersonReading[]; now: Date } {
  const { readings, now } = useReadings();
  const dates = useDatesStore((s) => s.dates);
  return useMemo(() => {
    const brief = buildBrief(readings, dates, now);
    const presence = deriveFilPresence(readings, brief, dates, now);
    return { brief, presence, readings, now };
  }, [readings, dates, now]);
}

export function useInsights(): Insights {
  const { readings, now } = useReadings();
  const dates = useDatesStore((s) => s.dates);
  const style = useProfileStore((s) => s.profile.style);
  return useMemo(() => buildInsights(readings, dates, style, now), [readings, dates, style, now]);
}

/** This week's goals and streak, from the user's own activity. */
/** Fil's AI work: saved results plus its answers in the Ask Fil chat. */
export function useAIActivity(): readonly { createdAt: string }[] {
  const entries = useHistoryStore((s) => s.entries);
  const chat = useHistoryStore((s) => s.chat);
  return useMemo(() => [...entries, ...chat.filter((turn) => turn.role === 'fil').map((turn) => ({ createdAt: turn.at }))], [entries, chat]);
}

export function useWeekGoals(): WeekGoals {
  const people = usePeopleStore((s) => s.people);
  const dates = useDatesStore((s) => s.dates);
  const aiEntries = useAIActivity();
  const now = useNow();
  return useMemo(() => buildWeekGoals({ people, dates, aiEntries }, now), [people, dates, aiEntries, now]);
}

/** Where the user stands with one person (friendzone, investment, flags…). */
export function useRadar(personId: string | undefined): { reading: PersonReading; radar: Radar } | null {
  const reading = useReading(personId);
  const dates = useDatesStore((s) => s.dates);
  const now = useNow();
  return useMemo(() => (reading ? { reading, radar: readRadar(reading, dates, now) } : null), [reading, dates, now]);
}

/** Everyone ranked by how interested they seem, and the red flags across them. */
export function useRanking(): { ranked: RankedPerson[]; alerts: ReturnType<typeof radarAlerts>; now: Date } {
  const { readings, now } = useReadings();
  const dates = useDatesStore((s) => s.dates);
  return useMemo(() => {
    const ranked = rankPeople(readings, dates, now);
    return { ranked, alerts: radarAlerts(ranked), now };
  }, [readings, dates, now]);
}
