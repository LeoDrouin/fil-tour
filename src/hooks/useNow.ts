import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

/**
 * One app-wide clock, ticking every minute and when the app returns to the
 * foreground. Every screen shares the same `now`, so derived readings are
 * computed once instead of once per mounted screen.
 */
const TICK_MS = 60_000;
let current = new Date();
const listeners = new Set<() => void>();
let stop: (() => void) | null = null;

function tick(): void {
  current = new Date();
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!stop) {
    // Catch up after a period with no subscribers.
    if (Date.now() - current.getTime() >= TICK_MS) current = new Date();
    const id = setInterval(tick, TICK_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') tick();
    });
    stop = () => {
      clearInterval(id);
      sub.remove();
    };
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && stop) {
      stop();
      stop = null;
    }
  };
}

const snapshot = () => current;

/** Current time, shared across the app and refreshed every minute. */
export function useNow(): Date {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
