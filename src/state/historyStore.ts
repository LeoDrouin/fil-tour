import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { makeId } from '@/utils/id';
import { persistStorage, STORE_KEYS } from './storage';

export type HistoryKind = 'reply' | 'lab' | 'opener' | 'analysis' | 'profile' | 'date' | 'ask' | 'decode' | 'friendzone' | 'compatibility' | 'photos' | 'bio';

export interface HistoryEntry {
  id: string;
  kind: HistoryKind;
  title: string;
  personId?: string;
  texts: string[];
  createdAt: string;
}

export interface Favorite {
  id: string;
  text: string;
  personId?: string;
  createdAt: string;
}

export interface ChatTurn {
  id: string;
  role: 'user' | 'fil';
  text: string;
  suggestions?: string[];
  at: string;
  /** The person this chat with Fil is about; none for the general chat. */
  personId?: string;
  /** Fil's word when it could not answer (refused, unreadable): never sent back to the AI. */
  notice?: boolean;
  /** Facts from this exchange Fil added to the person's profile. */
  remembered?: string[];
}

type EraseListener = (personId: string | null | 'all') => void;
const eraseListeners = new Set<EraseListener>();

/**
 * Called whenever chats with Fil are erased (one chat, a person's, or all of
 * them), so what lives outside this store (unsent drafts, answers in flight)
 * goes too.
 */
export function onChatErased(listener: EraseListener): () => void {
  eraseListeners.add(listener);
  return () => eraseListeners.delete(listener);
}

const erased = (personId: string | null | 'all') => eraseListeners.forEach((l) => l(personId));

const MAX_HISTORY = 120;
/** Turns kept per chat (general, or one per person): months of chatting. */
export const MAX_THREAD = 300;

/** The turns of one chat with Fil, oldest first. */
export function threadOf(chat: readonly ChatTurn[], personId: string | null | undefined): ChatTurn[] {
  return chat.filter((turn) => (turn.personId ?? null) === (personId ?? null));
}

/** Keeps the newest MAX_THREAD turns of the chat `personId` belongs to. */
function capThread(chat: ChatTurn[], personId: string | undefined): ChatTurn[] {
  const thread = threadOf(chat, personId);
  if (thread.length <= MAX_THREAD) return chat;
  const drop = new Set(thread.slice(0, thread.length - MAX_THREAD).map((turn) => turn.id));
  return chat.filter((turn) => !drop.has(turn.id));
}

interface HistoryState {
  entries: HistoryEntry[];
  favorites: Favorite[];
  chat: ChatTurn[];
  log: (entry: Omit<HistoryEntry, 'id' | 'createdAt'>) => void;
  removeEntry: (id: string) => void;
  toggleFavorite: (text: string, personId?: string) => boolean;
  removeFavorite: (id: string) => void;
  addChat: (turn: Omit<ChatTurn, 'id' | 'at'>) => string;
  /** Places Fil's answer right after the message it answers; false when that message is gone (chat cleared). */
  insertChatAfter: (afterId: string, turn: Omit<ChatTurn, 'id' | 'at'>) => boolean;
  /** Clears one chat: the general one (null) or the one about a person. */
  clearChat: (personId: string | null) => void;
  removeForPerson: (personId: string) => void;
  reset: () => void;
}

export const useHistoryStore = create<HistoryState>()(
  persist(
    (set, get) => ({
      entries: [],
      favorites: [],
      chat: [],
      log: (entry) => {
        // Nothing written (e.g. a profile review with nothing to review): nothing to keep.
        const texts = entry.texts.map((x) => x.trim()).filter(Boolean);
        if (texts.length === 0) return;
        set((s) => ({ entries: [{ ...entry, texts, id: makeId('h'), createdAt: new Date().toISOString() }, ...s.entries].slice(0, MAX_HISTORY) }));
      },
      removeEntry: (id) => set((s) => ({ entries: s.entries.filter((e) => e.id !== id) })),
      toggleFavorite: (text, personId) => {
        const existing = get().favorites.find((f) => f.text === text);
        if (existing) {
          set((s) => ({ favorites: s.favorites.filter((f) => f.id !== existing.id) }));
          return false;
        }
        set((s) => ({ favorites: [{ id: makeId('f'), text, personId, createdAt: new Date().toISOString() }, ...s.favorites] }));
        return true;
      },
      removeFavorite: (id) => set((s) => ({ favorites: s.favorites.filter((f) => f.id !== id) })),
      addChat: (turn) => {
        const id = makeId('c');
        set((s) => ({ chat: capThread([...s.chat, { ...turn, id, at: new Date().toISOString() }], turn.personId) }));
        return id;
      },
      insertChatAfter: (afterId, turn) => {
        const chat = get().chat;
        const i = chat.findIndex((c) => c.id === afterId);
        if (i < 0) return false;
        // Placed before messages the user wrote while Fil was answering: never time-stamped after them.
        const later = chat.slice(i + 1).find((c) => (c.personId ?? null) === (turn.personId ?? null));
        const now = new Date().toISOString();
        const at = later && later.at < now ? later.at : now;
        const next = [...chat.slice(0, i + 1), { ...turn, id: makeId('c'), at }, ...chat.slice(i + 1)];
        set({ chat: capThread(next, turn.personId) });
        return true;
      },
      clearChat: (personId) => {
        set((s) => ({ chat: s.chat.filter((turn) => (turn.personId ?? null) !== personId) }));
        erased(personId);
      },
      removeForPerson: (personId) => {
        set((s) => ({
          entries: s.entries.filter((e) => e.personId !== personId),
          favorites: s.favorites.filter((f) => f.personId !== personId),
          chat: s.chat.filter((turn) => turn.personId !== personId),
        }));
        erased(personId);
      },
      reset: () => {
        set({ entries: [], favorites: [], chat: [] });
        erased('all');
      },
    }),
    { name: STORE_KEYS.history, storage: persistStorage, version: 1 },
  ),
);
