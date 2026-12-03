/**
 * Friendzone detector: does this conversation read romantic, friendly, or
 * somewhere in between? A transparent mix of observable clues (flirting, sweet
 * words, invitations taken or dodged, "buddy" talk, someone else mentioned),
 * each one shown with the words that triggered it. Never a verdict on feelings:
 * only what the messages suggest.
 */
import type { DatePlan, Message, Person } from './types';
import type { ConversationSignals } from './signals';
import { dateAsks, isFriendly, isProposal, isRomantic, isThirdParty } from './markers';
import { clamp, truncate } from './text';
import { labels, t, tn, type Key } from '@/i18n';

export type FriendzoneVerdict = 'unknown' | 'romantic' | 'ambiguous' | 'friendzone' | 'cold';

export interface Clue {
  good: boolean;
  text: string;
  /** Their words that show it. */
  quote?: string;
}

export interface FriendzoneReading {
  verdict: FriendzoneVerdict;
  /** 0 (friends) … 100 (romantic); null before there is enough to read. */
  score: number | null;
  title: string;
  detail: string;
  clues: Clue[];
  advice: { title: string; detail: string };
  /** A question for Ask Fil about it, in the user's words. */
  askFil: string;
}

export const FRIENDZONE_LABEL: Record<FriendzoneVerdict, string> = labels({
  unknown: 'fz.label.unknown',
  romantic: 'fz.label.romantic',
  ambiguous: 'fz.label.ambiguous',
  friendzone: 'fz.label.friendzone',
  cold: 'fz.label.cold',
});

const QUOTE_MAX = 90;
const q = (m: Message) => truncate(m.text, QUOTE_MAX);

export function analyzeFriendzone(person: Person, s: ConversationSignals, dates: DatePlan[]): FriendzoneReading {
  const name = person.name;
  const messages = [...person.messages].filter((m) => m.text.trim()).sort((a, b) => a.at.localeCompare(b.at));
  const theirs = messages.filter((m) => m.from === 'them');
  const mine = dates.filter((d) => d.personId === person.id);
  const done = mine.filter((d) => d.status === 'done');
  const goodDate = done.some((d) => d.debrief && (d.debrief.again === 'yes' || d.debrief.vibe >= 4));
  const badDate = done.some((d) => d.debrief?.again === 'no');
  const planned = mine.some((d) => d.status === 'planned');

  const base = { askFil: t('fz.askFil', { name }) };
  if (theirs.length < 4 && done.length === 0 && !planned) {
    return {
      ...base,
      verdict: 'unknown',
      score: null,
      title: t('fz.title.unknown'),
      detail: t('fz.detail.unknown', { name }),
      clues: [],
      advice: { title: t('fz.advice.unknown.title'), detail: t('fz.advice.unknown.body', { name }) },
    };
  }

  const flirt = s.metrics.flirt.value ?? 0;
  const warmth = s.metrics.warmth.value ?? 0;
  const romantic = theirs.filter((m) => isRomantic(m.text));
  const friendly = theirs.filter((m) => isFriendly(m.text));
  const third = theirs.filter((m) => isThirdParty(m.text));
  const proposals = theirs.filter((m) => isProposal(m.text));
  const asks = dateAsks(messages);
  const dodged = asks.filter((a) => a.outcome === 'dodged');
  const accepted = asks.filter((a) => a.outcome === 'accepted');
  const romRate = theirs.length ? romantic.length / theirs.length : 0;
  // A date you both want to repeat says more than any word: no "warm but no flirting" then.
  const warmNoFlirt = warmth >= 50 && flirt < 15 && romantic.length === 0 && !goodDate;
  const longNoFlirt = theirs.length >= 20 && flirt < 10 && romantic.length === 0 && proposals.length === 0 && accepted.length === 0;

  let score = 40;
  score += flirt * 0.3;
  score += Math.min(25, romRate * 100);
  if (proposals.length) score += 12;
  score += Math.min(20, accepted.length * 10);
  if (goodDate) score += 30;
  else if (done.length || planned) score += 10;
  score -= Math.min(36, friendly.length * 12);
  score -= Math.min(40, third.length * 20);
  score -= Math.min(30, dodged.length * 12);
  if (badDate) score -= 25;
  if (warmNoFlirt) score -= 10;
  if (longNoFlirt) score -= 10;
  score = Math.round(clamp(score, 0, 100));

  const friendEvidence = friendly.length + third.length + dodged.length + (badDate ? 1 : 0) + (longNoFlirt ? 1 : 0);
  const engagement = s.metrics.engagement.value ?? 50;
  let verdict: FriendzoneVerdict;
  if (score >= 62) verdict = 'romantic';
  else if (score < 40 && friendEvidence > 0) verdict = 'friendzone';
  else if (score < 45 && engagement < 40 && warmth < 35) verdict = 'cold';
  else verdict = 'ambiguous';

  const clues: Clue[] = [];
  if (goodDate) clues.push({ good: true, text: t('fz.clue.goodDate') });
  if (proposals[0]) clues.push({ good: true, text: t('fz.clue.proposes', { name }), quote: q(proposals[proposals.length - 1] ?? proposals[0]) });
  if (accepted[0]?.answer) clues.push({ good: true, text: tn('fz.clue.accepted.one', 'fz.clue.accepted.other', accepted.length, { name }), quote: q(accepted[accepted.length - 1]?.answer ?? accepted[0].answer) });
  if (romantic.length) clues.push({ good: true, text: t('fz.clue.sweet', { name }), quote: q(romantic[romantic.length - 1] ?? romantic[0]!) });
  else if (flirt >= 40) clues.push({ good: true, text: t('fz.clue.flirt', { name }) });
  if (third.length) clues.push({ good: false, text: t('fz.clue.third', { name }), quote: q(third[third.length - 1] ?? third[0]!) });
  if (dodged.length && dodged[0]?.answer) clues.push({ good: false, text: tn('fz.clue.dodged.one', 'fz.clue.dodged.other', dodged.length, { name }), quote: q(dodged[dodged.length - 1]?.answer ?? dodged[0].answer) });
  if (friendly.length) clues.push({ good: false, text: t('fz.clue.buddy', { name }), quote: q(friendly[friendly.length - 1] ?? friendly[0]!) });
  if (badDate) clues.push({ good: false, text: t('fz.clue.badDate') });
  if (longNoFlirt) clues.push({ good: false, text: t('fz.clue.longNoFlirt') });
  else if (warmNoFlirt) clues.push({ good: false, text: t('fz.clue.warmNoFlirt', { name }) });
  if (!clues.length) clues.push({ good: verdict !== 'cold', text: verdict === 'cold' ? t('fz.clue.cold', { name }) : t('fz.clue.neutral') });

  return {
    ...base,
    verdict,
    score,
    title: t(`fz.title.${verdict}` as Key),
    detail: t(`fz.detail.${verdict}` as Key, { name }),
    clues: clues.slice(0, 6),
    advice: { title: t(`fz.advice.${verdict}.title` as Key), detail: t(`fz.advice.${verdict}.body` as Key, { name }) },
  };
}
