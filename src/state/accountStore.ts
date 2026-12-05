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
  /** The one admin account (sees the admin space). */
  isAdmin: boolean;
  /** Extra AI requests per day given by the admin. */
  aiBonus: number;
  /** Single AI requests kept until used (from a referral, or bought): spent once the plan's are used up. */
  aiCredits: number;
  loaded: boolean;
  set: (patch: Partial<Omit<AccountState, 'set' | 'clear'>>) => void;
  clear: () => void;
}

export const useAccountStore = create<AccountState>()((set) => ({
  userId: null,
  username: null,
  plan: 'free',
  isAdmin: false,
  aiBonus: 0,
  aiCredits: 0,
  loaded: false,
  set: (patch) => set(patch),
  clear: () => set({ userId: null, username: null, plan: 'free', isAdmin: false, aiBonus: 0, aiCredits: 0, loaded: false }),
}));
