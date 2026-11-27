import { usePeopleStore } from '@/state/peopleStore';
import { deletePerson } from '@/state/actions';
import { toast } from '@/state/toastStore';
import { confirm } from '@/ui/Confirm';
import { haptics } from '@/services/haptics';
import { goBack } from '@/utils/nav';
import { t } from '@/i18n';

export async function setArchived(id: string, archived: boolean): Promise<void> {
  const person = usePeopleStore.getState().people.find((p) => p.id === id);
  if (!person) return;
  usePeopleStore.getState().setArchived(id, archived);
  haptics.success();
  toast.success(archived ? t('menu.archived', { name: person.name }) : t('menu.back', { name: person.name }), {
    label: t('menu.undo'),
    onPress: () => usePeopleStore.getState().setArchived(id, !archived),
  });
}

export async function confirmDeletePerson(id: string): Promise<boolean> {
  const person = usePeopleStore.getState().people.find((p) => p.id === id);
  if (!person) return false;
  const ok = await confirm({
    title: t('menu.deleteTitle', { name: person.name }),
    message: t('menu.deleteMessage'),
    confirmLabel: t('menu.deleteConfirm'),
    destructive: true,
  });
  if (!ok) return false;
  deletePerson(id);
  haptics.warning();
  toast.info(t('menu.deleted', { name: person.name }));
  goBack('/(tabs)/people');
  return true;
}
