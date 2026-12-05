import { useEffect, useMemo } from 'react';
import { refreshKeyboard } from '@/services/keyboard';
import { styleContext } from '@/state/actions';
import { useHydrated } from '@/state/hydration';
import { useProfileStore } from '@/state/profileStore';

/**
 * Keeps the Fil keyboard's settings in step with the app: its replies follow the
 * user's style, its texts the app's language (the shell is mounted again when the
 * language changes, so this runs again then too).
 */
export function useKeyboardSync(): void {
  const hydrated = useHydrated();
  const profile = useProfileStore((s) => s.profile);
  const style = useMemo(() => JSON.stringify(styleContext(profile)), [profile]);

  useEffect(() => {
    if (!hydrated) return;
    // A burst of changes (typing a sentence in the style screen) writes once.
    const timer = setTimeout(() => void refreshKeyboard(useProfileStore.getState().profile).catch(() => undefined), 800);
    return () => clearTimeout(timer);
  }, [hydrated, style]);
}
