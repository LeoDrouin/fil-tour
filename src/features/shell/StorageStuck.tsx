import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { colors } from '@/design/colors';
import { space } from '@/design/layout';
import { EmptyState } from '@/fil/States';
import { t } from '@/i18n';

/**
 * Web only: Fil's data can't be read (the browser keeps the storage busy, e.g. Safari
 * holding a page it left in memory in the middle of a save). Never shown as an
 * empty Fil (nor as a new one, which would then save over the real data): after a
 * while the page is reloaded once; if that didn't help, what to do is said.
 */
export const STORAGE_STUCK_MS = 8000;
const RELOADED = 'fil-storage-reloaded';

/** True once the data has been waited for too long. */
export function useStorageStuck(waiting: boolean): boolean {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'web' || !waiting) return;
    const timer = setTimeout(() => {
      let reloadedRecently = false;
      try {
        reloadedRecently = Date.now() - Number(sessionStorage.getItem(RELOADED) ?? 0) < 60_000;
        if (!reloadedRecently) sessionStorage.setItem(RELOADED, String(Date.now()));
      } catch {
        reloadedRecently = true;
      }
      if (reloadedRecently) setStuck(true);
      else window.location.reload();
    }, STORAGE_STUCK_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  return stuck;
}

export function StorageStuck(): React.ReactElement {
  return (
    <View style={styles.root} testID="screen-storage-stuck">
      <EmptyState
        mood="curious"
        title={t('storage.stuckTitle')}
        body={t('storage.stuckBody')}
        action={{ label: t('storage.reload'), icon: 'refresh-cw', onPress: () => window.location.reload() }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: space.x3 },
});
