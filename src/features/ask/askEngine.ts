/**
 * The "Ask Fil" chat engine. It lives outside the screen so an answer still
 * lands when the user leaves the chat, or the app, while Fil is thinking.
 *
 * - Each person has their own chat with Fil (plus a general one), and Fil only
 *   sees the history of the chat it is answering.
 * - Messages sent in a burst are answered together: Fil waits for a short
 *   pause (and while the user is still typing) before answering.
 * - A message sent while Fil is answering gets its own answer right after.
 * - An answer is placed right after the messages it answers, so the chat
 *   always reads question, then answer.
 * - Nothing the user wrote is dropped: a message without an answer stays
 *   pending (retry button, automatic retry when the network or the app comes
 *   back, answered with the next message). A message Fil can't answer at all
 *   (refused, unreadable) gets a short word from Fil instead of blocking the
 *   chat forever.
 */
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { router } from 'expo-router';
import { create } from 'zustand';
import { readPerson } from '@/domain/reading';
import { t } from '@/i18n';
import { callAI } from '@/services/ai/client';
import type { AIError } from '@/services/ai/schemas';
import { haptics } from '@/services/haptics';
import { deviceOffline } from '@/services/online';
import { personContext, styleContext, transcriptOf } from '@/state/actions';
import { useDatesStore } from '@/state/datesStore';
import { onChatErased, threadOf, useHistoryStore, type ChatTurn } from '@/state/historyStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { toast } from '@/state/toastStore';

/** Quiet time after the last message before Fil answers. */
export const ASK_WAIT_MS = 1500;
/** The user typed this recently: they are probably adding something. */
const TYPING_GRACE_MS = 2500;
/** Never wait longer than this for the user to finish. */
const MAX_WAIT_MS = 12_000;
/** An unanswered message newer than this is answered when the chat reopens. */
const RESUME_WITHIN_MS = 30 * 60_000;
/** The same text sent again this fast is a double tap, not a new message. */
const DOUBLE_TAP_MS = 2000;
/** Chat turns Fil gets as memory with each question. */
const HISTORY_TURNS = 30;
export const MESSAGE_MAX = 1000;
const QUESTION_MAX = 4000;
const TURN_MAX = 4000;

export type AskStatus = 'idle' | 'waiting' | 'loading' | 'error';

export interface AskThreadState {
  status: AskStatus;
  error: AIError | null;
}

const IDLE: AskThreadState = { status: 'idle', error: null };
const GENERAL = '~general';

const keyOf = (personId: string | null): string => personId ?? GENERAL;
const personOf = (key: string): string | null => (key === GENERAL ? null : key);

/** Runtime state per chat: not persisted, a fresh launch starts idle. */
export const useAskStore = create<{ threads: Record<string, AskThreadState> }>(() => ({ threads: {} }));

export function useAskThread(personId: string | null): AskThreadState {
  return useAskStore((s) => s.threads[keyOf(personId)] ?? IDLE);
}

function setThread(personId: string | null, state: AskThreadState): void {
  useAskStore.setState((s) => ({ threads: { ...s.threads, [keyOf(personId)]: state } }));
}

