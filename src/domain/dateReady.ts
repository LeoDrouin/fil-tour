/**
 * Is it a good moment to suggest meeting? A 0–100 gauge from the energy of
 * the conversation, its warmth, how much has been said, whether they talk
 * about meeting themselves, and how earlier invitations went.
 */
import type { DatePlan, Person } from './types';
import type { ConversationSignals } from './signals';
import type { FriendzoneReading } from './friendzone';
import { dateAsks, isMeeting, isProposal } from './markers';
import { clamp } from './text';
import { isUpcomingDate } from './dateWindow';
import { t, type Key } from '@/i18n';

export type DateReadyLevel = 'unknown' | 'not_yet' | 'soon' | 'now' | 'planned';

export interface DateReadiness {
  level: DateReadyLevel;
  score: number | null;
  title: string;
  detail: string;
  reasons: { good: boolean; text: string }[];
}

export function dateReadiness(person: Person, s: ConversationSignals, fz: FriendzoneReading, dates: DatePlan[], now: Date): DateReadiness {
  const name = person.name;
  const upcoming = dates.find((d) => d.personId === person.id && isUpcomingDate(d, now));
  if (upcoming) {
    return { level: 'planned', score: 100, title: t('ready.title.planned'), detail: t('ready.detail.planned', { name }), reasons: [] };
  }
  const messages = [...person.messages].filter((m) => m.text.trim()).sort((a, b) => a.at.localeCompare(b.at));
  const theirs = messages.filter((m) => m.from === 'them');
  if (theirs.length < 3) {
    return { level: 'unknown', score: null, title: t('ready.title.unknown'), detail: t('ready.detail.unknown', { name }), reasons: [] };
  }

  const engagement = s.metrics.engagement.value ?? 50;
  const momentum = s.metrics.momentum.value ?? engagement;
  const romantic = fz.score ?? 50;
  const theyProposed = theirs.some((m) => isProposal(m.text));
  const theyMention = theirs.some((m) => isMeeting(m.text));
  const asks = dateAsks(messages);
  const dodged = asks.filter((a) => a.outcome === 'dodged').length;
  const length = Math.min(1, messages.length / 20);
  const quiet = s.whoseTurn === 'them' && s.silenceHours !== null && s.silenceHours > 72;

  let score = engagement * 0.35 + momentum * 0.2 + romantic * 0.2 + length * 100 * 0.1 + (theyProposed ? 100 : theyMention ? 70 : 40) * 0.15;
  score -= Math.min(30, dodged * 15);
  if (quiet) score -= 15;
  score = Math.round(clamp(score, 0, 100));

  const reasons: DateReadiness['reasons'] = [];
  if (theyProposed) reasons.push({ good: true, text: t('ready.r.theyProposed', { name }) });
  else if (theyMention) reasons.push({ good: true, text: t('ready.r.theyMention', { name }) });
  if (engagement >= 60) reasons.push({ good: true, text: t('ready.r.engaged', { name }) });
  else if (engagement < 40) reasons.push({ good: false, text: t('ready.r.lowEngagement', { name }) });
  if (fz.verdict === 'romantic') reasons.push({ good: true, text: t('ready.r.romantic') });
  else if (fz.verdict === 'friendzone') reasons.push({ good: false, text: t('ready.r.friendly') });
  if (messages.length < 10) reasons.push({ good: false, text: t('ready.r.short') });
  else if (messages.length >= 20) reasons.push({ good: true, text: t('ready.r.long') });
  if (dodged) reasons.push({ good: false, text: t(dodged > 1 ? 'ready.r.dodgedMany' : 'ready.r.dodged', { name, count: dodged }) });
  if (quiet) reasons.push({ good: false, text: t('ready.r.quiet', { name }) });
  if (s.momentum === 'rising') reasons.push({ good: true, text: t('ready.r.rising') });

  const level: DateReadyLevel = score >= 65 ? 'now' : score >= 45 ? 'soon' : 'not_yet';
  return { level, score, title: t(`ready.title.${level}` as Key), detail: t(`ready.detail.${level}` as Key, { name }), reasons: reasons.slice(0, 5) };
}
