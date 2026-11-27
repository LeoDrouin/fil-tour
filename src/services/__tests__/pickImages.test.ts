/**
 * Picking screenshots: a re-render that stalls (seen on a loaded iPhone
 * simulator: still running after 2 minutes) falls back to the picker's own
 * copy instead of leaving the screen waiting forever.
 */
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator } from 'expo-image-manipulator';
import { PREPARE_TIMEOUT_MS, pickImages } from '../images';

jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: { manipulate: jest.fn() }, SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('expo-file-system', () => ({ Directory: jest.fn(), File: jest.fn(), Paths: {} }));

const asset = { uri: 'file:///shot.jpg', width: 750, height: 1334, base64: '/9j/picker-copy' };

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({ canceled: false, assets: [asset] } as never);
});
afterEach(() => jest.useRealTimers());

function manipulatorThatRenders(render: () => Promise<unknown>): void {
  const context = { crop: jest.fn(), resize: jest.fn(), renderAsync: jest.fn(render) };
  jest.mocked(ImageManipulator.manipulate).mockReturnValue(context as never);
}

it('a stalled re-render falls back to the picker copy after the time limit', async () => {
  manipulatorThatRenders(() => new Promise(() => undefined));
  const onPicked = jest.fn();
  const result = pickImages(4, onPicked);
  await jest.advanceTimersByTimeAsync(PREPARE_TIMEOUT_MS - 1);
  expect(onPicked).toHaveBeenCalledWith(1);
  let settled = false;
  void result.then(() => (settled = true));
  await Promise.resolve();
  expect(settled).toBe(false);
  await jest.advanceTimersByTimeAsync(2);
  await expect(result).resolves.toEqual({ ok: true, images: [{ uri: asset.uri, width: 750, height: 1334, input: { mediaType: 'image/jpeg', data: '/9j/picker-copy' } }] });
});

it('a normal re-render is used as is', async () => {
  manipulatorThatRenders(async () => ({ saveAsync: async () => ({ uri: 'file:///out.jpg', width: 750, height: 1334, base64: '/9j/rendered' }) }));
  const result = await pickImages(4);
  expect(result).toEqual({ ok: true, images: [{ uri: 'file:///out.jpg', width: 750, height: 1334, input: { mediaType: 'image/jpeg', data: '/9j/rendered' } }] });
});
