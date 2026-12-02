/**
 * @jest-environment jsdom
 */
/**
 * Screenshots chosen in a browser: when shrinking one stalls (a slow phone),
 * the file itself is used, as the apps use the picker's copy; a file too big
 * for the AI as it is still says it can't be read. The file chooser keeps a
 * choice that arrives late (a photo from the cloud) in browsers that report
 * "cancel" themselves.
 */
import { ImageManipulator } from 'expo-image-manipulator';
import { PREPARE_TIMEOUT_MS, chooseFiles, imagesFromBrowserFiles } from '../images';

jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: { manipulate: jest.fn() }, SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('expo-file-system', () => ({ Directory: jest.fn(), File: jest.fn(), Paths: {} }));

/** The first bytes of a PNG: enough for its type to be recognised. */
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

let size = { width: 1080, height: 2400 };
class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = 0;
  naturalHeight = 0;
  set src(_: string) {
    this.naturalWidth = size.width;
    this.naturalHeight = size.height;
    setTimeout(() => this.onload?.(), 0);
  }
}

beforeEach(() => {
  jest.useFakeTimers();
  size = { width: 1080, height: 2400 };
  Object.assign(URL, { createObjectURL: jest.fn(() => 'blob:shot'), revokeObjectURL: jest.fn() });
  (globalThis as unknown as { Image: unknown }).Image = FakeImage;
  // Shrinking never finishes.
  jest.mocked(ImageManipulator.manipulate).mockReturnValue({ crop: jest.fn(), resize: jest.fn(), renderAsync: jest.fn(() => new Promise(() => undefined)) } as never);
});
afterEach(() => jest.useRealTimers());

/** Past the time limit, then the file read and the picture's size, each on its own timer. */
async function settle(): Promise<void> {
  await jest.advanceTimersByTimeAsync(PREPARE_TIMEOUT_MS + 50);
  for (let i = 0; i < 10; i++) await jest.advanceTimersByTimeAsync(20);
}

it('shrinking stalls: the screenshot as it is', async () => {
  const result = imagesFromBrowserFiles([new Blob([PNG], { type: 'image/png' })], 6);
  await settle();
  const out = await result;
  expect(out.ok).toBe(true);
  if (out.ok) {
    expect(out.images).toHaveLength(1);
    expect(out.images[0]).toMatchObject({ width: 1080, height: 2400, input: { mediaType: 'image/png' } });
    // Its own copy, not the file's address (let go of 30 s later).
    expect(out.images[0]!.uri.startsWith('data:image/png;base64,')).toBe(true);
  }
});

it('too large for the AI as it is: still "can\'t read it"', async () => {
  size = { width: 1080, height: 9000 };
  const result = imagesFromBrowserFiles([new Blob([PNG], { type: 'image/png' })], 6);
  await settle();
  await expect(result).resolves.toMatchObject({ ok: false, reason: 'error' });
});

it('the chooser keeps a choice that arrives seconds after the page is back in front', async () => {
  const chosen = chooseFiles('image/*', true);
  const input = document.querySelector('input[type=file]') as HTMLInputElement;
  expect('oncancel' in input).toBe(true);
  window.dispatchEvent(new Event('focus'));
  await jest.advanceTimersByTimeAsync(3000);
  const file = new File([PNG], 'shot.png', { type: 'image/png' });
  Object.defineProperty(input, 'files', { value: [file] });
  input.dispatchEvent(new Event('change'));
  await expect(chosen).resolves.toEqual([file]);
});
