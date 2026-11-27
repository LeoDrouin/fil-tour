/** Small, pure text heuristics shared by the signals engine. */

const EMOJI_RE = /\p{Extended_Pictographic}/gu;
const LAUGH_RE = /\b(?:a?ha(?:ha)+h?|he(?:he)+|lol+|lmao+|mdr+|ptdr+|jaja+)\b/giu;
const LAUGH_EMOJI_RE = /😂|🤣|😆|😹/gu;
const FLIRT_WORDS_RE =
  /\b(?:cute|sexy|hot|gorgeous|handsome|beautiful|kiss|drinks?|tonight|miss(?:ed)? you|thinking (?:of|about) you|charming|trouble|mignon(?:ne)?|bisous?|canon|charmante?|craquante?|ce soir|un verre|tu me manques|je pense à toi|beau gosse|jolie?)\b/giu;
const FLIRT_EMOJI_RE = /😏|😘|😉|😍|🥰|😻|❤️|💕|💋|🔥|😈|🙈/gu;

export function countEmoji(text: string): number {
  return (text.match(EMOJI_RE) ?? []).length;
}

export function hasQuestion(text: string): boolean {
  return text.includes('?');
}

export function laughCount(text: string): number {
  return (text.match(LAUGH_RE) ?? []).length + (text.match(LAUGH_EMOJI_RE) ?? []).length;
}

export function exclamationCount(text: string): number {
  return (text.match(/!/g) ?? []).length;
}

export function flirtScore(text: string): number {
  const words = (text.match(FLIRT_WORDS_RE) ?? []).length;
  const emoji = (text.match(FLIRT_EMOJI_RE) ?? []).length;
  return words + emoji * 1.5;
}

/** Warmth markers per message: laughs, exclamations, emoji. Capped at 3. */
export function enthusiasm(text: string): number {
  return Math.min(3, laughCount(text) + exclamationCount(text) * 0.5 + countEmoji(text) * 0.6);
}

/** Case- and spacing-insensitive form, to compare message texts. */
export function normText(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Loose key to spot the same message read twice from screenshots: the AI may
 * write ’ or ', a slightly different emoji, or other punctuation each time.
 * Emoji-only messages keep their exact text, or "😂" and "🔥" would collide.
 */
export function messageKey(s: string): string {
  const loose = s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‘’`´]/g, "'")
    .replace(/[^\p{L}\p{N}' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return loose || normText(s);
}

/** A message the AI only saw part of: it starts or ends with an ellipsis. */
export function isCutText(s: string): boolean {
  return /^\s*(…|\.\.\.)|(…|\.\.\.)\s*$/.test(s);
}

export function wordCount(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

export function clamp(n: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, n));
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const a = s[mid] ?? 0;
  return s.length % 2 ? a : ((s[mid - 1] ?? a) + a) / 2;
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * The first character as the eye sees it: a whole emoji (flag, skin tone,
 * family joined with ZWJ) or a letter with its accents, never half of one.
 */
const FIRST_GRAPHEME = /^(?:\p{RI}\p{RI}|\p{Extended_Pictographic}️?\p{EMod}?(?:‍\p{Extended_Pictographic}️?\p{EMod}?)*|[\s\S]\p{M}*)/u;

function firstGrapheme(word: string): string {
  return FIRST_GRAPHEME.exec(word)?.[0] ?? '';
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = firstGrapheme(parts[0] ?? '') || '?';
  // An emoji says it all on its own; a second letter would only crowd it.
  if (/\p{Extended_Pictographic}|\p{RI}/u.test(first)) return first;
  const lastWord = parts.length > 1 ? (parts[parts.length - 1] ?? '') : '';
  const second = /^\p{Extended_Pictographic}|^\p{RI}/u.test(lastWord) ? '' : firstGrapheme(lastWord);
  return (first + second).toUpperCase();
}

export function truncate(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}
