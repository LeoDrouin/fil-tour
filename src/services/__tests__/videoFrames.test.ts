/**
 * Screen recordings read as pictures: when they're taken, duplicates kept
 * once, pictures that fail skipped, limits, unknown lengths, and the
 * temporary pictures deleted once prepared.
 */
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator } from 'expo-image-manipulator';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { File } from 'expo-file-system';
import { frameTimes, framesFromVideo, pickVideoFrames, VIDEO_FRAMES_MAX, VIDEO_MAX_MS } from '../images';

jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: { manipulate: jest.fn() }, SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('expo-video-thumbnails', () => ({ getThumbnailAsync: jest.fn() }));
const deleted: string[] = [];
const mockRawFrames = new Map<string, string>();
jest.mock('expo-file-system', () => ({
  Directory: jest.fn(),
  Paths: {},
  File: jest.fn().mockImplementation((uri: string) => ({
    exists: true,
    delete: () => deleted.push(uri),
    // The picture as the video gave it.
    base64: async () => mockRawFrames.get(uri) ?? `/9j/raw-${/thumb-(\d+)/.exec(uri)?.[1]}`,
  })),
}));

/** Each picture at time `t` renders as `/9j/<content(t)>`. */
function videoShowing(content: (time: number) => string | null): void {
  jest.mocked(VideoThumbnails.getThumbnailAsync).mockImplementation(async (_uri, opts) => {
    const time = opts?.time ?? 0;
    if (content(time) === null) throw new Error('past the end');
    return { uri: `file:///thumb-${time}.jpg`, width: 1179, height: 2556 };
  });
  jest.mocked(ImageManipulator.manipulate).mockImplementation((source) => {
    const time = Number(/thumb-(\d+)/.exec(String(source))?.[1] ?? 0);
    const context = {
      crop: jest.fn(),
      resize: jest.fn(),
      renderAsync: async () => ({ saveAsync: async () => ({ uri: `file:///ready-${time}.jpg`, width: 738, height: 1600, base64: `/9j/${content(time)}` }) }),
    };
    return context as never;
  });
}

beforeEach(() => {
  deleted.length = 0;
  mockRawFrames.clear();
  jest.clearAllMocks();
});

describe('when pictures are taken', () => {
  it('spreads them over the video, leaving out the first and last half second', () => {
    expect(frameTimes(10_000, 10)).toEqual([500, 1786, 3071, 4357, 5643, 6929, 8214, 9500]);
  });

  it('never more than the room left, nor more than one a second or so', () => {
    expect(frameTimes(60_000, 10)).toHaveLength(10);
    expect(frameTimes(60_000, 3)).toEqual([500, 30_000, 59_500]);
    expect(frameTimes(3000, 10)).toEqual([500, 2500]);
    expect(frameTimes(4000, 10)).toEqual([500, 2000, 3500]);
  });

  it('a very short video: one picture in its middle', () => {
    expect(frameTimes(800, 10)).toEqual([400]);
    expect(frameTimes(0, 10)).toEqual([0]);
  });
});

