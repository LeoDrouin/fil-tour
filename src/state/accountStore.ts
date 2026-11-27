import { create } from 'zustand';
import type { Plan } from '@/domain/plans';

/**
 * The signed-in account as the server knows it. Loaded on sign-in, kept in
 * memory only; `loaded` is false until the profile has been read.
 */
interface AccountState {
  userId: string | null;
  username: string | null;
  plan: Plan;
  loaded: boolean;
  set: (patch: Partial<Omit<AccountState, 'set' | 'clear'>>) => void;
  clear: () => void;
}

export const useAccountStore = create<AccountState>()((set) => ({
  userId: null,
  username: null,
  plan: 'free',
  loaded: false,
  set: (patch) => set(patch),
  clear: () => set({ userId: null, username: null, plan: 'free', loaded: false }),
}));
