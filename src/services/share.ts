import { AppState, Platform, Share } from 'react-native';
import { t } from '@/i18n';
import { confirm } from '@/ui/Confirm';

/**
 * Resolves once Fil is in front again after the share menu: Android's menu is
 * another screen on top, and a question asked meanwhile would never show.
 * Gives up waiting after a while (menu never covered the app).
 */
function backInFil(timeoutMs = 120_000): Promise<void> {
  return new Promise((resolve) => {
    let left = AppState.currentState !== 'active';
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') left = true;
      else if (left) done();
    });
    const quiet = setTimeout(() => {
      if (!left) done();
    }, 1500);
    const cap = setTimeout(done, timeoutMs);
    function done() {
      clearTimeout(quiet);
      clearTimeout(cap);
      sub.remove();
      resolve();
    }
  });
}

/**
 * The system share sheet with a ready message. True when it was sent somewhere.
 * Android answers "shared" as soon as its share menu opens, even if the user then
 * closes it: there the user is asked, once back in Fil, rather than assuming it.
 */
export async function shareText(message: string, { ask = true }: { ask?: boolean } = {}): Promise<boolean> {
  try {
    const result = await Share.share({ message });
    if (result.action !== Share.sharedAction) return false;
    // Nothing depends on the answer (ask: false): no question either.
    if (Platform.OS !== 'android' || !ask) return true;
    await backInFil();
    return await confirm({ title: t('share.askTitle'), message: t('share.askBody'), confirmLabel: t('share.askYes'), cancelLabel: t('share.askNo') });
  } catch {
    return false;
  }
}
