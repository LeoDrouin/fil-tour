import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import type { Memory } from '@/domain/types';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { CATEGORY_META } from './MemoryEditor';
import { t } from '@/i18n';

/** One remembered fact. Tap to edit. */
export function MemoryChip({ memory, onPress }: { memory: Memory; onPress?: () => void }): React.ReactElement {
  const meta = CATEGORY_META[memory.category];
  return (
    <Pressable
      depth="subtle"
      onPress={onPress}
      disabled={!onPress}
      accessibilityLabel={memory.important ? t('memory.importantA11y', { text: memory.text }) : memory.text}
      accessibilityHint={onPress ? t('memory.editHint') : undefined}
      style={[styles.chip, memory.important && styles.important]}
    >
      <Icon name={memory.important ? 'star' : meta.icon} size={14} tint={memory.important ? colors.warning : colors.textTertiary} />
      <Text variant="small" style={styles.text}>
        {memory.text}
      </Text>
      {memory.source === 'ai' ? (
        <View style={styles.ai}>
          <Text variant="caption" color="primary">
            Fil
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    minHeight: 44,
  },
  important: { borderColor: 'rgba(255,197,110,0.35)' },
  text: { flex: 1 },
  ai: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.sm, backgroundColor: colors.primarySoft },
});
