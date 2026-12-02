import React, { useSyncExternalStore } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { colors } from '@/design/colors';
import { space } from '@/design/layout';
import { EmptyState } from '@/fil/States';
import { freezeWrites } from '@/state/kv';
import { t } from '@/i18n';

/**
 * Computer: Fil runs in one tab (or installed window) at a time. Two tabs
 * would each keep their own copy of the data in memory and save over each
 * other's changes. A second tab offers to take over; the first one then steps
 * aside (stops saving, so nothing it still holds overwrites the newer data).
 *
 * Uses the browser's Web Locks (one holder at a time, released when a tab
 * closes or crashes) and a BroadcastChannel to ask the holder to let go.
 * The lock belongs to the page, not to this component: the app being rebuilt
 * (the browser's forward button, a language change) never lets it go.
 * The lock is let go when the page is left (Safari keeps left pages in memory).
 * Browsers without Web Locks: no gate.
 */
type State = 'checking' | 'active' | 'elsewhere' | 'taken';

const LOCK = 'fil-active-tab';
const CHANNEL = 'fil-tabs';

const supported = Platform.OS === 'web' && typeof navigator !== 'undefined' && !!navigator.locks && typeof BroadcastChannel !== 'undefined';

let state: State = supported ? 'checking' : 'active';
const listeners = new Set<() => void>();
function set(next: State): void {
  state = next;
  listeners.forEach((l) => l());
}

let started = false;
let release: (() => void) | null = null;

/** Takes the lock if no other tab holds it; otherwise this tab steps aside. */
function acquire(): void {
  void navigator.locks
    .request(LOCK, { ifAvailable: true }, (lock) => {
      if (!lock) {
        freezeWrites();
        set('elsewhere');
        return undefined;
      }
      set('active');
      // Held as long as this promise is pending: until another tab takes over, or the page is left.
      return new Promise<void>((resolve) => {
        release = resolve;
      });
    })
    .catch(() => set('active'));
}

function start(): void {
  if (!supported || started) return;
  started = true;
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (e: MessageEvent) => {
    // Another tab takes over: stop saving, then let go of the lock.
    if (e.data === 'takeover' && release) {
      freezeWrites();
      set('taken');
      release();
      release = null;
    }
  };
  // Leaving the page (reload, another address, back): the lock goes with it. Safari keeps
  // a page it leaves in memory for "back", lock included: Fil, opened again in the same
  // tab, then said it was open in another one.
  window.addEventListener('pagehide', () => {
    release?.();
    release = null;
  });
  // That page brought back by "back": what it holds in memory may be older than what was
  // saved since (by the page that followed it): it starts over, and takes the lock again.
  window.addEventListener('pageshow', (e: PageTransitionEvent) => {
    if (e.persisted) window.location.reload();
  });
  acquire();
}

function subscribe(listener: () => void): () => void {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function useHere(): void {
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage('takeover');
  channel.close();
  // Waits for the other tab to let go, then starts over with the data it saved.
  void navigator.locks
    .request(LOCK, () => undefined)
    .then(() => window.location.reload())
    .catch(() => window.location.reload());
}

export function SingleTab({ children }: { children: React.ReactNode }): React.ReactElement | null {
  const current = useSyncExternalStore(subscribe, () => state, () => state);
  if (current === 'active') return <>{children}</>;
  if (current === 'checking') return <View style={styles.root} />;
  return (
    <View style={styles.root} testID={current === 'taken' ? 'screen-tab-taken' : 'screen-tab-elsewhere'}>
      <EmptyState
        mood="curious"
        title={current === 'taken' ? t('tabs.takenTitle') : t('tabs.elsewhereTitle')}
        body={current === 'taken' ? t('tabs.takenBody') : t('tabs.elsewhereBody')}
        action={{ label: t('tabs.useHere'), icon: 'monitor', onPress: useHere }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: space.x3 },
});
