import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { space } from '@/design/layout';
import { STAGE_LABEL } from '@/domain/stage';
import { APP_LABEL, STAGES, type AppSource, type Person } from '@/domain/types';
import { usePeopleStore } from '@/state/peopleStore';
import { toast } from '@/state/toastStore';
import { Chip, ChipRow } from '@/ui/Chip';
import { confirm } from '@/ui/Confirm';
import { Divider, Row } from '@/ui/Section';
import { Sheet, afterSheetsClose } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { confirmDeletePerson, setArchived } from './personActions';
import { t } from '@/i18n';

const CHANNELS: AppSource[] = ['instagram', 'whatsapp', 'imessage', 'snapchat', 'telegram', 'hinge', 'tinder', 'bumble', 'other'];

export function PersonMenu({ person, visible, onClose }: { person: Person; visible: boolean; onClose: () => void }): React.ReactElement {
  const setChannel = usePeopleStore((s) => s.setChannel);
  const updatePerson = usePeopleStore((s) => s.updatePerson);
  const clearMessages = usePeopleStore((s) => s.clearMessages);
  const [panel, setPanel] = useState<'main' | 'channel' | 'stage'>('main');

  const close = () => {
    setPanel('main');
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={close} title={panel === 'channel' ? t('menu.channel') : panel === 'stage' ? t('menu.stage') : person.name}>
      {panel === 'main' ? (
        <View>
          <Row icon="edit-2" label={t('menu.edit')} onPress={() => { close(); afterSheetsClose(() => router.push({ pathname: '/person/[id]/edit', params: { id: person.id } })); }} />
          <Divider inset={46} />
          <Row icon="shuffle" label={t('menu.moved')} value={APP_LABEL[person.channel]} onPress={() => setPanel('channel')} />
          <Divider inset={46} />
          <Row icon="flag" label={t('menu.setStage')} value={person.stagePin ? STAGE_LABEL[person.stagePin] : t('menu.automatic')} onPress={() => setPanel('stage')} />
          <Divider inset={46} />
          <Row
            icon={person.archived ? 'rotate-ccw' : 'archive'}
            label={person.archived ? t('menu.unarchive') : t('menu.archive')}
            description={person.archived ? undefined : t('menu.archiveHint')}
            onPress={() => {
              close();
              void setArchived(person.id, !person.archived);
            }}
          />
          <Divider inset={46} />
          <Row
            icon="message-square"
            label={t('menu.clear')}
            description={t('menu.clearHint')}
            onPress={async () => {
              close();
              const ok = await confirm({ title: t('menu.clearTitle'), message: t('menu.clearMessage', { name: person.name }), confirmLabel: t('menu.clearConfirm'), destructive: true });
              if (ok) {
                clearMessages(person.id);
                toast.info(t('menu.cleared'));
              }
            }}
          />
          <Divider inset={46} />
          <Row
            testID="person-delete"
            icon="trash-2"
            label={t('menu.delete', { name: person.name })}
            destructive
            onPress={() => {
              close();
              void confirmDeletePerson(person.id);
            }}
          />
        </View>
      ) : panel === 'channel' ? (
        <View style={styles.gap}>
          <Text variant="small" color="textSecondary">
            {t('menu.channelHint')}
          </Text>
          <ChipRow scroll={false}>
            {CHANNELS.map((c) => (
              <Chip
                key={c}
                label={APP_LABEL[c]}
                selected={person.channel === c}
                onPress={() => {
                  setChannel(person.id, c);
                  toast.success(t('menu.nowOn', { app: APP_LABEL[c] }));
                  close();
                }}
              />
            ))}
          </ChipRow>
        </View>
      ) : (
        <View style={styles.gap}>
          <Text variant="small" color="textSecondary">
            {t('menu.stageHint')}
          </Text>
          <ChipRow scroll={false}>
            <Chip label={t('menu.automatic')} selected={!person.stagePin} onPress={() => { updatePerson(person.id, { stagePin: undefined }); close(); }} />
            {STAGES.filter((s) => s !== 'archived').map((s) => (
              <Chip key={s} label={STAGE_LABEL[s]} selected={person.stagePin === s} onPress={() => { updatePerson(person.id, { stagePin: s }); close(); }} />
            ))}
          </ChipRow>
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({ gap: { gap: space.md } });
