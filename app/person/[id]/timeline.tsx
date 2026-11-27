import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { space } from '@/design/layout';
import { buildTimeline, TIMELINE_LABEL, type TimelineEntry } from '@/domain/timeline';
import type { TimelineKind } from '@/domain/types';
import { EmptyState } from '@/fil/States';
import { TimelineList } from '@/features/person/TimelineList';
import { useReading } from '@/hooks/useReadings';
import { useDatesStore } from '@/state/datesStore';
import { usePeopleStore } from '@/state/peopleStore';
import { toast } from '@/state/toastStore';
import { Button } from '@/ui/Button';
import { Chip, ChipRow } from '@/ui/Chip';
import { confirm } from '@/ui/Confirm';
import { IconButton } from '@/ui/IconButton';
import { Screen } from '@/ui/Screen';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { t } from '@/i18n';
import { useNow } from '@/hooks/useNow';

const ADDABLE: TimelineKind[] = ['note', 'notable', 'moved_platform', 'number_shared', 'date'];

export default function TimelineScreen(): React.ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const reading = useReading(id);
  const dates = useDatesStore((s) => s.dates);
  const addEvent = usePeopleStore((s) => s.addEvent);
  const removeEvent = usePeopleStore((s) => s.removeEvent);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<TimelineKind>('note');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const now = useNow();

  if (!reading) return <Screen back><EmptyState mood="worried" title={t('common.personNotFound')} body={t('common.maybeDeleted')} /></Screen>;
  const { person, ghost } = reading;
  const entries = buildTimeline(person, dates, ghost, now);
  const future = entries.filter((e) => e.future);
  const past = entries.filter((e) => !e.future);

  const save = () => {
    const eventTitle = title.trim() || TIMELINE_LABEL[kind];
    addEvent(person.id, { kind, title: eventTitle, note: note.trim() || undefined, at: new Date().toISOString() });
    toast.success(t('story.added'));
    setOpen(false);
    setTitle('');
    setNote('');
  };

  const onLongPress = async (e: TimelineEntry) => {
    const ok = await confirm({ title: t('story.removeTitle'), message: t('story.removeMessage', { title: e.title }), confirmLabel: t('story.remove'), destructive: true });
    if (ok) removeEvent(person.id, e.id);
  };

  return (
    <Screen
      back
      title={t('story.title')}
      subtitle={t('story.subtitle', { name: person.name })}
      testID="screen-timeline"
      actions={<IconButton icon="plus" label={t('story.add')} variant="filled" onPress={() => setOpen(true)} testID="timeline-add" />}
    >
      {future.length ? (
        <View style={styles.block}>
          <Text variant="metadata" color="secondary">{t('story.comingUp')}</Text>
          <TimelineList entries={future} now={now} />
        </View>
      ) : null}
      <TimelineList entries={past} now={now} onLongPressEntry={onLongPress} />
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={t('story.add')}
        footer={<Button testID="timeline-save" label={t('story.save')} onPress={save} size="lg" full />}
      >
        <View style={styles.chips}>
          <ChipRow style={styles.chipPad}>
            {ADDABLE.map((k) => (
              <Chip key={k} label={TIMELINE_LABEL[k]} selected={kind === k} onPress={() => setKind(k)} />
            ))}
          </ChipRow>
        </View>
        <TextField label={t('story.titleField')} placeholder={TIMELINE_LABEL[kind]} value={title} onChangeText={setTitle} maxLength={80} />
        <TextField label={t('story.details')} placeholder={t('story.detailsPlaceholder')} value={note} onChangeText={setNote} multiline minHeight={90} maxLength={400} />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.md },
  chips: { marginHorizontal: -space.xl },
  chipPad: { paddingHorizontal: space.xl },
});
