import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * True when the user asked the OS to reduce motion. Animations then settle instantly.
 * One shared subscription for the whole app: every Pressable reads it.
 */
let reduce = false;
let started = false;
const listeners = new Set<() => void>();

function set(v: boolean): void {
  if (v === reduce) return;
  reduce = v;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!started) {
    started = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(set)
      .catch(() => undefined);
    AccessibilityInfo.addEventListener('reduceMotionChanged', set);
  }
  return () => listeners.delete(listener);
}

const snapshot = () => reduce;

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
