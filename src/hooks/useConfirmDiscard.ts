import { useRef } from 'react';
import { Alert } from 'react-native';
import { useNavigation, usePreventRemove } from '@react-navigation/native';
import { t } from '@/i18n';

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
    // Modal screens: on iPhone nothing of the app can open over them, so the
    // question is the phone's own alert, which always shows on top.
    Alert.alert(t('form.discardTitle'), t('form.discardMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('form.discard'), style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  return () => {
    leaving.current = true;
  };
}
