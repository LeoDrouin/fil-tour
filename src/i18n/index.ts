/**
 * Tiny, typed i18n. Every string lives in `sections/*`, each section holding
 * its English source and the French translation side by side; a missing
 * translation is a type error.
 *
 * The active language is module state: the root layout sets it before
 * rendering and remounts the app when it changes, so `t()` can be called
 * anywhere (components, domain logic) without a hook.
 */
import { en, fr, type Key } from './dictionary';

export type { Key };
export type Lang = 'en' | 'fr';
export const LANGS: readonly Lang[] = ['en', 'fr'];
export const LANG_LABEL: Record<Lang, string> = { en: 'English', fr: 'Français' };

let current: Lang = 'en';

export function setLanguage(lang: Lang): void {
  current = lang;
  // A browser: the page says which language it is in, so screen readers read it with the
  // right voice and the browser doesn't offer to "translate from French" a page in English.
  if (typeof document !== 'undefined' && document.documentElement) document.documentElement.lang = lang;
}

export function getLanguage(): Lang {
  return current;
}

type Params = Record<string, string | number>;

function fill(s: string, params?: Params): string {
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/**
 * In a browser (computer, or a phone's browser) a text can have its own
 * version, under the same key + "@web" (e.g. notifications, which a browser
 * handles differently). Phones and tests never have a `document`.
 */
const BROWSER = typeof document !== 'undefined';
/**
 * With a mouse (a computer), "tap" becomes "click" and a long press a right-click:
 * those texts have a "@mouse" version. A phone's or tablet's browser keeps the touch wording.
 */
const MOUSE = BROWSER && typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/** Translate a key, filling `{placeholders}`. */
export function t(key: Key, params?: Params): string {
  const dict = current === 'fr' ? fr : en;
  const mouse = MOUSE ? (`${key}@mouse` as Key) : null;
  const web = BROWSER ? (`${key}@web` as Key) : null;
  const text = (mouse && (dict[mouse] ?? en[mouse])) || (web && (dict[web] ?? en[web])) || dict[key] || en[key];
  return fill(text, params);
}

/** A computer's mouse (not a finger): for hints about dragging, right-clicking, Ctrl+V. */
export function hasMouse(): boolean {
  return MOUSE;
}

/** Singular/plural pick (French treats 0 and 1 as singular). `{count}` is filled. */
export function tn(one: Key, other: Key, count: number, params?: Params): string {
  const singular = current === 'fr' ? Math.abs(count) < 2 : count === 1;
  return t(singular ? one : other, { count, ...params });
}

/**
 * A record whose values are translated on every read, so module-level label
 * maps (`STAGE_LABEL[stage]`) always follow the current language.
 */
export function labels<K extends string>(map: Record<K, Key>): Record<K, string> {
  const out = {} as Record<K, string>;
  for (const k of Object.keys(map) as K[]) {
    Object.defineProperty(out, k, { enumerable: true, get: () => t(map[k]) });
  }
  return out;
}

/** Language used until the user picks one: French, whatever the device says. Tests run in English. */
export function defaultLanguage(): Lang {
  return process.env.NODE_ENV === 'test' ? 'en' : 'fr';
}

/**
 * " at {place}" for message templates. French contracts the article:
 * "Le Petit Bar" → " au Petit Bar", "Les Halles" → " aux Halles".
 */
export function atPlace(place: string): string {
  const p = place.trim();
  if (!p) return '';
  if (current === 'fr') {
    const le = /^le\s+(.+)$/i.exec(p);
    if (le) return ` au ${le[1]}`;
    const les = /^les\s+(.+)$/i.exec(p);
    if (les) return ` aux ${les[1]}`;
  }
  return t('confirm.at', { place: p });
}

/** Quoted words someone said, with the language's quote marks: « … » in French, “…” in English. */
export function quote(text: string): string {
  return current === 'fr' ? `« ${text} »` : `“${text}”`;
}
