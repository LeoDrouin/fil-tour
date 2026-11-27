import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { DatePlan, Debrief } from '@/domain/types';
import { makeId } from '@/utils/id';
import { persistStorage, STORE_KEYS } from './storage';

export type NewDate = Pick<DatePlan, 'personId' | 'at' | 'activity' | 'place' | 'notes'>;

interface DatesState {
  dates: DatePlan[];
  addDate: (input: NewDate) => string;
  updateDate: (id: string, patch: Partial<Pick<DatePlan, 'at' | 'activity' | 'place' | 'notes' | 'calendarAt' | 'safety'>>) => void;
  cancelDate: (id: string) => void;
  restoreDate: (id: string) => void;
  completeDate: (id: string, debrief: Omit<Debrief, 'at'>) => void;
  removeDate: (id: string) => void;
  removeForPerson: (personId: string) => void;
  reset: () => void;
}

export const useDatesStore = create<DatesState>()(
  persist(
    (set) => ({
      dates: [],
      addDate: (input) => {
        const id = makeId('d');
        set((s) => ({ dates: [...s.dates, { ...input, id, status: 'planned', createdAt: new Date().toISOString() }] }));
        return id;
      },
      updateDate: (id, patch) => set((s) => ({ dates: s.dates.map((d) => (d.id === id ? { ...d, ...patch } : d)) })),
      cancelDate: (id) => set((s) => ({ dates: s.dates.map((d) => (d.id === id ? { ...d, status: 'cancelled' } : d)) })),
      restoreDate: (id) => set((s) => ({ dates: s.dates.map((d) => (d.id === id ? { ...d, status: 'planned', debrief: undefined } : d)) })),
      completeDate: (id, debrief) =>
        set((s) => ({
          dates: s.dates.map((d) => (d.id === id ? { ...d, status: 'done', debrief: { ...debrief, at: new Date().toISOString() } } : d)),
        })),
      removeDate: (id) => set((s) => ({ dates: s.dates.filter((d) => d.id !== id) })),
      removeForPerson: (personId) => set((s) => ({ dates: s.dates.filter((d) => d.personId !== personId) })),
      reset: () => set({ dates: [] }),
    }),
    { name: STORE_KEYS.dates, storage: persistStorage, version: 1 },
  ),
);