describe('reading a video', () => {
  it('prepares each picture like a screenshot, marked as from a video, and deletes the temporary ones', async () => {
    videoShowing((time) => `screen-${time}`);
    const onPicked = jest.fn();
    const res = await framesFromVideo('file:///rec.mov', 4000, 10, onPicked);
    expect(onPicked).toHaveBeenCalledWith(3);
    expect(res).toEqual({
      ok: true,
      images: [500, 2000, 3500].map((time) => ({ uri: `file:///ready-${time}.jpg`, width: 738, height: 1600, input: { mediaType: 'image/jpeg', data: `/9j/screen-${time}` }, fromVideo: true })),
    });
    expect(deleted).toEqual(['file:///thumb-500.jpg', 'file:///thumb-2000.jpg', 'file:///thumb-3500.jpg']);
  });

  it('keeps the same picture once (a pause while scrolling)', async () => {
    videoShowing((time) => (time < 3000 ? 'top' : 'bottom'));
    const res = await framesFromVideo('file:///rec.mov', 6000, 10, undefined);
    expect(res.ok && res.images.map((i) => i.input.data)).toEqual(['/9j/top', '/9j/bottom']);
    // The repeated pictures are gone from the phone too.
    expect(deleted).toContain('file:///ready-1750.jpg');
  });

  it('a picture that fails is skipped; none at all says the video could not be read', async () => {
    videoShowing((time) => (time === 2000 ? null : `screen-${time}`));
    const res = await framesFromVideo('file:///rec.mov', 4000, 10, undefined);
    expect(res.ok && res.images).toHaveLength(2);

    videoShowing(() => null);
    expect(await framesFromVideo('file:///rec.mov', 3000, 10, undefined)).toMatchObject({ ok: false, reason: 'unsupported', message: 'Fil couldn’t read this video. Try screenshots instead.' });
  });

  it('refuses a video over 3 minutes without reading it', async () => {
    videoShowing((time) => `screen-${time}`);
    expect(await framesFromVideo('file:///rec.mov', VIDEO_MAX_MS + 1, 10, undefined)).toMatchObject({ ok: false, reason: 'too_large' });
    expect(VideoThumbnails.getThumbnailAsync).not.toHaveBeenCalled();
  });

  it('a video of unknown length: pictures every 1.5 s until it ends', async () => {
    videoShowing((time) => (time > 4000 ? null : `screen-${time}`));
    const res = await framesFromVideo('file:///rec.mov', null, 10, undefined);
    expect(res.ok && res.images.map((i) => i.input.data)).toEqual(['/9j/screen-500', '/9j/screen-2000', '/9j/screen-3500']);
    // Stopped at the end: no more tries after the first failure.
    expect(VideoThumbnails.getThumbnailAsync).toHaveBeenCalledTimes(4);
  });

  it('the first picture may be slow (it opens the decoder); a later one too slow is left out', async () => {
    jest.useFakeTimers();
    try {
      videoShowing((time) => `screen-${time}`);
      const quick = jest.mocked(VideoThumbnails.getThumbnailAsync).getMockImplementation()!;
      jest.mocked(VideoThumbnails.getThumbnailAsync).mockImplementation(async (uri, opts) => {
        const time = opts?.time ?? 0;
        // 20 s for the first picture and for the last one.
        if (time === 500 || time === 3500) await new Promise((r) => setTimeout(r, 20_000));
        return quick(uri, opts);
      });
      const done = framesFromVideo('file:///rec.mov', 4000, 10, undefined);
      await jest.advanceTimersByTimeAsync(60_000);
      const res = await done;
      expect(res.ok && res.images.map((i) => i.input.data)).toEqual(['/9j/screen-500', '/9j/screen-2000']);
    } finally {
      jest.useRealTimers();
    }
  });

  it('re-rendering stalls (a loaded test Mac): after one wait, the pictures go as the video gave them, and are kept', async () => {
    jest.useFakeTimers();
    try {
      videoShowing((time) => `screen-${time}`);
      jest.mocked(ImageManipulator.manipulate).mockImplementation(() => ({ crop: jest.fn(), resize: jest.fn(), renderAsync: () => new Promise(() => {}) }) as never);
      const done = framesFromVideo('file:///rec.mov', 4000, 10, undefined);
      // One wait of 12 s, not one per picture.
      await jest.advanceTimersByTimeAsync(13_000);
      const res = await done;
      expect(res).toEqual({
        ok: true,
        images: [500, 2000, 3500].map((time) => ({ uri: `file:///thumb-${time}.jpg`, width: 1179, height: 2556, input: { mediaType: 'image/jpeg', data: `/9j/raw-${time}` }, fromVideo: true })),
      });
      expect(ImageManipulator.manipulate).toHaveBeenCalledTimes(1);
      // Shown on the import screen: not deleted.
      expect(deleted).toEqual([]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('pictures sent as they are: the same one kept once, and no more than the server takes in one request', async () => {
    jest.useFakeTimers();
    try {
      videoShowing((time) => `screen-${time}`);
      jest.mocked(ImageManipulator.manipulate).mockImplementation(() => ({ crop: jest.fn(), resize: jest.fn(), renderAsync: () => new Promise(() => {}) }) as never);
      // 4.5 MB each: three fit under 16 MB, the fourth doesn't. The 2nd repeats the 1st; the 3rd isn't a JPEG.
      const ts = frameTimes(8000, 10);
      expect(ts.length).toBeGreaterThanOrEqual(6);
      const big = (n: number) => `/9j/${String(n).repeat(4_500_000)}`;
      [big(1), big(1), 'iVBORnot-a-jpeg', big(2), big(3), big(4)].forEach((data, i) => mockRawFrames.set(`file:///thumb-${ts[i]}.jpg`, data));
      const done = framesFromVideo('file:///rec.mov', 8000, 10, undefined);
      await jest.advanceTimersByTimeAsync(13_000);
      const res = await done;
      expect(res.ok && res.images.map((i) => i.uri)).toEqual([ts[0], ts[3], ts[4]].map((t) => `file:///thumb-${t}.jpg`));
      expect(deleted).toEqual([ts[1], ts[2], ...ts.slice(5)].map((t) => `file:///thumb-${t}.jpg`));
    } finally {
      jest.useRealTimers();
    }
  });

  it('never more than the analysis can read', async () => {
    videoShowing((time) => `screen-${time}`);
    const res = await framesFromVideo('file:///rec.mov', 120_000, 50, undefined);
    expect(res.ok && res.images).toHaveLength(VIDEO_FRAMES_MAX);
  });
});

describe('picking a video', () => {
  it('opens the videos only, and reads the chosen one with its length', async () => {
    videoShowing((time) => `screen-${time}`);
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///rec.mov', width: 1179, height: 2556, duration: 4000, type: 'video' }] } as never);
    const res = await pickVideoFrames(10);
    expect(jest.mocked(ImagePicker.launchImageLibraryAsync).mock.calls[0]![0]).toMatchObject({ mediaTypes: ['videos'], allowsMultipleSelection: false });
    expect(res.ok && res.images).toHaveLength(3);
  });

  it('closed without choosing: nothing happens', async () => {
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({ canceled: true, assets: null } as never);
    expect(await pickVideoFrames(10)).toMatchObject({ ok: false, reason: 'cancelled' });
  });
});

describe('the exact pictures (Android)', () => {
  it('the video reader takes the exact frame, not the nearest key frame (patches/expo-video-thumbnails)', () => {
    // A screen recording may have a key frame only every 10 s: with the nearest
    // key frame, every picture of a scroll was the same and Fil kept just one.
    const { readFileSync } = jest.requireActual<typeof import('fs')>('fs');
    const { join } = jest.requireActual<typeof import('path')>('path');
    const source = readFileSync(join(__dirname, '../../../node_modules/expo-video-thumbnails/android/src/main/java/expo/modules/videothumbnails/VideoThumbnailsModule.kt'), 'utf8');
    expect(source).toMatch(/MediaMetadataRetriever\.OPTION_CLOSEST\s/);
    expect(source).not.toContain('OPTION_CLOSEST_SYNC');
  });
});

describe('one decoder for the whole video (iPhone)', () => {
  it('the video reader keeps its generator between the pictures of one video, and never blocks (patches/expo-video-thumbnails)', () => {
    // A new generator per picture opened the decoder again each time, and the
    // blocking calls never returned on the iPhone simulator of a test Mac.
    const { readFileSync } = jest.requireActual<typeof import('fs')>('fs');
    const { join } = jest.requireActual<typeof import('path')>('path');
    const source = readFileSync(join(__dirname, '../../../node_modules/expo-video-thumbnails/ios/VideoThumbnailsModule.swift'), 'utf8');
    expect(source).toContain('last.url == url');
    expect(source).toContain('await asset.load(.duration)');
    expect(source).toContain('await entry.generator.image(at: time)');
    expect(source).toContain('requestedTimeToleranceBefore = time < entry.duration ? .zero : .positiveInfinity');
  });
});

// The File mock is only there to record deletions.
void File;
