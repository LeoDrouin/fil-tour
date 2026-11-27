import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage } from 'zustand/middleware';

/** Single persistence adapter for every store (device-local only). */
export const persistStorage = createJSONStorage(() => AsyncStorage);

export const STORE_KEYS = {
  profile: 'fil.profile.v2',
  people: 'fil.people.v2',
  dates: 'fil.dates.v2',
  history: 'fil.history.v2',
  rewards: 'fil.rewards.v1',
  intro: 'fil.intro.v1',
} as const;
