import { useContext, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { imagesFromBrowserFiles, pickImages, pickVideoFrames, VIDEO_FRAMES_MAX, type PickResult, type PickedImage } from '@/services/images';
import { toast } from '@/state/toastStore';

/**
 * Adds screenshots from the photo library, or the pictures of a screen
 * recording (addVideo, up to VIDEO_FRAMES_MAX in all). While the chosen photos are read
 * and resized (a second or more on a phone), `preparing` counts them so the
 * screen can show a tile for each instead of looking frozen. A second tap
 * while that runs does nothing.
 *
 * Computer: screenshots can also be dragged onto the page or pasted (Ctrl+V)
 * while this screen is in front; `dragging` is true while files hover over
 * the window, and `onDropped` runs when some arrive (e.g. to show them).
 */
export function useScreenshotPick(
  max: number,
  count: number,
  setImages: (update: (prev: PickedImage[]) => PickedImage[]) => void,
  onDropped?: () => void,
): { add: () => Promise<void>; addVideo: () => Promise<void>; preparing: number; dragging: boolean } {
  const [preparing, setPreparing] = useState(0);
  const [dragging, setDragging] = useState(false);
  const busy = useRef(false);
  const navigation = useContext(NavigationContext);
  const latest = useRef({ max, count, setImages, onDropped });
  latest.current = { max, count, setImages, onDropped };

  // `cap`: how many images in all this source may fill (a screen recording reads more than screenshots).
  const run = async (get: (room: number, onPicked: (n: number) => void) => Promise<PickResult>, cap?: number) => {
    const { count: c } = latest.current;
    const m = cap ?? latest.current.max;
    if (busy.current || c >= m) return;
    busy.current = true;
    try {
      const res = await get(m - c, setPreparing);
      if (res.ok) latest.current.setImages((prev) => [...prev, ...res.images].slice(0, m));
      else if (res.reason !== 'cancelled') toast.error(res.message);
    } finally {
      busy.current = false;
      setPreparing(0);
    }
  };

  const add = () => run((room, onPicked) => pickImages(room, onPicked));
  const addVideo = () => run((room, onPicked) => pickVideoFrames(room, onPicked), VIDEO_FRAMES_MAX);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const inFront = () => !navigation || navigation.isFocused();
    const take = (files: File[]) => {
      if (!files.length || !inFront()) return;
      latest.current.onDropped?.();
      void run((room, onPicked) => {
        onPicked(Math.min(files.length, room));
        return imagesFromBrowserFiles(files, room);
      });
    };
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
    let depth = 0;
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e) || !inFront()) return;
      e.preventDefault();
      depth++;
      setDragging(true);
    };
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e) || !inFront()) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e) || !inFront()) return;
      // Without this the browser would open the image itself, leaving Fil.
      e.preventDefault();
      depth = 0;
      setDragging(false);
      take(Array.from(e.dataTransfer?.files ?? []));
    };
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
      // Text pasted into a field stays the field's business.
      if (!files.length || !inFront()) return;
      e.preventDefault();
      take(files);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('paste', onPaste);
    };
    // `run` reads everything through `latest`.
  }, [navigation]);

  return { add, addVideo, preparing, dragging };
}
