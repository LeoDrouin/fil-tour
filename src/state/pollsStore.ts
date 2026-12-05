import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { persistStorage, STORE_KEYS } from './storage';

/** A poll this phone made: its link's key stays here only, to read the results. */
export interface MyPoll {
  id: string;
  key: string;
  createdAt: string;
  context: string;
  options: string[];
  personId?: string;
  /** Last counts read, shown at once next time (and offline). */
  counts?: number[];
}

/** Suggestions waiting for the "ask your friends" screen (in memory only). */
export interface PollDraft {
  options: string[];
  context: string;
  personId?: string;
}

interface PollsState {
  polls: MyPoll[];
  draft: PollDraft | null;
  add: (p: MyPoll) => void;
  setCounts: (id: string, counts: number[]) => void;
  remove: (id: string) => void;
  setDraft: (d: PollDraft | null) => void;
  reset: () => void;
}

/** Polls older than this are gone from the server too: forgotten here. */
const KEEP_MS = 7 * 24 * 3600_000;

export const usePollsStore = create<PollsState>()(
  persist(
    (set) => ({
      polls: [],
      draft: null,
      add: (p) => set((s) => ({ polls: [p, ...s.polls.filter((x) => x.id !== p.id && Date.now() - Date.parse(x.createdAt) < KEEP_MS)].slice(0, 30) })),
      setCounts: (id, counts) => set((s) => ({ polls: s.polls.map((p) => (p.id === id ? { ...p, counts } : p)) })),
      remove: (id) => set((s) => ({ polls: s.polls.filter((p) => p.id !== id) })),
      setDraft: (draft) => set({ draft }),
      reset: () => set({ polls: [], draft: null }),
    }),
    { name: STORE_KEYS.polls, storage: persistStorage, version: 1, partialize: (s) => ({ polls: s.polls }) },
  ),
);
