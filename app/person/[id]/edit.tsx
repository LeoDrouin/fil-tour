import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { EmptyState } from '@/fil/States';
import { PersonForm } from '@/features/people/PersonForm';
import { deleteStoredPhoto } from '@/services/images';
import { usePeopleStore, usePerson } from '@/state/peopleStore';
import { toast } from '@/state/toastStore';
import { Screen } from '@/ui/Screen';
import { goBack } from '@/utils/nav';
import { t } from '@/i18n';

export default function EditPerson(): React.ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const person = usePerson(id);
  const updatePerson = usePeopleStore((s) => s.updatePerson);
  if (!person) return <Screen close><EmptyState mood="worried" title={t('common.personNotFound')} body={t('common.maybeDeleted')} /></Screen>;
  return (
    <PersonForm
      title={t('editPerson.title', { name: person.name })}
      navTitle={t('editPerson.nav')}
      testID="screen-edit-person"
      personId={person.id}
      initial={{ name: person.name, source: person.source, photoUri: person.photoUri, notes: person.notes }}
      submitLabel={t('editPerson.submit')}
      onSubmit={(v) => {
        if (person.photoUri && person.photoUri !== v.photoUri) deleteStoredPhoto(person.photoUri);
        updatePerson(person.id, { name: v.name, source: v.source, photoUri: v.photoUri, notes: v.notes });
        toast.success(t('editPerson.saved'));
        goBack({ pathname: '/person/[id]', params: { id: person.id } });
      }}
    />
  );
}
