/**
 * Image input. Screenshots are read into memory for one AI call and are not
 * written to disk. Only profile photos the user chooses are copied into the
 * app's private document folder.
 */
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { Directory, File, Paths } from 'expo-file-system';
import { ANALYZE_MAX_IMAGES, type ImageInput } from './ai/schemas';
import { planAIImage } from './imagePlan';
import { t } from '@/i18n';

export interface PickedImage {
  uri: string;
  width: number;
  height: number;
  input: ImageInput;
  /** A picture taken from a screen recording (they overlap a lot; the AI is told). */
  fromVideo?: true;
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

/** A browser file as it is (base64), if the AI can take it that way; null otherwise. */
async function originalFile(file: Blob, url: string): Promise<PickedImage | null> {
  try {
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    const mediaType = detectMediaType(data);
    if (!mediaType || data.length > MAX_BASE64) return null;
    const size = await withTimeout(
      new Promise<{ width: number; height: number }>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => reject(new Error('unreadable'));
        img.src = url;
      }),
      PREPARE_TIMEOUT_MS,
    );
    if (!size.width || Math.max(size.width, size.height) > API_MAX_PIXELS) return null;
    // Its own copy (the file's address is let go of shortly after).
    return { uri: `data:${mediaType};base64,${data}`, width: size.width, height: size.height, input: { mediaType, data } };
  } catch {
    return null;
  }
}

/**
 * Computer: the browser's file chooser. (expo-image-picker's web version
 * crashes in Firefox, which reports the choice twice.) Resolves the chosen
 * files, or null when the chooser is closed without choosing.
 */
// Blob, not File: this module's File is expo-file-system's.
export function chooseFiles(accept: string, multiple: boolean): Promise<Blob[] | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.style.display = 'none';
    document.body.appendChild(input);
    let done = false;
    const finish = (files: Blob[] | null) => {
      if (done) return;
      done = true;
      input.remove();
      window.removeEventListener('focus', onFocus);
      resolve(files);
    };
    input.addEventListener('change', () => finish(input.files?.length ? Array.from(input.files) : null));
    // Firefox can report "cancel" right before the choice itself: a moment's wait settles it.
    input.addEventListener('cancel', () => setTimeout(() => finish(input.files?.length ? Array.from(input.files) : null), 400));
    // Only browsers without the "cancel" event guess from the window getting the focus back.
    // (Elsewhere that guess lost choices: a phone's picker can hand over a photo from the
    // cloud more than a second after the page is back in front.)
    const onFocus = () => setTimeout(() => finish(input.files?.length ? Array.from(input.files) : null), 1000);
    if (!('oncancel' in input)) window.addEventListener('focus', onFocus);
    input.click();
  });
}

/**
 * `onPicked` runs as soon as the picker closes, with the number of images
 * chosen, so the screen can show them as "preparing" while they're read.
 */
export async function pickImages(max: number, onPicked?: (count: number) => void): Promise<PickResult> {
  if (Platform.OS === 'web') {
    const files = await chooseFiles('image/*', max > 1);
    if (!files?.length) return { ok: false, reason: 'cancelled', message: t('images.none') };
    onPicked?.(Math.min(files.length, max));
    return imagesFromBrowserFiles(files, max);
  }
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

/**
 * Computer: images dropped onto Fil or pasted (Ctrl+V), prepared the same way
 * as picked ones. Files that aren't images are skipped.
 */
export async function imagesFromBrowserFiles(files: readonly Blob[], max: number): Promise<PickResult> {
  const pictures = files.filter((f) => f.type.startsWith('image/')).slice(0, max);
  if (pictures.length === 0) return { ok: false, reason: 'unsupported', message: t('images.notImage') };
  const urls: string[] = [];
  try {
    const images: PickedImage[] = [];
    for (const file of pictures) {
      const url = URL.createObjectURL(file);
      urls.push(url);
      try {
        images.push(...(await withTimeout(prepareForAI(url, 0, 0), PREPARE_TIMEOUT_MS)));
      } catch (e) {
        // Too slow or failed to shrink (a slow phone): the picture as it is, like the apps do.
        const fallback = await originalFile(file, url);
        if (!fallback) throw e;
        images.push(fallback);
      }
    }
    return checked(images, max);
  } catch {
    return { ok: false, reason: 'error', message: t('images.unreadable') };
  } finally {
    // The prepared copies are data of their own: the files' addresses can go.
    setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 30_000);
  }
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

/* ---------------------------- Screen recordings ---------------------------- */

/** Most pictures taken from one screen recording: what one analysis can read. */
export const VIDEO_FRAMES_MAX = ANALYZE_MAX_IMAGES;
/** Longest screen recording read. */
export const VIDEO_MAX_MS = 3 * 60_000;
/** At most one picture every this long: a slow scroll moves about a screen in that time. */
const FRAME_EVERY_MS = 1200;
/** The start and end of a recording often show the record button or the control panel. */
const EDGE_MS = 500;
/** Unknown length (some shared videos): pictures this far apart, until the video ends. */
const UNKNOWN_STEP_MS = 1500;
/**
 * The first picture opens the video's decoder, which can take seconds (the
 * same decoder then serves the others): it gets longer than the others.
 */
const FIRST_FRAME_TIMEOUT_MS = 30_000;

/**
 * When to take pictures from a recording of `durationMs`: evenly spread over
 * it, the edges left out, one per FRAME_EVERY_MS at most and `max` in all.
 */
export function frameTimes(durationMs: number, max: number): number[] {
  const most = Math.max(1, Math.floor(max));
  if (!(durationMs > 0)) return [0];
  const edge = durationMs >= 4 * EDGE_MS ? EDGE_MS : Math.round(durationMs * 0.05);
  const start = edge;
  const span = Math.max(0, durationMs - 2 * edge);
  const count = Math.min(most, Math.floor(span / FRAME_EVERY_MS) + 1);
  if (count <= 1) return [Math.round(start + span / 2)];
  return Array.from({ length: count }, (_, i) => Math.round(start + (span * i) / (count - 1)));
}

/** A picture taken out of the video is only needed until it's prepared. */
function forget(uri: string): void {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Left in the cache folder, which the system empties.
  }
}

