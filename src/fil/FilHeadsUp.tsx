import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';

/**
 * What Fil wants the user to know before trusting a reading: part of the chat
 * looks cut off, two conversations were mixed, it is a group chat… Renders
 * nothing when there is nothing to flag.
 */
export function FilHeadsUp({ text, style }: { text: string | null | undefined; style?: StyleProp<ViewStyle> }): React.ReactElement | null {
  const line = text?.trim();
  if (!line) return null;
  return (
    <View style={[styles.box, style]} accessibilityRole="alert" accessibilityLabel={t('fil.headsUp', { text: line })} testID="fil-heads-up">
      <Icon name="alert-circle" size={16} tint={colors.warning} />
      <Text variant="small" style={styles.text}>
        {line}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    backgroundColor: colors.warningSoft,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  text: { flex: 1 },
});
