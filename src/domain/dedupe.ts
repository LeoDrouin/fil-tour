/**
 * Which incoming messages are already saved. Screenshots overlap and the same
 * chat gets pasted twice, so imports skip what they repeat; but people do send
 * "haha" or "ok" more than once, so a message is only a repeat when it is part
 * of an overlap (same messages, same order), or read at the same time.
 */
import { isCutText, messageKey } from './text';
import type { Message } from './types';

const TAIL = 60;
/** Two timed readings of one message can't be further apart than this. */
const SAME_MESSAGE_MS = 10 * 60_000;
/** The same text typed again this fast is a double tap. */
const DOUBLE_TAP_MS = 3000;

interface Seen {
  id: string;
  from: Message['from'];
  key: string;
  cut: boolean;
  at: number;
  timed: boolean;
}

const seen = (m: Message): Seen => ({ id: m.id, from: m.from, key: messageKey(m.text), cut: isCutText(m.text), at: Date.parse(m.at), timed: m.timeKnown });

/** 'same', 'completes' (the saved copy was cut off, this one is whole), or null. */
function compare(saved: Seen, incoming: Seen): 'same' | 'completes' | null {
  if (saved.from !== incoming.from) return null;
  if (saved.timed && incoming.timed && Math.abs(saved.at - incoming.at) > SAME_MESSAGE_MS) return null;
  if (saved.key === incoming.key) return 'same';
  // Only part of it was visible this time: it is already saved in full.
  if (incoming.cut && incoming.key.length >= 8 && saved.key.includes(incoming.key)) return 'same';
  // Saved cut off before, visible in full now.
  if (saved.cut && !incoming.cut && saved.key.length >= 8 && incoming.key.includes(saved.key)) return 'completes';
  return null;
}

export interface Merge {
  fresh: Message[];
  /** Saved messages whose cut-off text is now known in full: id -> full text. */
  completed: Map<string, string>;
}

export function mergeIncoming(existing: readonly Message[], incoming: readonly Message[]): Merge {
  const completed = new Map<string, string>();
  if (incoming.length === 0) return { fresh: [], completed };

  // Typed by hand in the conversation: always new, unless it's a double tap.
  if (incoming.every((m) => m.source === 'manual')) {
    const last = existing[existing.length - 1];
    const fresh = incoming.filter(
      (m, i) => !(i === 0 && last && last.from === m.from && messageKey(last.text) === messageKey(m.text) && Math.abs(Date.parse(m.at) - Date.parse(last.at)) < DOUBLE_TAP_MS),
    );
    return { fresh, completed };
  }

  const tail = existing.slice(-TAIL).map(seen);
  const inc = incoming.map(seen);

  // The longest run of incoming messages, from the first, that repeats saved ones in order:
  // either it runs into the end of what's saved (overlapping screenshots), or the whole
  // import is already there (pasted twice). A single message only counts at the very end,
  // so a "haha" sent again days later is kept.
  let skip = 0;
  let skipFrom = -1;
  for (let s = 0; s < tail.length; s++) {
    let j = 0;
    while (j < inc.length && s + j < tail.length && compare(tail[s + j]!, inc[j]!)) j++;
    const reachesEnd = s + j === tail.length;
    const coversAll = j === inc.length && inc.length >= 2;
    if (j > skip && (reachesEnd || coversAll)) {
      skip = j;
      skipFrom = s;
    }
  }
  for (let j = 0; j < skip; j++) {
    const saved = tail[skipFrom + j]!;
    if (compare(saved, inc[j]!) === 'completes') completed.set(saved.id, incoming[j]!.text.trim());
  }

  // Past the overlap:
  // - a message read at the same time as a saved one is that message (screenshots out of order);
  // - a cut-off fragment ("…the end of it") of a saved message is that message, wherever it is;
  // - a whole message that a saved fragment was cut from completes it.
  const fresh = incoming.slice(skip).filter((m, i) => {
    const me = inc[skip + i]!;
    for (const saved of tail) {
      const match = compare(saved, me);
      if (!match) continue;
      if (match === 'completes') {
        completed.set(saved.id, m.text.trim());
        saved.key = me.key;
        saved.cut = false;
        return false;
      }
      if (me.cut && me.key !== saved.key) return false;
      if (me.timed && saved.timed && Math.abs(saved.at - me.at) <= 2 * 60_000) return false;
    }
    return true;
  });
  return { fresh, completed };
}
