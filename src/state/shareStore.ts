import { create } from 'zustand';
import type { PickedImage } from '@/services/images';

/**
 * What another app just shared to Fil, waiting for the import screen.
 * In memory only: screenshots are never written to Fil's storage.
 */
interface ShareState {
  images: PickedImage[];
  text: string;
  set: (shared: { images?: PickedImage[]; text?: string }) => void;
  take: () => { images: PickedImage[]; text: string };
}

export const useShareStore = create<ShareState>()((set, get) => ({
  images: [],
  text: '',
  set: ({ images = [], text = '' }) => set({ images, text }),
  take: () => {
    const { images, text } = get();
    set({ images: [], text: '' });
    return { images, text };
  },
}));
