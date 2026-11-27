import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import type { Debrief } from '@/domain/types';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Segmented } from '@/ui/Segmented';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { t } from '@/i18n';

const vibeWord = (n: number): string => t(`debrief.vibe${Math.min(5, Math.max(1, n)) as 1 | 2 | 3 | 4 | 5}`);

interface DebriefSheetProps {
  name: string;
  visible: boolean;
  onClose: () => void;
  onSave: (d: Omit<Debrief, 'at'>) => void;
}

export function DebriefSheet({ name, visible, onClose, onSave }: DebriefSheetProps): React.ReactElement {
  const [vibe, setVibe] = useState<Debrief['vibe']>(4);
  const [again, setAgain] = useState<Debrief['again']>('yes');
  const [notes, setNotes] = useState('');
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('debrief.title', { name })}
      subtitle={t('debrief.subtitle')}
      footer={<Button testID="debrief-save" label={t('debrief.save')} size="lg" full onPress={() => onSave({ vibe, again, notes: notes.trim() })} />}
    >
      <View style={styles.vibes} accessibilityRole="radiogroup" accessibilityLabel={t('debrief.vibe')}>
        {([1, 2, 3, 4, 5] as const).map((n) => (
          <Pressable
            key={n}
            haptic="selection"
            onPress={() => setVibe(n)}
            accessibilityRole="radio"
            accessibilityState={{ selected: vibe === n }}
            accessibilityLabel={`${n}: ${vibeWord(n)}`}
            style={[styles.vibe, n <= vibe && styles.vibeOn]}
          >
            <Icon name="heart" size={22} tint={n <= vibe ? colors.accent : colors.textTertiary} />
          </Pressable>
        ))}
      </View>
      <Text variant="subheading" align="center">
        {vibeWord(vibe)}
      </Text>
      <View style={styles.gap}>
        <Text variant="label" color="textSecondary">
          {t('debrief.again')}
        </Text>
        <Segmented accessibilityLabel={t('debrief.againA11y')} value={again} onChange={setAgain} options={[{ value: 'yes', label: t('debrief.yes') }, { value: 'maybe', label: t('debrief.maybe') }, { value: 'no', label: t('debrief.no') }]} />
      </View>
      <TextField testID="debrief-notes" label={t('debrief.notes')} placeholder={t('debrief.notesPlaceholder')} value={notes} onChangeText={setNotes} multiline minHeight={100} maxLength={1500} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  vibes: { flexDirection: 'row', justifyContent: 'center', gap: space.sm },
  vibe: { width: 52, height: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  vibeOn: { backgroundColor: colors.accentSoft },
  gap: { gap: space.sm },
});
