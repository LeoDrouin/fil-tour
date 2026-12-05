import { useEffect } from 'react';
import { AppState } from 'react-native';
import { refreshAccount } from '@/services/account';
import { fetchAccount, useSession } from '@/services/supabase';
import { resetLocalData } from '@/state/actions';
import { useAccountStore } from '@/state/accountStore';
import { useProfileStore } from '@/state/profileStore';

/**
 * Loads the signed-in account and ties this device's data to it: the
 * username becomes the name Fil uses, and another account's conversations
 * are cleared from the phone before anything is shown.
 */
export function useAccountSync(): void {
  const session = useSession();
  const userId = session?.user.id ?? null;
  const signedOut = session === null;

  useEffect(() => {
    const store = useAccountStore.getState();
    if (!userId) {
      store.clear();
      if (signedOut) store.set({ loaded: true });
      return;
    }
    let alive = true;
    store.set({ userId, loaded: false });
    void (async () => {
      const owner = useProfileStore.getState().profile.accountId;
      if (owner && owner !== userId) resetLocalData({ keepIntro: true });
      const account = await fetchAccount(userId);
      if (!alive) return;
      const profile = useProfileStore.getState();
      // Offline or server hiccup: keep the plan last seen for this account rather than
      // locking a paying user out until the network comes back.
      const known = owner === userId ? profile.profile.lastPlan : undefined;
      const plan = account?.plan ?? known ?? 'free';
      // Offline (account not read): the username this device already knows for it, rather
      // than asking to pick one again. Only a read account with no username asks.
      const knownName = owner === userId ? profile.profile.name.trim() || null : null;
      const username = account ? account.username : knownName;
      profile.update({ accountId: userId, ...(account ? { lastPlan: account.plan } : {}), ...(account?.username ? { name: account.username } : {}) });
      useAccountStore.getState().set({ userId, username, plan, isAdmin: account?.isAdmin ?? false, aiBonus: account?.aiBonus ?? 0, aiCredits: account?.aiCredits ?? 0, loaded: true });
    })();
    return () => {
      alive = false;
    };
    // Only a change of account (or signing out) reloads from scratch: a refreshed token
    // is the same account, and must not put the plan back into "loading".
  }, [userId, signedOut]);

  // A plan can change while the app sits in the background (upgrade, cancellation):
  // read it again each time the app comes back.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshAccount();
    });
    return () => sub.remove();
  }, []);
}
