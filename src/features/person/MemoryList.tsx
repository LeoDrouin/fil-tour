import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import type { Memory } from '@/domain/types';
import { Card } from '@/ui/Card';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { CATEGORY_META } from './MemoryEditor';
import { t } from '@/i18n';

interface MemoryListProps {
  memories: Memory[];
  onOpen: (memory: Memory) => void;
  onAdd: () => void;
}

/** Remembered facts as one tidy list, important ones first, with an add row at the end. */
export function MemoryList({ memories, onOpen, onAdd }: MemoryListProps): React.ReactElement {
  return (
    <Card padded={false}>
      {memories.length === 0 ? (
        <Text variant="small" color="textSecondary" style={styles.empty}>
          {t('person.memoryEmpty')}
        </Text>
      ) : null}
      {memories.map((m) => {
        const meta = CATEGORY_META[m.category];
        return (
          <Pressable
            key={m.id}
            depth="subtle"
            onPress={() => onOpen(m)}
            accessibilityLabel={m.important ? t('memory.importantA11y', { text: m.text }) : m.text}
            accessibilityHint={t('memory.editHint')}
            style={styles.row}
          >
            <View style={[styles.tile, m.important && styles.tileImportant]}>
              <Icon name={m.important ? 'star' : meta.icon} size={16} tint={m.important ? colors.warning : colors.textSecondary} />
            </View>
            <View style={styles.flex}>
              <Text variant="body">{m.text}</Text>
              <Text variant="caption" color="textTertiary">
                {meta.label}
                {m.source === 'ai' ? ' · Fil' : ''}
              </Text>
            </View>
          </Pressable>
        );
      })}
      <Pressable testID="memory-add" depth="subtle" onPress={onAdd} accessibilityLabel={t('person.addMemory')} style={[styles.row, styles.add]}>
        <View style={[styles.tile, styles.tileAdd]}>
          <Icon name="plus" size={16} color="primary" />
        </View>
        <Text variant="bodyStrong" color="primary">
          {t('person.addMemory')}
        </Text>
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  empty: { padding: space.lg, paddingBottom: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  add: { borderBottomWidth: 0 },
  tile: { width: 34, height: 34, borderRadius: radius.sm, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  tileImportant: { backgroundColor: colors.warningSoft },
  tileAdd: { backgroundColor: colors.primarySoft },
});
