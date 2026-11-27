/**
 * Image input. Screenshots are read into memory for one AI call and are not
 * written to disk. Only profile photos the user chooses are copied into the
 * app's private document folder.
 */
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Directory, File, Paths } from 'expo-file-system';
import type { ImageInput } from './ai/schemas';
import { planAIImage } from './imagePlan';
import { makeId } from '@/utils/id';
import { t } from '@/i18n';

export interface PickedImage {
  uri: string;
  width: number;
  height: number;
  input: ImageInput;
}

export type PickResult =
  | { ok: true; images: PickedImage[] }
  | { ok: false; reason: 'cancelled' | 'too_large' | 'unsupported' | 'error'; message: string };

/** Anthropic's per-image limit is 5 MB of base64; stay under it. */
const MAX_BASE64 = 4_800_000;
/** Anthropic refuses images with a side over 8000 px. */
const API_MAX_PIXELS = 8000;

export function detectMediaType(base64: string): ImageInput['mediaType'] | null {
  if (base64.startsWith('/9j/')) return 'image/jpeg';
  if (base64.startsWith('iVBOR')) return 'image/png';
  if (base64.startsWith('UklGR')) return 'image/webp';
  if (base64.startsWith('R0lGOD')) return 'image/gif';
  return null;
}

function base64Of(asset: ImagePicker.ImagePickerAsset): string | null {
  if (asset.base64) return asset.base64;
  const m = /^data:[^;]+;base64,(.*)$/.exec(asset.uri);
  return m?.[1] ?? null;
}

/**
 * Cuts and scales one image as planned (see imagePlan) and re-encodes every
 * piece as JPEG. A scrolling screenshot comes back as several pieces.
 */
async function prepareForAI(uri: string, width: number, height: number): Promise<PickedImage[]> {
  if (!(width > 0 && height > 0)) {
    const probe = await ImageManipulator.manipulate(uri).renderAsync();
    width = probe.width;
    height = probe.height;
  }
  const pieces: PickedImage[] = [];
  for (const piece of planAIImage(width, height)) {
    const context = ImageManipulator.manipulate(uri);
    if (piece.crop) context.crop(piece.crop);
    if (piece.resize) context.resize(piece.resize);
    const rendered = await context.renderAsync();
    const out = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
    const data = out.base64?.replace(/^data:[^;]+;base64,/, '');
    if (!data) throw new Error('image not rendered');
    pieces.push({ uri: out.uri, width: out.width, height: out.height, input: { mediaType: 'image/jpeg', data } });
  }
  return pieces;
}

/**
 * Longest wait for one image to be re-rendered. The library renders at
 * background priority: on a busy phone (or a loaded test Mac, measured: never
 * within 2 minutes) it can stall. Past this, the picker's own copy is used.
 */
export const PREPARE_TIMEOUT_MS = 12_000;

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('image preparation timed out')), ms);
    work.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

/** The picker's own copy, used only when the image could not be re-rendered. */
function original(asset: ImagePicker.ImagePickerAsset): PickedImage | null {
  const data = base64Of(asset);
  const mediaType = data ? detectMediaType(data) : null;
  if (!data || !mediaType || data.length > MAX_BASE64 || Math.max(asset.width, asset.height) > API_MAX_PIXELS) return null;
  return { uri: asset.uri, width: asset.width, height: asset.height, input: { mediaType, data } };
}

/**
 * `onPicked` runs as soon as the picker closes, with the number of images
 * chosen, so the screen can show them as "preparing" while they're read.
 */
export async function pickImages(max: number, onPicked?: (count: number) => void): Promise<PickResult> {
  let result: ImagePicker.ImagePickerResult;
  try {
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: max > 1,
      selectionLimit: max,
      orderedSelection: true,
      quality: 0.8,
      base64: true,
      exif: false,
    });
  } catch {
    return { ok: false, reason: 'error', message: t('images.permission') };
  }
  if (result.canceled || result.assets.length === 0) {
    return { ok: false, reason: 'cancelled', message: t('images.none') };
  }
  onPicked?.(Math.min(result.assets.length, max));
  const images: PickedImage[] = [];
  for (const asset of result.assets.slice(0, max)) {
    try {
      images.push(...(await withTimeout(prepareForAI(asset.uri, asset.width, asset.height), PREPARE_TIMEOUT_MS)));
    } catch {
      const fallback = original(asset);
      if (!fallback) return { ok: false, reason: 'unsupported', message: t('images.unreadable') };
      images.push(fallback);
    }
  }
  return checked(images, max);
}

/** Pieces must fit in the slots left, and each must stay under the size limit. */
function checked(images: PickedImage[], max: number): PickResult {
  if (images.length > max) return { ok: false, reason: 'too_large', message: t('images.tooLong') };
  if (images.some((i) => i.input.data.length > MAX_BASE64)) return { ok: false, reason: 'too_large', message: t('images.tooLarge') };
  return images.length ? { ok: true, images } : { ok: false, reason: 'cancelled', message: t('images.none') };
}

/** Reads images shared to Fil from another app, prepared the same way as picked ones. */
export async function imagesFromFiles(files: readonly { path: string }[], max: number): Promise<PickResult> {
  try {
    const images: PickedImage[] = [];
    for (const file of files.slice(0, max)) {
      const uri = file.path.startsWith('file://') || file.path.includes('://') ? file.path : `file://${file.path}`;
      images.push(...(await withTimeout(prepareForAI(uri, 0, 0), PREPARE_TIMEOUT_MS)));
    }
    return checked(images, max);
  } catch {
    return { ok: false, reason: 'error', message: t('images.unreadable') };
  }
}

function avatarDir(): Directory {
  return new Directory(Paths.document, 'avatars');
}

/** Lets the user choose a square profile photo, stored privately on device. */
/**
 * Lets the user pick a square photo and keeps a private copy. Resolves null
 * when they cancel; throws a readable message when the photos can't be opened.
 */
export async function pickAvatar(): Promise<string | null> {
  let result: ImagePicker.ImagePickerResult;
  try {
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
      exif: false,
    });
  } catch {
    throw new Error(t('images.permission'));
  }
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) return null;
  if (Platform.OS === 'web') return asset.uri;
  try {
    const dir = avatarDir();
    if (!dir.exists) dir.create({ intermediates: true });
    const dest = new File(dir, `${makeId('a')}.jpg`);
    new File(asset.uri).copy(dest);
    return dest.uri;
  } catch {
    return asset.uri;
  }
}

export function deleteStoredPhoto(uri: string): void {
  if (Platform.OS === 'web' || !uri.includes('/avatars/')) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // Already gone: nothing to clean up.
  }
}

export function deleteAllStoredPhotos(): void {
  if (Platform.OS === 'web') return;
  try {
    const dir = avatarDir();
    if (dir.exists) dir.delete();
  } catch {
    // Nothing stored.
  }
}
