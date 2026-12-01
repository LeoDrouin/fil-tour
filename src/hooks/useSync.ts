import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { router } from 'expo-router';
import { supabase } from '@/services/supabase';
import { isApplyingSync, setWipeHandler, syncNow } from '@/services/sync/sync';
import { resetLocalData } from '@/state/actions';
import { useDatesStore } from '@/state/datesStore';
import { useHistoryStore } from '@/state/historyStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { useRewardsStore } from '@/state/rewardsStore';
import { toast } from '@/state/toastStore';
import { t } from '@/i18n';

/** A change is sent this long after the last edit (typing a note doesn't send each letter). */
export const SYNC_DEBOUNCE_MS = 2500;
/** While Fil is in front, it checks this often for changes made on another device. */
export const SYNC_POLL_MS = 20_000;

const stores = [useProfileStore, usePeopleStore, useDatesStore, useHistoryStore, useRewardsStore];

/**
 * Keeps this device in step with the user's others (see services/sync):
 * at launch, shortly after each change, when Fil comes back to the front or
 * back online, when it goes to the background, and every few seconds while
 * in front. Does nothing until sync is set up (signed in, with a code).
 */
export function useSync(): void {
  useEffect(() => {
    if (!supabase) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const now = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      void syncNow().catch(() => undefined);
    };
    const soon = () => {
      if (isApplyingSync()) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(now, SYNC_DEBOUNCE_MS);
    };

    setWipeHandler(async () => {
      // Still the same signed-in account: it keeps owning this device (and syncing once it starts over).
      const { accountId, name, lastPlan } = useProfileStore.getState().profile;
      resetLocalData({ keepIntro: true });
      useProfileStore.getState().update({ accountId, name, lastPlan });
      // Back to the start (the onboarding, still signed in), wherever the user was ("/" is also home).
      router.replace('/onboarding');
      toast.info(t('sync.wiped'));
    });

    const unsubs = stores.map((s) => (s as unknown as { subscribe: (fn: () => void) => () => void }).subscribe(soon));
    const app = AppState.addEventListener('change', (state) => {
      // Going to the background: send what's pending right away (the phone may stop Fil soon).
      if (state === 'active' || state === 'background') now();
    });
    let wasOnline = true;
    const net = NetInfo.addEventListener((s) => {
      const online = s.isConnected !== false;
      if (online && !wasOnline) now();
      wasOnline = online;
    });
    const poll = setInterval(() => {
      if (AppState.currentState === 'active') now();
    }, SYNC_POLL_MS);
    // A browser tab or window being closed: last chance to send what's pending.
    const onHide = () => {
      if (timer) now();
    };
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.addEventListener('pagehide', onHide);

    now();
    return () => {
      if (timer) clearTimeout(timer);
      unsubs.forEach((u) => u());
      app.remove();
      net();
      clearInterval(poll);
      setWipeHandler(null);
      if (Platform.OS === 'web' && typeof window !== 'undefined') window.removeEventListener('pagehide', onHide);
    };
  }, []);
}
