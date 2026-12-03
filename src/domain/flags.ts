/**
 * Red and green flags: patterns worth noticing in how the other person writes.
 * Each comes with what triggered it, in hedged words. Money requests and
 * pressure come first: they are about the user's safety.
 */
import type { DatePlan, Message, Person } from './types';
import type { ConversationSignals } from './signals';
import { asksMoney, dateAsks, isLoveBomb, isPressure, isProposal, isRomantic, mentionsEx } from './markers';
import { truncate, wordCount } from './text';
import { DAY, HOUR, MINUTE } from '@/utils/time';
import { t, type Key } from '@/i18n';

export type FlagId =
  | 'money'
  | 'pressure'
  | 'love_bombing'
  | 'breadcrumbing'
  | 'hot_cold'
  | 'dodging'
  | 'late_night'
  | 'one_word'
  | 'ex_talk'
  | 'met'
  | 'proposes'
  | 'curious'
  | 'consistent'
  | 'long_replies'
  | 'initiates'
  | 'flirts';

export interface Flag {
  id: FlagId;
  kind: 'red' | 'green';
  title: string;
  detail: string;
  quote?: string;
}

const RED: readonly FlagId[] = ['money', 'pressure', 'love_bombing', 'breadcrumbing', 'hot_cold', 'dodging', 'late_night', 'one_word', 'ex_talk'];

/** Minutes they took to answer each of the user's messages (times known on both). */
export function theirReplyDelays(messages: Message[]): number[] {
  const out: number[] = [];
  messages.forEach((m, i) => {
    const prev = messages[i - 1];
    if (!prev || m.from !== 'them' || prev.from !== 'me' || !m.timeKnown || !prev.timeKnown) return;
    out.push((new Date(m.at).getTime() - new Date(prev.at).getTime()) / MINUTE);
  });
  return out;
}

export function detectFlags(person: Person, s: ConversationSignals, dates: DatePlan[]): Flag[] {
  const name = person.name;
  const messages = [...person.messages].filter((m) => m.text.trim()).sort((a, b) => a.at.localeCompare(b.at));
  const theirs = messages.filter((m) => m.from === 'them');
  const flags: Flag[] = [];
  const add = (id: FlagId, params: Record<string, string | number> = {}, quote?: Message) =>
    flags.push({
      id,
      kind: RED.includes(id) ? 'red' : 'green',
      title: t(`flag.${id}.title` as Key),
      detail: t(`flag.${id}.body` as Key, { name, ...params }),
      ...(quote ? { quote: truncate(quote.text, 90) } : {}),
    });

  const money = theirs.find((m) => asksMoney(m.text));
  if (money) add('money', {}, money);
  const pressure = theirs.find((m) => isPressure(m.text));
  if (pressure) add('pressure', {}, pressure);

  // Love bombing: very strong words in the first days or the first messages.
  const first = messages[0];
  const early = theirs.find((m, i) => isLoveBomb(m.text) && (i < 12 || (first && m.timeKnown && first.timeKnown && new Date(m.at).getTime() - new Date(first.at).getTime() < 4 * DAY)));
  if (early) add('love_bombing', {}, early);

  const proposes = theirs.filter((m) => isProposal(m.text));
  const timedTheirs = theirs.filter((m) => m.timeKnown);
  const firstTimed = messages.find((m) => m.timeKnown);
  const lastTimed = [...messages].reverse().find((m) => m.timeKnown);
  const spanDays = firstTimed && lastTimed ? (new Date(lastTimed.at).getTime() - new Date(firstTimed.at).getTime()) / DAY : 0;

  // Breadcrumbing: short, question-less messages that reappear after silences, and never a plan.
  const comebacks = messages.filter((m, i) => {
    const prev = messages[i - 1];
    return m.from === 'them' && prev && m.timeKnown && prev.timeKnown && new Date(m.at).getTime() - new Date(prev.at).getTime() >= 48 * HOUR;
  }).length;
  if (theirs.length >= 4 && spanDays >= 7 && s.theirAvgWords <= 7 && s.theirQuestionRate < 0.2 && proposes.length === 0 && comebacks >= 2) add('breadcrumbing');

  // Hot and cold: some answers within the hour, others after a day or more.
  const delays = theirReplyDelays(messages);
  const fast = delays.filter((d) => d <= 60).length;
  const slow = delays.filter((d) => d >= 24 * 60).length;
  if (delays.length >= 5 && fast >= 2 && slow >= 2) add('hot_cold');

  const dodged = dateAsks(messages).filter((a) => a.outcome === 'dodged');
  if (dodged.length >= 2) add('dodging', { count: dodged.length }, dodged[dodged.length - 1]?.answer ?? undefined);

  if (timedTheirs.length >= 6) {
    const late = timedTheirs.filter((m) => {
      const h = new Date(m.at).getHours();
      return h >= 22 || h < 4;
    }).length;
    if (late / timedTheirs.length >= 0.7) add('late_night');
  }

  if (theirs.length >= 6 && theirs.filter((m) => wordCount(m.text) <= 2).length / theirs.length >= 0.6) add('one_word');

  const ex = theirs.filter((m) => mentionsEx(m.text));
  if (ex.length >= 3) add('ex_talk', {}, ex[ex.length - 1]);

  // Green flags.
  if (dates.some((d) => d.personId === person.id && d.status === 'done')) add('met');
  if (proposes.length) add('proposes', {}, proposes[proposes.length - 1]);
  if (theirs.length >= 4 && s.theirQuestionRate >= 0.35) add('curious');
  if (delays.length >= 4 && s.theirReplyMins !== null && s.theirReplyMins <= 120 && s.replyTrend !== 'slower' && slow === 0) add('consistent');
  if (theirs.length >= 4 && s.theirAvgWords >= 8 && s.theirAvgWords >= s.myAvgWords * 0.8) add('long_replies');
  if (s.initiativeShare !== null && s.initiativeShare >= 0.45) add('initiates');
  const sweet = theirs.filter((m) => isRomantic(m.text));
  if (!early && ((s.metrics.flirt.value ?? 0) >= 40 || sweet.length >= 2)) add('flirts', {}, sweet[sweet.length - 1]);

  return flags;
}
