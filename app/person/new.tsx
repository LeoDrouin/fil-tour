import React from 'react';
import { router } from 'expo-router';
import { PersonForm } from '@/features/people/PersonForm';
import { haptics } from '@/services/haptics';
import { usePeopleStore } from '@/state/peopleStore';
import { toast } from '@/state/toastStore';
import { useProfileStore } from '@/state/profileStore';
import { t } from '@/i18n';

export default function NewPerson(): React.ReactElement {
  const addPerson = usePeopleStore((s) => s.addPerson);
  const firstApp = useProfileStore((s) => s.profile.apps[0]);
  return (
    <PersonForm
      title={t('newPerson.title')}
      subtitle={t('newPerson.subtitle')}
      testID="screen-new-person"
      initial={{ name: '', source: firstApp ?? 'hinge', notes: '' }}
      submitLabel={t('newPerson.submit')}
      onSubmit={(v) => {
        const id = addPerson({ name: v.name, source: v.source, photoUri: v.photoUri, notes: v.notes });
        haptics.success();
        toast.success(t('newPerson.added', { name: v.name }));
        router.replace({ pathname: '/person/[id]', params: { id } });
      }}
    />
  );
}
