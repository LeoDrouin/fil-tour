import { useRef, useState } from 'react';
import { pickImages, type PickedImage } from '@/services/images';
import { toast } from '@/state/toastStore';

/**
 * Adds screenshots from the photo library. While the chosen photos are read
 * and resized (a second or more on a phone), `preparing` counts them so the
 * screen can show a tile for each instead of looking frozen. A second tap
 * while that runs does nothing.
 */
export function useScreenshotPick(
  max: number,
  count: number,
  setImages: (update: (prev: PickedImage[]) => PickedImage[]) => void,
): { add: () => Promise<void>; preparing: number } {
  const [preparing, setPreparing] = useState(0);
  const busy = useRef(false);

  const add = async () => {
    if (busy.current || count >= max) return;
    busy.current = true;
    try {
      const res = await pickImages(max - count, setPreparing);
      if (res.ok) setImages((prev) => [...prev, ...res.images].slice(0, max));
      else if (res.reason !== 'cancelled') toast.error(res.message);
    } finally {
      busy.current = false;
      setPreparing(0);
    }
  };

  return { add, preparing };
}
