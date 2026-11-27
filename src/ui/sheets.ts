import { useContext } from 'react';
import { Platform } from 'react-native';
import { NavigationContext, NavigationRouteContext } from '@react-navigation/native';

/**
 * Screens shown as a card sliding up over the app (app/_layout.tsx gives them
 * `presentation: 'modal'`). On iPhone that card starts below the status bar,
 * so its content must not leave room for the status bar a second time.
 * On Android the same screens fill the whole display.
 */
export const SHEET_ROUTES = ['import', 'person/new', 'person/[id]/edit', 'date/plan'] as const;

/** Screens that cover the whole display, status bar included (app/_layout.tsx). */
const FULL_SCREEN_MODALS = new Set<string>(['brief']);

const SHEETS = new Set<string>(SHEET_ROUTES);

/**
 * Whether this screen is shown inside an iPhone card (no status bar above its content).
 * That is a card screen itself, or any screen opened from one: iPhone keeps
 * screens opened from a card inside that card (e.g. "Demande à Fil" from
 * "Planifier un date").
 */
export function useInSheet(): boolean {
  const route = useContext(NavigationRouteContext);
  const navigation = useContext(NavigationContext);
  if (Platform.OS !== 'ios' || !route) return false;
  if (SHEETS.has(route.name)) return true;
  const routes = navigation?.getState()?.routes ?? [];
  const at = routes.findIndex((r) => r.key === route.key);
  for (let i = at - 1; i >= 0; i--) {
    const name = routes[i]?.name ?? '';
    if (SHEETS.has(name)) return true;
    if (FULL_SCREEN_MODALS.has(name)) return false;
  }
  return false;
}
