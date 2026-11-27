import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { persistStorage, STORE_KEYS } from './storage';

/** Keep a few weeks of keys; older ones can never come back. */
const MAX_SEEN = 400;

/**
 * Badges ("b:…") are kept forever: they are what says a badge was earned (a broken
 * streak doesn't take it back) and that it was already celebrated. Only dated keys
 * (a day's, a week's, a month's) make room, oldest first.
 */
function trim(keys: string[]): string[] {
  const dated = keys.filter((k) => !k.startsWith('b:'));
  if (dated.length <= MAX_SEEN) return keys;
  const drop = new Set(dated.slice(0, dated.length - MAX_SEEN));
  return keys.filter((k) => !drop.has(k));
}

interface RewardsState {
  /** Achievement keys already celebrated ("d:2026-10-06:message", "t:2026-10-05:gold"). */
  seen: string[];
  /** False until the first look: whatever is already achieved then is marked seen silently. */
  ready: boolean;
  markSeen: (keys: string[]) => void;
  /** First run: remember everything already achieved without celebrating it. */
  start: (keys: string[]) => void;
  reset: () => void;
}

export const useRewardsStore = create<RewardsState>()(
  persist(
    (set) => ({
      seen: [],
      ready: false,
      markSeen: (keys) => set((s) => ({ seen: trim([...s.seen, ...keys.filter((k) => !s.seen.includes(k))]) })),
      start: (keys) => set({ seen: trim(keys), ready: true }),
      reset: () => set({ seen: [], ready: false }),
    }),
    { name: STORE_KEYS.rewards, storage: persistStorage, version: 1 },
  ),
);
