/**
 * Keeps the signed-in user's plan current while the app is open: a plan can
 * change at any time on the server (upgrade, downgrade, cancellation), and the
 * app must follow without a restart.
 */
import { fetchAccount } from '@/services/supabase';
import { useAccountStore } from '@/state/accountStore';
import { useProfileStore } from '@/state/profileStore';

let inflight: Promise<void> | null = null;

/**
 * Reads the plan again from the server. Does nothing while signed out or while
 * the first load is still running; offline, the plan already known stays.
 * Concurrent calls share one request.
 */
export function refreshAccount(): Promise<void> {
  const { userId, loaded } = useAccountStore.getState();
  // Test doubles of the Supabase module may not provide fetchAccount.
  if (!userId || !loaded || typeof fetchAccount !== 'function') return Promise.resolve();
  if (inflight) return inflight;
  inflight = (async () => {
    const account = await fetchAccount(userId).catch(() => null);
    // Signed out, or another account signed in, meanwhile: this answer is stale.
    if (!account || useAccountStore.getState().userId !== userId) return;
    if (useProfileStore.getState().profile.lastPlan !== account.plan) useProfileStore.getState().update({ lastPlan: account.plan });
    // Only the plan: the username is the user's to edit here, and a read that started
    // before they saved a new one must not put the old one back.
    const st = useAccountStore.getState();
    if (st.plan !== account.plan || st.isAdmin !== account.isAdmin || st.aiBonus !== account.aiBonus || st.aiCredits !== account.aiCredits) {
      st.set({ plan: account.plan, isAdmin: account.isAdmin, aiBonus: account.aiBonus, aiCredits: account.aiCredits });
    }
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}
