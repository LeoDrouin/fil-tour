import { useEffect } from 'react';
import { Platform } from 'react-native';
import { router } from 'expo-router';
import { ShareIntentModule, useShareIntent } from 'expo-share-intent';
import { MAX_SCREENSHOTS } from '@/features/import/ScreenshotPicker';
import { framesFromVideo, imagesFromFiles, VIDEO_FRAMES_MAX } from '@/services/images';
import { useShareStore } from '@/state/shareStore';
import { toast } from '@/state/toastStore';
import { t } from '@/i18n';

/** The share sheet only exists in a compiled app; Expo Go and the web don't have it. */
const AVAILABLE = Platform.OS !== 'web' && !!ShareIntentModule;

/**
 * Screenshots, a screen recording or text shared to Fil from a dating app
 * open the import screen with them already loaded.
 */
export function useShareImport(): void {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent({ disabled: !AVAILABLE, resetOnBackground: true });

  useEffect(() => {
    if (!hasShareIntent) return;
    const files = (shareIntent.files ?? []).filter((f) => f.mimeType.startsWith('image/'));
    const video = (shareIntent.files ?? []).find((f) => f.mimeType.startsWith('video/'));
    const text = shareIntent.text?.trim() ?? '';
    resetShareIntent();
    void (async () => {
      if (!files.length && video) {
        // A screen recording: read as pictures first (a few seconds), then the same import screen.
        toast.info(t('video.reading'));
        const uri = video.path.includes('://') ? video.path : `file://${video.path}`;
        const res = await framesFromVideo(uri, typeof video.duration === 'number' && video.duration > 0 ? video.duration : null, VIDEO_FRAMES_MAX);
        if (!res.ok) return toast.error(res.message);
        useShareStore.getState().set({ images: res.images });
        router.push({ pathname: '/import', params: { mode: 'screenshot' } });
      } else if (files.length) {
        const res = await imagesFromFiles(files, MAX_SCREENSHOTS);
        if (!res.ok) return toast.error(res.message);
        useShareStore.getState().set({ images: res.images });
        router.push({ pathname: '/import', params: { mode: 'screenshot' } });
      } else if (text) {
        useShareStore.getState().set({ text });
        router.push({ pathname: '/import', params: { mode: 'paste' } });
      }
    })();
    // Runs once per shared item.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasShareIntent]);
}
