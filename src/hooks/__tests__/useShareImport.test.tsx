/**
 * Something shared to Fil from another app: screenshots, text, or a screen
 * recording (read as pictures first), then the import screen with it loaded.
 */
import { renderHook, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useShareIntent } from 'expo-share-intent';
import { framesFromVideo, imagesFromFiles } from '@/services/images';
import { useShareStore } from '@/state/shareStore';
import { useToastStore } from '@/state/toastStore';
import { useShareImport } from '../useShareImport';

jest.mock('expo-share-intent', () => ({ ShareIntentModule: {}, useShareIntent: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/services/images', () => ({ framesFromVideo: jest.fn(), imagesFromFiles: jest.fn(), VIDEO_FRAMES_MAX: 10 }));
jest.mock('@/features/import/ScreenshotPicker', () => ({ MAX_SCREENSHOTS: 6 }));

const reset = jest.fn();
const frame = (n: number) => ({ uri: `file:///frame-${n}.jpg`, width: 738, height: 1600, input: { mediaType: 'image/jpeg', data: `/9j/frame-${n}` }, fromVideo: true });

function shared(files: { path: string; mimeType: string; duration?: number | null }[], text = ''): void {
  jest.mocked(useShareIntent).mockReturnValue({
    hasShareIntent: true,
    shareIntent: { files: files.map((f) => ({ fileName: 'x', size: null, width: null, height: null, duration: null, ...f })), text },
    resetShareIntent: reset,
  } as never);
}

beforeEach(() => {
  jest.clearAllMocks();
  useShareStore.getState().take();
});

it('a shared screen recording is read as pictures, then opens the import screen with them', async () => {
  shared([{ path: '/data/rec.mp4', mimeType: 'video/mp4', duration: 12_000 }]);
  jest.mocked(framesFromVideo).mockResolvedValue({ ok: true, images: [frame(1), frame(2)] } as never);
  renderHook(() => useShareImport());
  await waitFor(() => expect(router.push).toHaveBeenCalledWith({ pathname: '/import', params: { mode: 'screenshot' } }));
  expect(framesFromVideo).toHaveBeenCalledWith('file:///data/rec.mp4', 12_000, 10);
  expect(useToastStore.getState().current?.message).toBe('Fil is reading your video…');
  expect(useShareStore.getState().take().images).toEqual([frame(1), frame(2)]);
  expect(reset).toHaveBeenCalled();
});

it('a video Fil can’t read says so and opens nothing', async () => {
  shared([{ path: 'content://media/rec.mp4', mimeType: 'video/mp4', duration: null }]);
  jest.mocked(framesFromVideo).mockResolvedValue({ ok: false, reason: 'unsupported', message: 'Fil couldn’t read this video. Try screenshots instead.' } as never);
  renderHook(() => useShareImport());
  await waitFor(() => expect(useToastStore.getState().current?.message).toBe('Fil couldn’t read this video. Try screenshots instead.'));
  // A content address is used as it is; an unknown length is left to the reader.
  expect(framesFromVideo).toHaveBeenCalledWith('content://media/rec.mp4', null, 10);
  expect(router.push).not.toHaveBeenCalled();
});

it('screenshots shared with a video: the screenshots win, as before', async () => {
  shared([
    { path: '/data/a.png', mimeType: 'image/png' },
    { path: '/data/rec.mp4', mimeType: 'video/mp4', duration: 5000 },
  ]);
  jest.mocked(imagesFromFiles).mockResolvedValue({ ok: true, images: [frame(9)] } as never);
  renderHook(() => useShareImport());
  await waitFor(() => expect(router.push).toHaveBeenCalled());
  expect(framesFromVideo).not.toHaveBeenCalled();
});