function threadState(personId: string | null): AskThreadState {
  return useAskStore.getState().threads[keyOf(personId)] ?? IDLE;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();
const firstQueuedAt = new Map<string, number>();
const typingAt = new Map<string, number>();
const inflight = new Map<string, AbortController>();
/** Chats already retried once on their own since their last error. */
const autoRetried = new Set<string>();

/* ------------------------------ Who's looking ------------------------------ */

let viewer: { personId: string | null; open: (personId: string | null) => void } | null = null;

/**
 * The Ask screen says which chat is on screen, and how to switch to another,
 * so an answer arriving anywhere else can be announced.
 */
export function watchChat(personId: string | null, open: (personId: string | null) => void): () => void {
  const me = { personId, open };
  viewer = me;
  return () => {
    if (viewer === me) viewer = null;
  };
}

function announce(personId: string | null): void {
  if (viewer && viewer.personId === personId) return;
  const name = personId ? usePeopleStore.getState().people.find((p) => p.id === personId)?.name : undefined;
  toast.info(name ? t('ask.answeredAbout', { name }) : t('ask.answered'), {
    label: t('ask.see'),
    onPress: () => {
      if (viewer) viewer.open(personId);
      else router.push(personId ? { pathname: '/ask', params: { personId } } : '/ask');
    },
  });
}

/* ----------------------- Coming back online / to the app ----------------------- */

let watching = false;

/** A chat that failed for lack of network is answered as soon as it's back (once). */
export function retryStalled(): void {
  for (const [key, state] of Object.entries(useAskStore.getState().threads)) {
    const code = state.error?.code;
    if (state.status === 'error' && (code === 'offline' || code === 'timeout') && !autoRetried.has(key)) {
      autoRetried.add(key);
      void flush(personOf(key), true);
    }
  }
}

function ensureWatchers(): void {
  if (watching) return;
  watching = true;
  try {
    AppState.addEventListener('change', (s) => {
      if (s === 'active') retryStalled();
    });
    NetInfo.addEventListener((s) => {
      if (s.isConnected) retryStalled();
    });
  } catch {
    // Without these events the retry button still works.
  }
}

/* --------------------------------- Helpers --------------------------------- */

/** Messages the user sent that Fil has not answered yet: the ones after its last answer. */
export function unanswered(turns: readonly ChatTurn[]): ChatTurn[] {
  let i = turns.length;
  while (i > 0 && turns[i - 1]?.role === 'user') i--;
  return turns.slice(i);
}

/** What Fil remembers: the chat without the exchanges it could not answer. */
function memoryOf(turns: readonly ChatTurn[]): ChatTurn[] {
  const out: ChatTurn[] = [];
  for (const turn of turns) {
    if (turn.notice) {
      while (out.length && out[out.length - 1]?.role === 'user') out.pop();
      continue;
    }
    out.push(turn);
  }
  return out;
}

const FRENCH = new Set(['je', 'tu', 'il', 'elle', 'on', 'le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'et', 'est', 'pour', 'que', 'qui', 'quoi', 'pas', 'ça', 'ca', 'mon', 'ma', 'mes', 'ton', 'ta', 'comment', 'avec', 'dans', 'sur', 'au', 'à', 'merci', 'salut', 'oui', 'non', 'lui', 'moi', 'toi', 'avant', 'après', 'quand']);
const ENGLISH = new Set(['i', 'you', 'he', 'she', 'it', 'the', 'a', 'an', 'is', 'are', 'and', 'to', 'what', 'how', 'my', 'your', 'her', 'his', 'do', 'should', 'after', 'with', 'for', 'on', 'in', 'can', 'thanks', 'hi', 'hello', 'yes', 'no', 'me', 'when', 'before', 'why']);

/**
 * French or English, read from the user's own words; null when too short or
 * mixed to tell (then the app language decides). Decided here rather than by
 * the model, which tends to follow the app language whatever the message.
 */
export function messageLanguage(text: string): 'fr' | 'en' | null {
  const words = text.toLowerCase().split(/[^\p{L}']+/u).flatMap((w) => w.split("'")).filter(Boolean);
  let fr = /[éèêàçùûîôœ]/i.test(text) ? 1 : 0;
  let en = 0;
  for (const w of words) {
    if (FRENCH.has(w)) fr++;
    if (ENGLISH.has(w)) en++;
  }
  if (fr >= 2 && fr > en * 1.5) return 'fr';
  if (en >= 2 && en > fr * 1.5) return 'en';
  return null;
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Saved people named in a message (any case or accent), so the app can offer their own chat. */
export function mentionedPeople<P extends { name: string }>(text: string, people: readonly P[]): P[] {
  const folded = fold(text);
  return people.filter((p) => {
    const name = fold(p.name.trim());
    if (name.length < 2) return false;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'u').test(folded);
  });
}

/** Fil writes plain text; strips the markdown a model can slip in anyway. */
export function plainText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[*•]\s+/gm, '- ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function schedule(personId: string | null, delay: number): void {
  const key = keyOf(personId);
  clearTimeout(timers.get(key));
  if (!firstQueuedAt.has(key)) firstQueuedAt.set(key, Date.now());
  timers.set(
    key,
    setTimeout(() => void flush(personId), delay),
  );
}

/* ---------------------------------- Drafts ---------------------------------- */

const drafts = new Map<string, string>();

/** What the user was typing in a chat, kept when they leave the screen or switch chats. */
export function draftOf(personId: string | null): string {
  return drafts.get(keyOf(personId)) ?? '';
}

export function saveDraft(personId: string | null, text: string): void {
  if (text) drafts.set(keyOf(personId), text);
  else drafts.delete(keyOf(personId));
}

/* ---------------------------------- Actions --------------------------------- */

/** Adds the user's message; Fil answers once they pause. */
export function sendToFil(personId: string | null, text: string, opts: { now?: boolean } = {}): void {
  const message = text.trim().slice(0, MESSAGE_MAX);
  if (!message) return;
  ensureWatchers();
  const key = keyOf(personId);
  const turns = threadOf(useHistoryStore.getState().chat, personId);
  const last = turns[turns.length - 1];
  if (last?.role === 'user' && last.text === message && Date.now() - Date.parse(last.at) < DOUBLE_TAP_MS) return;

  useHistoryStore.getState().addChat({ role: 'user', text: message, ...(personId ? { personId } : {}) });
  typingAt.delete(key);
  autoRetried.delete(key);
  // While Fil is answering, the new message waits for that answer, then gets its own.
  if (inflight.has(key)) return;
  setThread(personId, { status: 'waiting', error: null });
  schedule(personId, opts.now ? 0 : ASK_WAIT_MS);
}

/** The user is typing in this chat: Fil holds its answer a little longer. */
export function noteTyping(personId: string | null): void {
  typingAt.set(keyOf(personId), Date.now());
}

/** Answers the unanswered messages now (retry button). */
export function answerNow(personId: string | null): void {
  ensureWatchers();
  void flush(personId, true);
}

/** On opening a chat: a recent message left without an answer (app closed mid-wait) is answered. */
export function resumeChat(personId: string | null): void {
  const key = keyOf(personId);
  if (inflight.has(key) || timers.has(key) || threadState(personId).status !== 'idle') return;
  const pending = unanswered(threadOf(useHistoryStore.getState().chat, personId));
  const last = pending[pending.length - 1];
  if (last && Date.now() - Date.parse(last.at) < RESUME_WITHIN_MS) answerNow(personId);
}

/** Stops any wait or answer in progress for this chat (before clearing it). */
export function stopChat(personId: string | null): void {
  const key = keyOf(personId);
  clearTimeout(timers.get(key));
  timers.delete(key);
  firstQueuedAt.delete(key);
  inflight.get(key)?.abort();
  inflight.delete(key);
  setThread(personId, IDLE);
}

// Erasing a chat (or everything) also stops its answer in flight and forgets its draft.
onChatErased((personId) => {
  if (personId === 'all') {
    resetAskEngine();
    return;
  }
  stopChat(personId);
  drafts.delete(keyOf(personId));
});

/** For tests and sign-out: forgets every pending wait and answer. */
export function resetAskEngine(): void {
  for (const timer of timers.values()) clearTimeout(timer);
  for (const c of inflight.values()) c.abort();
  timers.clear();
  firstQueuedAt.clear();
  typingAt.clear();
  inflight.clear();
  autoRetried.clear();
  drafts.clear();
  useAskStore.setState({ threads: {} });
}

/* ---------------------------------- Answer ---------------------------------- */

async function flush(personId: string | null, force = false): Promise<void> {
  const key = keyOf(personId);
  clearTimeout(timers.get(key));
  timers.delete(key);
  if (inflight.has(key)) return;

  const turns = threadOf(useHistoryStore.getState().chat, personId);
  const pending = unanswered(turns);
  const answered = pending[pending.length - 1]?.id;
  if (!answered) {
    firstQueuedAt.delete(key);
    setThread(personId, IDLE);
    return;
  }

  // Still typing: give them a moment to finish, within reason.
  const now = Date.now();
  const typing = now - (typingAt.get(key) ?? 0) < TYPING_GRACE_MS;
  if (!force && typing && now - (firstQueuedAt.get(key) ?? now) < MAX_WAIT_MS) {
    setThread(personId, { status: 'waiting', error: null });
    schedule(personId, 800);
    return;
  }
  firstQueuedAt.delete(key);

  const person = personId ? usePeopleStore.getState().people.find((p) => p.id === personId) : undefined;
  if (personId && !person) {
    // The person was deleted: their chat went with them.
    setThread(personId, IDLE);
    return;
  }
  const reading = person ? readPerson(person, useDatesStore.getState().dates, new Date()) : null;
  const history = memoryOf(turns.slice(0, turns.length - pending.length)).slice(-HISTORY_TURNS);
  const question = pending.map((turn) => turn.text).join('\n');

  const controller = new AbortController();
  inflight.set(key, controller);
  setThread(personId, { status: 'loading', error: null });

  const result = await callAI(
    {
      task: 'ask',
      question: question.length > QUESTION_MAX ? question.slice(-QUESTION_MAX) : question,
      history: history.map((turn) => ({ role: turn.role, text: turn.text.slice(0, TURN_MAX) })),
      person: person && reading ? personContext(person, reading.stage) : null,
      transcript: person ? transcriptOf(person, 40) : [],
      people: person ? [] : usePeopleStore.getState().people.filter((p) => !p.archived && p.name.trim()).slice(0, 60).map((p) => p.name.slice(0, 80)),
      // Fil answers in the language the user just wrote in, else the app language.
      style: (() => {
        const style = styleContext(useProfileStore.getState().profile);
        return { ...style, language: messageLanguage(question) ?? style.language };
      })(),
    },
    { signal: controller.signal },
  );

  if (inflight.get(key) !== controller || controller.signal.aborted) return;
  inflight.delete(key);

  let turn: Omit<ChatTurn, 'id' | 'at'>;
  if (result.ok) {
    const text = plainText(result.data.answer) || result.data.answer.trim();
    const suggestions = [...new Set(result.data.suggestions.map((s) => s.trim()).filter(Boolean))].slice(0, 3);
    turn = { role: 'fil', text, suggestions };
    // What the user told Fil about this person lands on their profile (duplicates are skipped).
    const facts = person ? result.data.remember.map((m) => ({ ...m, text: m.text.trim().slice(0, 300) })).filter((m) => m.text).slice(0, 3) : [];
    if (person && facts.length && usePeopleStore.getState().people.some((p) => p.id === person.id)) {
      const before = new Set(usePeopleStore.getState().people.find((p) => p.id === person.id)?.memories.map((m) => m.id));
      usePeopleStore.getState().addMemories(person.id, facts.map((m) => ({ ...m, source: 'ai' as const })));
      const added = usePeopleStore.getState().people.find((p) => p.id === person.id)?.memories.filter((m) => !before.has(m.id)).map((m) => m.text) ?? [];
      if (added.length) turn.remembered = added;
    }
  } else if (result.error.code === 'refused' || result.error.code === 'bad_request') {
    // Asking again would fail the same way: Fil says so, and the chat moves on.
    turn = { role: 'fil', text: t(result.error.code === 'refused' ? 'ask.refused' : 'ask.unreadable'), notice: true };
  } else {
    setThread(personId, { status: 'error', error: result.error });
    haptics.error();
    // iOS can cut a request while the app is in the background: if the network is
    // actually fine, try once more on our own instead of leaving an error up.
    if (result.error.code === 'offline' && AppState.currentState === 'active') {
      void deviceOffline()
        .then((offline) => {
          if (!offline) retryStalled();
        })
        .catch(() => undefined);
    }
    return;
  }

  const placed = useHistoryStore.getState().insertChatAfter(answered, { ...turn, ...(personId ? { personId } : {}) });
  if (!placed) {
    // The chat was cleared meanwhile: the answer has nowhere to go.
    setThread(personId, IDLE);
    return;
  }
  autoRetried.delete(key);
  if (!turn.notice) haptics.success();
  announce(personId);

  // Messages sent while Fil was answering get their own answer.
  if (unanswered(threadOf(useHistoryStore.getState().chat, personId)).length) {
    setThread(personId, { status: 'waiting', error: null });
    schedule(personId, ASK_WAIT_MS);
  } else {
    setThread(personId, IDLE);
  }
}
