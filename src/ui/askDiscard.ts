import { Alert, Platform } from 'react-native';
import { t } from '@/i18n';
import { confirm } from './Confirm';

/**
 * "Discard your changes?" before leaving a form with unsaved text.
 * Phones: the system alert, which always shows on top of a modal screen (on
 * iPhone nothing of the app can open over one). Browsers have no such alert
 * (react-native-web's Alert does nothing): Fil's own dialog there.
 */
export function askDiscard(onDiscard: () => void): void {
  if (Platform.OS === 'web') {
    void confirm({ title: t('form.discardTitle'), message: t('form.discardMessage'), confirmLabel: t('form.discard'), destructive: true }).then((ok) => {
      if (ok) onDiscard();
    });
    return;
  }
  Alert.alert(t('form.discardTitle'), t('form.discardMessage'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('form.discard'), style: 'destructive', onPress: onDiscard },
  ]);
}
