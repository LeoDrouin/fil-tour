import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { space } from '@/design/layout';
import { MEMORY_CATEGORIES, type Memory } from '@/domain/types';
import { EmptyState } from '@/fil/States';
import { CATEGORY_META, MemoryEditor } from '@/features/person/MemoryEditor';
import { MemoryChip } from '@/features/person/MemoryChip';
import { usePerson } from '@/state/peopleStore';
import { IconButton } from '@/ui/IconButton';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { t } from '@/i18n';

export default function MemoriesScreen(): React.ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const person = usePerson(id);
  const [editing, setEditing] = useState<Memory | null>(null);
  const [open, setOpen] = useState(false);

  if (!person) return <Screen back><EmptyState mood="worried" title={t('common.personNotFound')} body={t('common.maybeDeleted')} /></Screen>;

  const edit = (m: Memory | null) => {
    setEditing(m);
    setOpen(true);
  };
  const important = person.memories.filter((m) => m.important);

  return (
    <Screen
      back
      title={t('person.memory')}
      subtitle={t('memories.subtitle', { name: person.name })}
      testID="screen-memories"
      actions={<IconButton icon="plus" label={t('person.addMemory')} variant="filled" onPress={() => edit(null)} testID="memories-add" />}
    >
      {person.memories.length === 0 ? (
        <EmptyState
          compact
          title={t('memories.empty.title')}
          body={t('memories.empty.body')}
          action={{ label: t('person.addMemory'), icon: 'plus', onPress: () => edit(null) }}
        />
      ) : (
        <>
          {important.length ? (
            <Section title={t('memories.important')}>
              <View style={styles.list}>
                {important.map((m) => (
                  <MemoryChip key={m.id} memory={m} onPress={() => edit(m)} />
                ))}
              </View>
            </Section>
          ) : null}
          {MEMORY_CATEGORIES.map((c) => {
            const items = person.memories.filter((m) => m.category === c && !m.important);
            if (!items.length) return null;
            return (
              <Section key={c} title={CATEGORY_META[c].label}>
                <View style={styles.list}>
                  {items.map((m) => (
                    <MemoryChip key={m.id} memory={m} onPress={() => edit(m)} />
                  ))}
                </View>
              </Section>
            );
          })}
        </>
      )}
      <MemoryEditor personId={person.id} memory={editing} visible={open} onClose={() => setOpen(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({ list: { gap: space.sm } });
