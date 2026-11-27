import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Plan } from '@/domain/plans';
import { persistStorage, STORE_KEYS } from './storage';

interface IntroState {
  /** The welcome tour (what Fil does, then the plans) has been shown on this device. */
  seen: boolean;
  /** The plan picked on the welcome tour, before any account existed. */
  wantedPlan: Plan | null;
  finish: (plan: Plan | null) => void;
  reset: () => void;
}

export const useIntroStore = create<IntroState>()(
  persist(
    (set) => ({
      seen: false,
      wantedPlan: null,
      finish: (wantedPlan) => set({ seen: true, wantedPlan }),
      reset: () => set({ seen: false, wantedPlan: null }),
    }),
    { name: STORE_KEYS.intro, storage: persistStorage, version: 1 },
  ),
);
