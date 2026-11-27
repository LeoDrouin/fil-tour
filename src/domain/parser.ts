/**
 * Conversation text parser.
 *
 * Accepts what people actually paste: WhatsApp exports (Android and iOS),
 * "Name: message" transcripts, time-prefixed lines, and multi-line messages.
 * Unlabeled text is kept as "unknown speaker" lines so the user can assign
 * them with a tap instead of the app guessing silently.
 */
import type { Message, Speaker } from './types';
import { fillTimes } from './stamps';
import { makeId } from '@/utils/id';

export interface ParsedLine {
  speaker: string;
  text: string;
  at?: string;
}

export interface ParseResult {
  lines: ParsedLine[];
  /** Distinct labeled speakers in order of appearance. */
  speakers: string[];
  /** The speaker that most likely is the user (e.g. "Me", "You"), if any. */
  guessedMe: string | null;
  /** True when every line carries a real timestamp. */
  timed: boolean;
}

export const UNKNOWN_SPEAKER = '?';

const ME_ALIASES = new Set(['me', 'you', 'moi', 'myself', 'i', 'yo', 'ich', 'you (me)', 'me (you)']);

// [12/03/2026, 21:14:05] Name: text   (iOS WhatsApp)
const WA_IOS = /^‎?\[(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?\]\s*([^:]{1,40}):\s?(.*)$/;
// 12/03/2026, 21:14 - Name: text      (Android WhatsApp)
const WA_ANDROID = /^‎?(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?\s+[-–]\s+([^:]{1,40}):\s?(.*)$/;
// [21:14] Name: text  or  21:14 Name: text
const TIME_PREFIX = /^\[?(\d{1,2}):(\d{2})\s*([AaPp][Mm])?\]?\s*[-–]?\s*([^:]{1,40}):\s?(.*)$/;
// Name: text
const LABELED = /^([^:\n]{1,32}):\s?(.+)$/;

interface RawDated {
  a: number;
  b: number;
  year: number;
  hour: number;
  minute: number;
}

function to24h(hour: number, ampm?: string): number {
  if (!ampm) return hour;
  const pm = ampm.toLowerCase() === 'pm';
  if (pm && hour < 12) return hour + 12;
  if (!pm && hour === 12) return 0;
  return hour;
}

function looksLikeSpeaker(label: string): boolean {
  const l = label.trim();
  if (!l || l.length > 32) return false;
  // Reject URLs, sentences and timestamps masquerading as labels.
  if (/https?$/i.test(l) || /\s{2,}/.test(l)) return false;
  if (l.split(/\s+/).length > 4) return false;
  if (/^\d+$/.test(l)) return false;
  return true;
}

export function parseConversation(input: string): ParseResult {
  const rawLines = input.replace(/\r\n?/g, '\n').split('\n');
  const lines: ParsedLine[] = [];
  const dated: (RawDated | null)[] = [];
  let dayFirst = true;

  for (const raw of rawLines) {
    const line = raw.trim();
    if (!line) continue;
    if (/<(media omitted|médias omis)>|messages and calls are end-to-end encrypted/i.test(line)) continue;

    const wa = WA_IOS.exec(line) ?? WA_ANDROID.exec(line);
    if (wa) {
      const a = Number(wa[1]);
      const b = Number(wa[2]);
      if (b > 12) dayFirst = false;
      let year = Number(wa[3]);
      if (year < 100) year += 2000;
      lines.push({ speaker: (wa[8] ?? '').trim(), text: (wa[9] ?? '').trim() });
      dated.push({ a, b, year, hour: to24h(Number(wa[4]), wa[7]), minute: Number(wa[5]) });
      continue;
    }

    const tp = TIME_PREFIX.exec(line);
    if (tp && looksLikeSpeaker(tp[4] ?? '')) {
      lines.push({ speaker: (tp[4] ?? '').trim(), text: (tp[5] ?? '').trim() });
      dated.push(null);
      continue;
    }

    const lb = LABELED.exec(line);
    if (lb && looksLikeSpeaker(lb[1] ?? '')) {
      lines.push({ speaker: (lb[1] ?? '').trim(), text: (lb[2] ?? '').trim() });
      dated.push(null);
      continue;
    }

    // Continuation of the previous message, or an unlabeled line.
    const prev = lines[lines.length - 1];
    if (prev && prev.speaker !== UNKNOWN_SPEAKER) {
      prev.text = `${prev.text}\n${line}`;
    } else {
      lines.push({ speaker: UNKNOWN_SPEAKER, text: line });
      dated.push(null);
    }
  }

  // Resolve WhatsApp dates once we know whether they are day-first.
  lines.forEach((l, i) => {
    const d = dated[i];
    if (!d) return;
    const day = dayFirst ? d.a : d.b;
    const month = dayFirst ? d.b : d.a;
    const date = new Date(d.year, month - 1, day, d.hour, d.minute);
    if (!Number.isNaN(date.getTime())) l.at = date.toISOString();
  });

  const speakers: string[] = [];
  for (const l of lines) {
    if (l.speaker !== UNKNOWN_SPEAKER && !speakers.includes(l.speaker)) speakers.push(l.speaker);
  }
  const guessedMe = speakers.find((s) => ME_ALIASES.has(s.toLowerCase())) ?? null;
  const timed = lines.length > 0 && lines.every((l) => !!l.at);

  return { lines: lines.filter((l) => l.text.length > 0), speakers, guessedMe, timed };
}

/**
 * Turns parsed lines into messages. `meSpeaker` decides who is "me"; unknown
 * lines default to `them` and can be flipped by the user afterwards.
 * Untimed lines get ordered timestamps around the known ones, flagged `timeKnown: false`.
 */
export function toMessages(
  lines: ParsedLine[],
  meSpeaker: string | null,
  now: Date,
  source: Message['source'] = 'paste',
): Message[] {
  const times = fillTimes(lines.map((l) => l.at), now);
  return lines.map((l, i) => {
    const from: Speaker = meSpeaker !== null && l.speaker === meSpeaker ? 'me' : 'them';
    return {
      id: makeId('m'),
      from,
      text: l.text,
      at: times[i]!.at,
      timeKnown: times[i]!.known,
      source,
    };
  });
}
