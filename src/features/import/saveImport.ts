import type { AppSource, MemoryCategory, Message, StoredReading } from '@/domain/types';
import { APP_SOURCES } from '@/domain/types';
import { fillTimes } from '@/domain/stamps';
import { tagFromFil } from '@/domain/outcomes';
import type { AnalyzeOutput } from '@/services/ai/schemas';
import { useHistoryStore } from '@/state/historyStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { makeId } from '@/utils/id';

export type SaveTarget = { kind: 'existing'; personId: string } | { kind: 'new'; name: string; source: AppSource; hue?: number };

export interface ImportLine {
  from: 'me' | 'them';
  text: string;
  at?: string;
}

export function platformToSource(platform: string | null): AppSource {
  const p = (platform ?? '').toLowerCase().replace(/\s+/g, '');
  return APP_SOURCES.find((s) => p.includes(s)) ?? 'other';
}

/** Builds messages; untimed lines get ordered synthetic times around the known ones. */
export function linesToMessages(lines: ImportLine[], source: Message['source'], now: Date = new Date()): Message[] {
  const times = fillTimes(lines.map((l) => l.at), now);
  return lines.map((l, i) => ({
    id: makeId('m'),
    from: l.from,
    text: l.text.trim(),
    at: times[i]!.at,
    timeKnown: times[i]!.known,
    source,
  }));
}

/**
 * A paste with no times at all is what was said most recently: it goes after
 * what is already saved for this person. Otherwise "her message, then my reply"
 * pasted a minute apart would come out in the wrong order.
 */
export function afterLatest(messages: Message[], latest: string | undefined, now: Date = new Date()): Message[] {
  if (!latest || messages.length === 0 || messages.some((m) => m.timeKnown)) return messages;
  const start = Date.parse(latest);
  const first = Date.parse(messages[0]!.at);
  if (!Number.isFinite(start) || first > start) return messages;
  const room = now.getTime() - start;
  const step = Math.max(1000, Math.min(MINUTE_MS, room / (messages.length + 1)));
  return messages.map((m, i) => ({ ...m, at: new Date(start + (i + 1) * step).toISOString() }));
}

const MINUTE_MS = 60_000;

export function readingFrom(result: AnalyzeOutput): StoredReading {
  return {
    at: new Date().toISOString(),
    summary: result.summary,
    tone: result.tone,
    interest: Math.max(0, Math.min(100, Math.round(result.interest))),
    momentum: result.momentum,
    positives: result.positives,
    negatives: result.negatives,
    unanswered: result.unanswered,
    opportunities: result.opportunities,
  };
}

interface SaveInput {
  target: SaveTarget;
  lines: ImportLine[];
  source: Message['source'];
  memories?: { text: string; category: MemoryCategory }[];
  analysis?: AnalyzeOutput;
}

/** Persists an import into a person (creating them if needed). */
export function saveImport({ target, lines, source, memories = [], analysis }: SaveInput): { personId: string; added: number; remembered: number } {
  const store = usePeopleStore.getState();
  const personId = target.kind === 'existing' ? target.personId : store.addPerson({ name: target.name, source: target.source, hue: target.hue });
  const copied = useProfileStore.getState().profile.style.learned.copied ?? [];
  const latest = store.people.find((p) => p.id === personId)?.messages.reduce((max, m) => (m.at > max ? m.at : max), '');
  const messages = afterLatest(linesToMessages(lines.filter((l) => l.text.trim()), source), latest || undefined);
  const added = store.addMessages(personId, tagFromFil(messages, copied, personId));
  const remembered = memories.length ? store.addMemories(personId, memories.map((m) => ({ ...m, source: 'ai' as const }))) : 0;
  if (analysis) {
    store.setReading(personId, readingFrom(analysis));
    useHistoryStore.getState().log({ kind: 'analysis', title: analysis.nextMove.headline, personId, texts: analysis.replies.map((r) => r.text) });
  }
  return { personId, added, remembered };
}
