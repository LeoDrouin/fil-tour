import { Platform, useWindowDimensions } from 'react-native';

/**
 * Fil on a computer (the web app in a window at least this wide) gets the
 * desktop layout: a sidebar instead of the tab bar, wider pages laid out in
 * columns, dialogs instead of bottom sheets. A narrow browser window (or a
 * phone's browser) keeps the phone layout.
 */
export const DESKTOP_MIN_WIDTH = 900;
/** From this width the sidebar shows its labels; below, icons only. */
export const SIDEBAR_FULL_WIDTH = 1200;

export const SIDEBAR_FULL = 248;
export const SIDEBAR_RAIL = 84;

/** Readable width of a page's column on a computer (lists, dashboards). */
export const DESKTOP_CONTENT_MAX = 1080;
/** Text-first pages (forms, a conversation, a chat) stay narrower: long lines are hard to read. */
export const DESKTOP_READING_MAX = 720;

export function isDesktopWidth(width: number): boolean {
  return Platform.OS === 'web' && width >= DESKTOP_MIN_WIDTH;
}

export function useDesktop(): boolean {
  const { width } = useWindowDimensions();
  return isDesktopWidth(width);
}

/** 'full' (labels), 'rail' (icons) or null (phone layout: no sidebar). */
export function useSidebarMode(): 'full' | 'rail' | null {
  const { width } = useWindowDimensions();
  if (!isDesktopWidth(width)) return null;
  return width >= SIDEBAR_FULL_WIDTH ? 'full' : 'rail';
}
