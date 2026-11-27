/**
 * Did it work? Follows what happened after the user wrote: a reply from the
 * other person, or silence. Messages sent from a Fil suggestion carry their
 * style, so Fil can learn which kind of message actually gets answers.
 */
import type { CopiedSuggestion, Message, Person, ReplyStyle } from './types';
import { REPLY_STYLES } from './types';
import { normText } from './text';
import { DAY } from '@/utils/time';

/** A message left unanswered this long counts as no reply. */
const WAIT = 2 * DAY;
/** Below this many answered-or-not messages, a rate means nothing. */
export const MIN_OUTCOMES = 3;

export interface Tally {
  sent: number;
  replied: number;
}

export interface Outcomes {
  fil: Tally;
  own: Tally;
  byStyle: Record<ReplyStyle, Tally>;
}

/** Marks the user's messages that match a suggestion they copied for this person. */
export function tagFromFil(messages: Message[], copied: readonly CopiedSuggestion[], personId: string): Message[] {
  if (copied.length === 0) return messages;
  const styles = new Map<string, ReplyStyle>();
  for (const c of copied) if (!c.personId || c.personId === personId) styles.set(normText(c.text), c.style);
  return messages.map((m) => {
    if (m.from !== 'me' || m.fil) return m;
    const style = styles.get(normText(m.text));
    return style ? { ...m, fil: style } : m;
  });
}

const empty = (): Tally => ({ sent: 0, replied: 0 });

/**
 * Each run of the user's messages is one attempt; it worked when the other
 * person wrote next. The last run is left out while it is still recent, or
 * when its time is unknown.
 */
export function replyOutcomes(people: readonly Person[], now: Date): Outcomes {
  const out: Outcomes = { fil: empty(), own: empty(), byStyle: { safe: empty(), playful: empty(), bold: empty() } };
  for (const p of people) {
    if (p.isSample) continue;
    const msgs = p.messages;
    let i = 0;
    while (i < msgs.length) {
      if (msgs[i]!.from !== 'me') {
        i++;
        continue;
      }
      let style: ReplyStyle | undefined;
      let last = msgs[i]!;
      while (i < msgs.length && msgs[i]!.from === 'me') {
        last = msgs[i]!;
        style = last.fil ?? style;
        i++;
      }
      const replied = i < msgs.length;
      if (!replied && (!last.timeKnown || now.getTime() - new Date(last.at).getTime() < WAIT)) continue;
      const tallies = style ? [out.fil, out.byStyle[style]] : [out.own];
      for (const tally of tallies) {
        tally.sent++;
        if (replied) tally.replied++;
      }
    }
  }
  return out;
}

export function rate(t: Tally): number | null {
  return t.sent >= MIN_OUTCOMES ? t.replied / t.sent : null;
}

/** The suggestion style that gets answered most, once there is enough evidence. */
export function worksBest(o: Outcomes): ReplyStyle | null {
  let best: ReplyStyle | null = null;
  let bestRate = -1;
  for (const s of REPLY_STYLES) {
    const r = rate(o.byStyle[s]);
    if (r !== null && r > bestRate) {
      best = s;
      bestRate = r;
    }
  }
  return best;
}