/**
 * Room for the pictures of one video sent as the video gave them (full size),
 * under the 20 MB the server takes in one request.
 */
const VIDEO_AS_IS_BUDGET = 16_000_000;

/**
 * A picture of the video as it was taken out (a JPEG the AI can read), for when
 * re-rendering stalls (a loaded test Mac: measured, never within 2 minutes).
 * Null if the AI couldn't take it that way.
 */
async function frameAsIs(frame: VideoThumbnails.VideoThumbnailsResult): Promise<PickedImage | null> {
  if (Math.max(frame.width, frame.height) > API_MAX_PIXELS) return null;
  const data = await withTimeout(new File(frame.uri).base64(), PREPARE_TIMEOUT_MS);
  if (detectMediaType(data) !== 'image/jpeg' || data.length > MAX_BASE64) return null;
  return { uri: frame.uri, width: frame.width, height: frame.height, input: { mediaType: 'image/jpeg', data } };
}

/**
 * Reads a screen recording of a conversation as pictures, prepared like
 * screenshots. The same picture twice (a pause in the scroll, or a player
 * that only stops on key frames) is kept once. `onPicked` gets the number of
 * pictures planned, so the screen can show them as "preparing".
 */
export async function framesFromVideo(uri: string, durationMs: number | null, room: number, onPicked?: (count: number) => void): Promise<PickResult> {
  const max = Math.min(Math.floor(room), VIDEO_FRAMES_MAX);
  if (max < 1) return { ok: false, reason: 'too_large', message: t('images.tooLong') };
  if (durationMs !== null && durationMs > VIDEO_MAX_MS) return { ok: false, reason: 'too_large', message: t('video.tooLong', { min: VIDEO_MAX_MS / 60_000 }) };
  const known = durationMs !== null && durationMs > 0;
  const times = known ? frameTimes(durationMs, max) : Array.from({ length: max }, (_, i) => EDGE_MS + i * UNKNOWN_STEP_MS);
  onPicked?.(times.length);
  const images: PickedImage[] = [];
  const seen = new Set<string>();
  // Once re-rendering has stalled, the next pictures go as they are, without waiting again.
  let stalled = false;
  let asIsSize = 0;
  for (const time of times) {
    let frame: VideoThumbnails.VideoThumbnailsResult;
    try {
      frame = await withTimeout(VideoThumbnails.getThumbnailAsync(uri, { time, quality: 0.9 }), time === times[0] ? FIRST_FRAME_TIMEOUT_MS : PREPARE_TIMEOUT_MS);
    } catch {
      // Past the end of a video of unknown length: done. Otherwise, one picture missing.
      if (!known && images.length) break;
      continue;
    }
    let kept = false;
    try {
      let pieces: PickedImage[] | null = null;
      if (!stalled) {
        try {
          pieces = await withTimeout(prepareForAI(frame.uri, frame.width, frame.height), PREPARE_TIMEOUT_MS);
        } catch {
          stalled = true;
        }
      }
      if (!pieces) {
        const asIs = await frameAsIs(frame);
        pieces = asIs && asIsSize + asIs.input.data.length <= VIDEO_AS_IS_BUDGET ? [asIs] : [];
      }
      for (const piece of pieces) {
        if (seen.has(piece.input.data)) {
          if (piece.uri !== frame.uri) forget(piece.uri);
          continue;
        }
        seen.add(piece.input.data);
        images.push({ ...piece, fromVideo: true });
        if (piece.uri === frame.uri) {
          kept = true;
          asIsSize += piece.input.data.length;
        }
      }
    } catch {
      // This picture couldn't be prepared: the others still tell the conversation.
    } finally {
      if (!kept) forget(frame.uri);
    }
  }
  if (images.length === 0) return { ok: false, reason: 'unsupported', message: t('video.unreadable') };
  if (images.some((i) => i.input.data.length > MAX_BASE64)) return { ok: false, reason: 'too_large', message: t('images.tooLarge') };
  return { ok: true, images: images.slice(0, max) };
}

