import { AppState, Platform, Share } from 'react-native';
import { hasMouse, t } from '@/i18n';
import { choose, confirm } from '@/ui/Confirm';
import { copyText } from './clipboard';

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
  if (Platform.OS === 'web') return shareOnComputer(message);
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

/**
 * A computer has no share sheet worth the name (and some browsers none at
 * all): copy the message, or open it in WhatsApp or an email. Like on iPhone,
 * picking a way to send counts as sent.
 */
async function shareOnComputer(message: string): Promise<boolean> {
  // A phone's browser (touch screen) has the phone's own share menu: that one.
  if (!hasMouse() && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ text: message });
      return true;
    } catch (e) {
      // Closed without sharing: nothing sent. Any other refusal: the choices below.
      if (e instanceof Error && e.name === 'AbortError') return false;
    }
  }
  const pick = await choose({
    title: t('share.webTitle'),
    message: t('share.webBody'),
    options: [
      { value: 'copy', label: t('share.webCopy'), icon: 'copy' },
      { value: 'whatsapp', label: 'WhatsApp', icon: 'message-circle' },
      { value: 'email', label: t('share.webEmail'), icon: 'mail' },
    ],
  });
  if (!pick) return false;
  if (pick === 'copy') return copyText(message, t('share.webCopied'));
  const url = pick === 'whatsapp' ? `https://wa.me/?text=${encodeURIComponent(message)}` : `mailto:?body=${encodeURIComponent(message)}`;
  return openOutside(url);
}

/** Opens a link in a new tab (or the mail app). False when the browser blocked it. */
export function openOutside(url: string): boolean {
  if (typeof window === 'undefined') return false;
  if (url.startsWith('mailto:')) {
    window.location.href = url;
    return true;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
  return true;
}
