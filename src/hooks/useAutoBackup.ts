import { useEffect } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { backUpNow, savedCode } from '@/services/backup';
import { supabase } from '@/services/supabase';
import { HOUR } from '@/utils/time';

const LAST_KEY = 'fil.backup.lastAuto';

/** Backs up when the app goes to the background, at most once an hour, once backup is on. */
export function useAutoBackup(): void {
  useEffect(() => {
    if (!supabase) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'background') return;
      void (async () => {
        const last = Number((await AsyncStorage.getItem(LAST_KEY)) ?? 0);
        if (Date.now() - last < HOUR || !(await savedCode())) return;
        const res = await backUpNow();
        if (res.ok) await AsyncStorage.setItem(LAST_KEY, String(Date.now()));
      })().catch(() => undefined);
    });
    return () => sub.remove();
  }, []);
}