/** A screen recording from the phone's library, read as pictures (see framesFromVideo). */
export async function pickVideoFrames(room: number, onPicked?: (count: number) => void): Promise<PickResult> {
  if (Platform.OS === 'web') return { ok: false, reason: 'unsupported', message: t('video.unreadable') };
  let result: ImagePicker.ImagePickerResult;
  try {
    result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsMultipleSelection: false });
  } catch {
    return { ok: false, reason: 'error', message: t('images.permission') };
  }
  if (result.canceled || result.assets.length === 0) return { ok: false, reason: 'cancelled', message: t('images.none') };
  const asset = result.assets[0]!;
  return framesFromVideo(asset.uri, typeof asset.duration === 'number' ? asset.duration : null, room, onPicked);
}

function avatarDir(): Directory {
  return new Directory(Paths.document, 'avatars');
}

/** Side of a stored profile photo: sharp on a large avatar, ~15-25 KB. */
export const AVATAR_PX = 320;

/**
 * A profile photo as a small JPEG kept inside the person's record (data URI),
 * so it travels with the encrypted sync to the user's other devices.
 * Off-centre pictures are cut to their middle square first.
 */
export async function avatarThumbnail(uri: string, width = 0, height = 0): Promise<string> {
  if (!(width > 0 && height > 0)) {
    const probe = await ImageManipulator.manipulate(uri).renderAsync();
    width = probe.width;
    height = probe.height;
  }
  const side = Math.min(width, height);
  const context = ImageManipulator.manipulate(uri);
  if (width !== height) context.crop({ originX: Math.floor((width - side) / 2), originY: Math.floor((height - side) / 2), width: side, height: side });
  if (side > AVATAR_PX) context.resize({ width: AVATAR_PX, height: AVATAR_PX });
  const rendered = await context.renderAsync();
  const out = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.72, base64: true });
  const data = out.base64?.replace(/^data:[^;]+;base64,/, '');
  if (!data) throw new Error('photo not rendered');
  return `data:image/jpeg;base64,${data}`;
}

/**
 * Lets the user pick a photo and returns it as a small stored thumbnail.
 * Resolves null when they cancel; throws a readable message when the photos
 * can't be opened or the picture can't be read.
 */
export async function pickAvatar(): Promise<string | null> {
  if (Platform.OS === 'web') {
    const file = (await chooseFiles('image/*', false))?.[0];
    if (!file) return null;
    if (!file.type.startsWith('image/')) throw new Error(t('images.notImage'));
    const url = URL.createObjectURL(file);
    try {
      return await withTimeout(avatarThumbnail(url), PREPARE_TIMEOUT_MS);
    } catch {
      throw new Error(t('images.unreadable'));
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  let result: ImagePicker.ImagePickerResult;
  try {
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
      // Kept as a way out: the picker's own (square, framed) copy, if shrinking it stalls.
      base64: true,
      exif: false,
    });
  } catch {
    throw new Error(t('images.permission'));
  }
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) return null;
  try {
    return await withTimeout(avatarThumbnail(asset.uri, asset.width, asset.height), PREPARE_TIMEOUT_MS);
  } catch {
    // The image library renders at background priority and can stall on a busy phone:
    // the picker's copy then, if it's small enough to keep and sync (≈ 450 KB).
    const data = asset.base64?.replace(/^data:[^;]+;base64,/, '');
    const type = data ? detectMediaType(data) : null;
    if (data && type && data.length <= AVATAR_FALLBACK_MAX) return `data:${type};base64,${data}`;
    throw new Error(t('images.unreadable'));
  }
}

/** Largest picker copy kept as a profile photo when it couldn't be shrunk (base64 characters). */
const AVATAR_FALLBACK_MAX = 600_000;

/**
 * Photos chosen before version 2.1 were files in the app's folder: they are
 * turned into thumbnails once (so they sync too) and the files removed.
 * Returns the new value for each photo it could convert.
 */
export async function convertLegacyPhotos(uris: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (Platform.OS === 'web') return out;
  for (const uri of uris) {
    if (uri.startsWith('data:')) continue;
    try {
      out.set(uri, await withTimeout(avatarThumbnail(uri), PREPARE_TIMEOUT_MS));
    } catch {
      // Unreadable (file gone): left as is; the avatar shows initials instead.
    }
  }
  return out;
}

/** Removes a photo file left by an earlier version (thumbnails need no cleanup). */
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
