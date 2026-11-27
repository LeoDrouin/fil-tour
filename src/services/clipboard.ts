import * as Clipboard from 'expo-clipboard';
import { haptics } from './haptics';
import { toast } from '@/state/toastStore';
import { t } from '@/i18n';

/** Copies with haptic + visible confirmation. Returns false on failure. */
export async function copyText(text: string, confirmation = t('clipboard.copied')): Promise<boolean> {
  try {
    await Clipboard.setStringAsync(text);
    haptics.success();
    toast.success(confirmation);
    return true;
  } catch {
    haptics.error();
    toast.error(t('clipboard.failed'));
    return false;
  }
}

export async function readClipboard(): Promise<string> {
  try {
    return await Clipboard.getStringAsync();
  } catch {
    return '';
  }
}
