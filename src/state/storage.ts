import { createJSONStorage } from 'zustand/middleware';
import { kv } from './kv';

/** Single persistence adapter for every store (device-local; see kv.ts). */
export const persistStorage = createJSONStorage(() => kv);

export const STORE_KEYS = {
  profile: 'fil.profile.v2',
  people: 'fil.people.v2',
  dates: 'fil.dates.v2',
  history: 'fil.history.v2',
  rewards: 'fil.rewards.v1',
  intro: 'fil.intro.v1',
  polls: 'fil.polls.v1',
} as const;
