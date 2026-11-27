import React, { useId } from 'react';
import { InputAccessoryView, Keyboard, Platform, StyleSheet, View } from 'react-native';
import { colors } from '@/design/colors';
import { space } from '@/design/layout';
import { t } from '@/i18n';
import { Pressable } from './Pressable';
import { Text } from './Text';

/**
 * On iPhone the keyboard has no key that closes it in a multi-line field
 * (return adds a line). This bar sits on top of the keyboard with an "OK" that
 * closes it. Android has its own back gesture, so nothing is shown there.
 *
 * Give `id` to the field's `inputAccessoryViewID` and render `bar` next to it.
 */
export function useKeyboardDoneBar(): { id: string | undefined; bar: React.ReactElement | null } {
  const id = `keyboard-done-${useId()}`;
  if (Platform.OS !== 'ios') return { id: undefined, bar: null };
  return {
    id,
    bar: (
      <InputAccessoryView nativeID={id}>
        <View style={styles.bar}>
          <Pressable testID="keyboard-done" depth="subtle" onPress={() => Keyboard.dismiss()} accessibilityLabel={t('keyboard.hide')} hitSlop={space.sm} style={styles.done}>
            <Text variant="label" color="primary">
              {t('keyboard.done')}
            </Text>
          </Pressable>
        </View>
      </InputAccessoryView>
    ),
  };
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: space.lg,
    backgroundColor: colors.surfaceElevated,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  done: { paddingVertical: space.sm, paddingHorizontal: space.sm },
});
