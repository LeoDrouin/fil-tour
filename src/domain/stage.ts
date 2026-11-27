import type { DatePlan, Person, StageId } from './types';
import type { ConversationSignals } from './signals';
import type { GhostAnalysis } from './ghosting';
import type { Tone } from '@/design/colors';
import { isUpcomingDate } from './dateWindow';
import { labels } from '@/i18n';

export const STAGE_LABEL: Record<StageId, string> = labels({
  new: 'stage.new',
  talking: 'stage.talking',
  warming: 'stage.warming',
  date_planned: 'stage.date_planned',
  dating: 'stage.dating',
  cooling: 'stage.cooling',
  quiet: 'stage.quiet',
  archived: 'stage.archived',
});

export const STAGE_TONE: Record<StageId, Tone> = {
  new: 'muted',
  talking: 'primary',
  warming: 'accent',
  date_planned: 'secondary',
  dating: 'positive',
  cooling: 'warning',
  quiet: 'negative',
  archived: 'muted',
};

/** Orbit on the social map: 0 = closest to you. */
export const STAGE_ORBIT: Record<StageId, 0 | 1 | 2> = {
  dating: 0,
  date_planned: 0,
  warming: 1,
  talking: 1,
  new: 2,
  cooling: 2,
  quiet: 2,
  archived: 2,
};

export function deriveStage(
  person: Person,
  signals: ConversationSignals,
  ghost: GhostAnalysis,
  dates: DatePlan[],
  now: Date,
): StageId {
  if (person.archived) return 'archived';
  if (person.stagePin) return person.stagePin;
  const mine = dates.filter((d) => d.personId === person.id);
  if (mine.some((d) => isUpcomingDate(d, now))) return 'date_planned';
  const goodDates = mine.filter((d) => d.status === 'done' && (d.debrief?.again ?? 'maybe') !== 'no');
  if (ghost.level === 'high') return 'quiet';
  if (goodDates.length > 0) return ghost.level === 'elevated' ? 'cooling' : 'dating';
  if (ghost.level === 'elevated') return 'cooling';
  if (signals.count === 0) return 'new';
  // A long silence cools things down whoever owes the next message: a chat left
  // unanswered for two weeks isn't "heating up", even if they wrote last.
  if (signals.silenceHours !== null && signals.silenceHours > 24 * 10) return 'quiet';
  if (signals.silenceHours !== null && signals.silenceHours > 24 * 4) return 'cooling';
  if ((signals.metrics.engagement.value ?? 0) >= 62 && signals.theirCount >= 4) return 'warming';
  if (signals.theirCount >= 1 && signals.myCount >= 1) return 'talking';
  return 'new';
}
