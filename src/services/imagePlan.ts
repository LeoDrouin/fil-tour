/**
 * How an image is cut and scaled before it goes to the AI. Pure, so it can be
 * tested and reused by the live tests.
 *
 * - The API refuses images over 8000 px and shrinks anything large anyway, so
 *   a scrolling screenshot would arrive unreadable. Tall images are cut into
 *   phone-screen-shaped slices that overlap a little (the AI merges overlaps).
 * - Every piece is scaled so its long side is at most AI_MAX_SIDE: still sharp
 *   enough to read any chat, and about 2.5x cheaper than a full-size screenshot.
 */

/** Long side of every image sent to the AI. */
export const AI_MAX_SIDE = 1600;
/** Height / width of one slice: a typical phone screen. */
const SLICE_RATIO = 2.2;
/** Only images taller than this ratio are sliced (20:9 and 21:9 phones stay whole). */
const SLICE_ABOVE = 2.6;
/** Share of each slice repeated in the next one, so no message is cut in half without a full copy. */
const OVERLAP = 0.08;

export interface Crop {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

export interface ImagePiece {
  /** Null when the whole image is used. */
  crop: Crop | null;
  /** Target size after the crop, or null when it is already small enough. */
  resize: { width: number } | { height: number } | null;
}

function fit(width: number, height: number): ImagePiece['resize'] {
  if (Math.max(width, height) <= AI_MAX_SIDE) return null;
  return height >= width ? { height: AI_MAX_SIDE } : { width: AI_MAX_SIDE };
}

export function planAIImage(width: number, height: number): ImagePiece[] {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (h <= w * SLICE_ABOVE) return [{ crop: null, resize: fit(w, h) }];

  const slice = Math.round(w * SLICE_RATIO);
  const step = Math.round(slice * (1 - OVERLAP));
  const count = Math.ceil((h - slice) / step) + 1;
  return Array.from({ length: count }, (_, i) => {
    // The last slice is aligned to the bottom, where the newest messages are.
    const originY = i === count - 1 ? h - slice : i * step;
    return { crop: { originX: 0, originY, width: w, height: slice }, resize: fit(w, slice) };
  });
}
