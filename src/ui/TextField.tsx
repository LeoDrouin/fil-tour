import React, { forwardRef, useContext, useImperativeHandle, useRef, useState } from 'react';
import { Keyboard, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { ScreenScrollContext } from './Screen';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { maxFontScale, type } from '@/design/typography';
import { Text } from './Text';
import { useKeyboardDoneBar } from './KeyboardDoneBar';

interface TextFieldProps extends TextInputProps {
  label?: string;
  hint?: string;
  error?: string;
  multiline?: boolean;
  minHeight?: number;
}

export const TextField = forwardRef<TextInput, TextFieldProps>(function TextField(
  { label, hint, error, multiline, minHeight, style, onFocus, onBlur, ...rest },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const input = useRef<TextInput>(null);
  useImperativeHandle(ref, () => input.current as TextInput);
  const screen = useContext(ScreenScrollContext);
  const doneBar = useKeyboardDoneBar();

  // Once the keyboard is up, the screen scrolls this field into view above it.
  const revealWhenKeyboardIsUp = () => {
    if (!screen) return;
    if (Keyboard.isVisible()) {
      setTimeout(() => screen.reveal(input.current as never), 50);
      return;
    }
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      sub.remove();
      screen.reveal(input.current as never);
    });
    setTimeout(() => sub.remove(), 1500);
  };

  return (
    <View style={styles.wrap}>
      {label ? (
        // Touching the label goes to its field, as on the web.
        <Text variant="label" color="textSecondary" onPress={() => input.current?.focus()} suppressHighlighting>
          {label}
        </Text>
      ) : null}
      <TextInput
        ref={input}
        placeholderTextColor={colors.textTertiary}
        selectionColor={colors.primary}
        cursorColor={colors.primary}
        maxFontSizeMultiplier={maxFontScale}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        accessibilityLabel={label ?? rest.placeholder}
        inputAccessoryViewID={doneBar.id}
        onFocus={(e) => {
          setFocused(true);
          revealWhenKeyboardIsUp();
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          multiline && { minHeight: minHeight ?? 120, paddingTop: space.md },
          focused && styles.focused,
          !!error && styles.errored,
          style,
        ]}
        {...rest}
        onContentSizeChange={(e) => {
          // A field growing line by line as it's typed stays above the keyboard.
          if (multiline && focused && screen && Keyboard.isVisible()) screen.reveal(input.current as never);
          rest.onContentSizeChange?.(e);
        }}
      />
      {doneBar.bar}
      {error ? (
        <Text variant="caption" color="negative">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" color="textTertiary">
          {hint}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { gap: space.xs + 2 },
  input: {
    ...type.body,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: 50,
  },
  focused: { borderColor: colors.primary, backgroundColor: colors.surfaceElevated },
  errored: { borderColor: colors.negative },
});
