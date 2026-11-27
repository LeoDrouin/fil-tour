import { useContext, useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';
import { NavigationContext } from '@react-navigation/native';

/**
 * Android's back button (or back gesture) for screens with their own inner
 * steps: while `handler` returns true the press is consumed (e.g. one step
 * back), otherwise it falls through to the normal navigation. Only the
 * focused screen handles it. No-op on iOS, which has no back button.
 */
export function useHardwareBack(handler: () => boolean): void {
  const navigation = useContext(NavigationContext);
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (navigation && !navigation.isFocused()) return false;
      return latest.current();
    });
    return () => sub.remove();
  }, [navigation]);
}
