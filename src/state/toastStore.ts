import { create } from 'zustand';
import { makeId } from '@/utils/id';

export type ToastTone = 'success' | 'info' | 'error';

export interface Toast {
  id: string;
  message: string;
  tone: ToastTone;
  action?: { label: string; onPress: () => void };
}

interface ToastState {
  current: Toast | null;
  show: (message: string, tone?: ToastTone, action?: Toast['action']) => void;
  dismiss: () => void;
}

export const useToastStore = create<ToastState>()((set) => ({
  current: null,
  show: (message, tone = 'success', action) => set({ current: { id: makeId('t'), message, tone, action } }),
  dismiss: () => set({ current: null }),
}));

export const toast = {
  success: (message: string, action?: Toast['action']) => useToastStore.getState().show(message, 'success', action),
  info: (message: string, action?: Toast['action']) => useToastStore.getState().show(message, 'info', action),
  error: (message: string, action?: Toast['action']) => useToastStore.getState().show(message, 'error', action),
};
