import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';
import { onWebKeyboard, webKeyboardOpen } from '@/ui/webKeyboard';

/** Whether the software keyboard is up (only tracked while `enabled`). On the web: a phone browser's keyboard. */
export function useKeyboardOpen(enabled = true): boolean {
  const [open, setOpen] = useState(() => enabled && (Platform.OS === 'web' ? webKeyboardOpen() : Keyboard.isVisible()));
  useEffect(() => {
    if (!enabled) return;
    if (Platform.OS === 'web') {
      setOpen(webKeyboardOpen());
      return onWebKeyboard(setOpen);
    }
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [enabled]);
  return open;
}
