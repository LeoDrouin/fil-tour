import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { space } from '@/design/layout';
import { MEMORY_CATEGORIES, type Memory, type MemoryCategory } from '@/domain/types';
import { normText } from '@/domain/text';
import { haptics } from '@/services/haptics';
import { usePeopleStore } from '@/state/peopleStore';
import { toast } from '@/state/toastStore';
import { Button } from '@/ui/Button';
import { Chip, ChipRow } from '@/ui/Chip';
import { Sheet } from '@/ui/Sheet';
import { TextField } from '@/ui/TextField';
import { ToggleRow } from '@/ui/Toggle';
import type { IconName } from '@/ui/Icon';
import { t } from '@/i18n';

export const CATEGORY_META: Record<MemoryCategory, { label: string; icon: IconName }> = {
  work: { get label() { return t('memory.cat.work'); }, icon: 'briefcase' },
  interests: { get label() { return t('memory.cat.interests'); }, icon: 'star' },
  food: { get label() { return t('memory.cat.food'); }, icon: 'coffee' },
  plans: { get label() { return t('memory.cat.plans'); }, icon: 'map' },
  people: { get label() { return t('memory.cat.people'); }, icon: 'heart' },
  preferences: { get label() { return t('memory.cat.preferences'); }, icon: 'sliders' },
  dates: { get label() { return t('memory.cat.dates'); }, icon: 'gift' },
  other: { get label() { return t('memory.cat.other'); }, icon: 'bookmark' },
};

interface MemoryEditorProps {
  personId: string;
  memory: Memory | null;
  visible: boolean;
  onClose: () => void;
}

/** Add or edit one memory. */
export function MemoryEditor({ personId, memory, visible, onClose }: MemoryEditorProps): React.ReactElement {
  const addMemories = usePeopleStore((s) => s.addMemories);
  const updateMemory = usePeopleStore((s) => s.updateMemory);
  const removeMemory = usePeopleStore((s) => s.removeMemory);
  const restoreMemory = usePeopleStore((s) => s.restoreMemory);
  const [text, setText] = useState('');
  const [category, setCategory] = useState<MemoryCategory>('interests');
  const [important, setImportant] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setText(memory?.text ?? '');
    setCategory(memory?.category ?? 'interests');
    setImportant(memory?.important ?? false);
  }, [visible, memory]);

  const save = () => {
    const value = text.trim();
    if (!value) return;
    if (memory) {
      const others = usePeopleStore.getState().people.find((p) => p.id === personId)?.memories.filter((m) => m.id !== memory.id) ?? [];
      if (others.some((m) => normText(m.text) === normText(value))) {
        toast.info(t('memory.known'));
        return;
      }
      updateMemory(personId, memory.id, { text: value, category, important });
      toast.success(t('memory.updated'));
    } else {
      const added = addMemories(personId, [{ text: value, category, important, source: 'user' }]);
      if (added === 0) toast.info(t('memory.known'));
      else toast.success(t('memory.added'));
    }
    haptics.success();
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={memory ? t('memory.edit') : t('person.addMemory')}
      subtitle={t('memory.subtitle')}
      footer={
        <View style={styles.actions}>
          {memory ? (
            <Button
              label={t('memory.remove')}
              variant="danger"
              icon="trash-2"
              onPress={() => {
                const removed = memory;
                removeMemory(personId, removed.id);
                toast.info(t('memory.removed'), { label: t('menu.undo'), onPress: () => restoreMemory(personId, removed) });
                onClose();
              }}
            />
          ) : null}
          <Button testID="memory-save" label={memory ? t('common.save') : t('memory.remember')} onPress={save} disabled={!text.trim()} style={styles.flex} size="lg" />
        </View>
      }
    >
      <TextField
        testID="memory-text"
        label={t('memory.label')}
        placeholder={t('memory.placeholder')}
        value={text}
        onChangeText={setText}
        autoFocus={!memory}
        maxLength={240}
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <View style={styles.cats}>
        <ChipRow style={styles.chipPad}>
          {MEMORY_CATEGORIES.map((c) => (
            <Chip key={c} label={CATEGORY_META[c].label} icon={CATEGORY_META[c].icon} selected={category === c} onPress={() => setCategory(c)} />
          ))}
        </ChipRow>
      </View>
      <ToggleRow label={t('memory.important')} description={t('memory.importantHint')} value={important} onChange={setImportant} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  flex: { flex: 1 },
  cats: { marginHorizontal: -space.xl },
  chipPad: { paddingHorizontal: space.xl },
});
