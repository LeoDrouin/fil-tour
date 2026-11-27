import { router } from 'expo-router';
import { t } from '@/i18n';
import { deleteAccount } from '@/services/deleteAccount';
import { haptics } from '@/services/haptics';
import { toast } from '@/state/toastStore';
import { confirm } from '@/ui/Confirm';

/** Asks, then deletes the account for good. Resolves true once it is gone. */
export async function confirmDeleteAccount(): Promise<boolean> {
  const ok = await confirm({ title: t('account.deleteTitle'), message: t('account.deleteMessage'), confirmLabel: t('account.deleteConfirm'), destructive: true });
  if (!ok) return false;
  const result = await deleteAccount();
  if (result === 'deleted') {
    haptics.success();
    toast.info(t('account.deleted'));
    router.replace('/');
    return true;
  }
  toast.error(t(result === 'offline' ? 'account.deleteOffline' : result === 'signed_out' ? 'account.deleteSignedOut' : 'account.deleteError'));
  return false;
}
