import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { space } from '@/design/layout';
import { usePeopleStore } from '@/state/peopleStore';
import { Chip, ChipRow } from '@/ui/Chip';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { t } from '@/i18n';

export type TargetChoice = { kind: 'existing'; personId: string } | { kind: 'new' };

interface TargetPickerProps {
  choice: TargetChoice;
  onChoice: (c: TargetChoice) => void;
  newName: string;
  onNewName: (name: string) => void;
}

/** "Whose conversation is this?" — an existing person or someone new. */
export function TargetPicker({ choice, onChoice, newName, onNewName }: TargetPickerProps): React.ReactElement {
  const all = usePeopleStore((s) => s.people);
  const people = useMemo(() => all.filter((p) => !p.archived), [all]);
  return (
    <View style={styles.wrap}>
      <Text variant="label" color="textSecondary">
        {t('target.whose')}
      </Text>
      <View style={styles.bleed}>
        <ChipRow style={styles.pad}>
          <Chip testID="target-new" label={t('target.new')} icon="user-plus" selected={choice.kind === 'new'} onPress={() => onChoice({ kind: 'new' })} />
          {people.map((p) => (
            <Chip key={p.id} label={p.name} selected={choice.kind === 'existing' && choice.personId === p.id} onPress={() => onChoice({ kind: 'existing', personId: p.id })} />
          ))}
        </ChipRow>
      </View>
      {choice.kind === 'new' ? (
        <TextField testID="target-name" placeholder={t('target.name')} value={newName} onChangeText={onNewName} autoCapitalize="words" maxLength={60} accessibilityLabel={t('target.name')} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  bleed: { marginHorizontal: -space.xl },
  pad: { paddingHorizontal: space.xl },
});
