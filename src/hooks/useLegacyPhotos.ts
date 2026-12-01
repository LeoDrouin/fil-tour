import { useEffect } from 'react';
import { convertLegacyPhotos, deleteStoredPhoto } from '@/services/images';
import { usePeopleStore } from '@/state/peopleStore';

/**
 * Photos chosen before 2.1 were files on the phone; they become small
 * embedded pictures once, so they travel to the user's other devices too.
 */
export function useLegacyPhotos(): void {
  useEffect(() => {
    const files = usePeopleStore
      .getState()
      .people.map((p) => p.photoUri)
      .filter((uri): uri is string => !!uri && !uri.startsWith('data:'));
    if (files.length === 0) return;
    void convertLegacyPhotos(files).then((converted) => {
      if (converted.size === 0) return;
      usePeopleStore.setState((s) => ({
        people: s.people.map((p) => (p.photoUri && converted.has(p.photoUri) ? { ...p, photoUri: converted.get(p.photoUri) } : p)),
      }));
      converted.forEach((_data, uri) => deleteStoredPhoto(uri));
    });
  }, []);
}
