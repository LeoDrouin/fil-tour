import { useRef } from 'react';
import { useNavigation, usePreventRemove } from '@react-navigation/native';
import { askDiscard } from '@/ui/askDiscard';

/**
 * While `dirty`, leaving the screen (x, swipe down, Android back) asks first
 * instead of silently dropping what was typed. Call the returned `allowLeave`
 * right before leaving on purpose (after saving) so that exit isn't questioned.
 */
export function useConfirmDiscard(dirty: boolean): () => void {
  const navigation = useNavigation();
  const leaving = useRef(false);
  usePreventRemove(dirty, ({ data }) => {
    if (leaving.current) {
      navigation.dispatch(data.action);
      return;
    }
    askDiscard(() => navigation.dispatch(data.action));
  });
  return () => {
    leaving.current = true;
  };
}
