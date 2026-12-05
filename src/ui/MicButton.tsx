import React from 'react';
import { colors } from '@/design/colors';
import { useDictation } from '@/hooks/useDictation';
import { t } from '@/i18n';
import { IconButton } from './IconButton';

/** A microphone next to a text field: tap, speak, the words land in the field. */
export function MicButton({ value, onChange, testID }: { value: string; onChange: (v: string) => void; testID?: string }): React.ReactElement {
  const dictation = useDictation(value, onChange);
  return (
    <IconButton
      testID={testID}
      icon={dictation.listening ? 'mic-off' : 'mic'}
      label={dictation.listening ? t('dictation.stop') : t('dictation.start')}
      variant={dictation.listening ? 'filled' : 'plain'}
      tint={dictation.listening ? colors.negative : colors.textSecondary}
      onPress={dictation.toggle}
    />
  );
}
