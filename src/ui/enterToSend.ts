import { Platform, type NativeSyntheticEvent, type TextInputKeyPressEventData } from 'react-native';

type KeyEvent = NativeSyntheticEvent<TextInputKeyPressEventData & { shiftKey?: boolean; isComposing?: boolean }> & { preventDefault?: () => void };

/**
 * Computer: in a box where you write a message, Enter sends it and
 * Shift+Enter starts a new line (like every chat on a computer). Phones keep
 * their keyboard's own return key. Spread the result on the TextInput.
 */
export function enterToSend(send: () => void): { onKeyPress?: (e: KeyEvent) => void } {
  if (Platform.OS !== 'web') return {};
  return {
    onKeyPress: (e) => {
      const { key, shiftKey, isComposing } = e.nativeEvent;
      // Typing with an input method (accents, Asian scripts): Enter confirms the letter.
      if (key !== 'Enter' || shiftKey || isComposing) return;
      e.preventDefault?.();
      send();
    },
  };
}
