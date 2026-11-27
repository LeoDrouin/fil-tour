import type { DatePlan, Person, StageId } from './types';
import { analyzeSignals, type ConversationSignals } from './signals';
import { analyzeGhosting, type GhostAnalysis } from './ghosting';
import { computeNextMove, type NextMove } from './nextMove';
import { deriveStage } from './stage';
import { byDateAsc, isUpcomingDate } from './dateWindow';

/** Everything the app knows about one person, derived in a single pass. */
export interface PersonReading {
  person: Person;
  signals: ConversationSignals;
  ghost: GhostAnalysis;
  stage: StageId;
  move: NextMove;
  upcomingDate: DatePlan | null;
}

export function readPerson(person: Person, dates: DatePlan[], now: Date): PersonReading {
  const signals = analyzeSignals(person.messages, now);
  const ghost = analyzeGhosting(signals, person.name);
  const stage = deriveStage(person, signals, ghost, dates, now);
  const move = computeNextMove(person, signals, ghost, dates, now);
  const upcomingDate = dates.filter((d) => d.personId === person.id && isUpcomingDate(d, now)).sort(byDateAsc)[0] ?? null;
  return { person, signals, ghost, stage, move, upcomingDate };
}

export function readAll(people: Person[], dates: DatePlan[], now: Date): PersonReading[] {
  return people.map((p) => readPerson(p, dates, now));
}
