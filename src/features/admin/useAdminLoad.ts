import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { t } from '@/i18n';
import type { AdminFailure, AdminResult } from '@/services/admin';
import { toast } from '@/state/toastStore';

export interface AdminLoad<T> {
  data: T | null;
  /** Why the first load failed (nothing to show yet). */
  error: AdminFailure | null;
  /** A load is running (first load, pull-to-refresh or a retry). */
  loading: boolean;
  refreshing: boolean;
  updatedAt: Date | null;
  reload: (opts?: { pull?: boolean; quiet?: boolean }) => Promise<void>;
  /** Replaces the data with a fresher copy (e.g. the account as a change returned it). */
  setData: (data: T) => void;
}

/**
 * Loads admin data on focus, again every `everyMs` while the screen stays in
 * view, and on demand. An answer that arrives after a newer request started is
 * dropped. Once something is shown, a failed refresh keeps it and says so.
 */
export function useAdminLoad<T>(load: () => Promise<AdminResult<T>>, everyMs?: number): AdminLoad<T> {
  const [data, setDataState] = useState<T | null>(null);
  const [error, setError] = useState<AdminFailure | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const seq = useRef(0);
  const hasData = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reload = useCallback(
    async (opts?: { pull?: boolean; quiet?: boolean }) => {
      const id = ++seq.current;
      if (opts?.pull) setRefreshing(true);
      else if (!opts?.quiet) setLoading(true);
      const res = await load();
      if (!alive.current || id !== seq.current) return;
      setLoading(false);
      setRefreshing(false);
      if (res.ok) {
        hasData.current = true;
        setDataState(res.data);
        setError(null);
        setUpdatedAt(new Date());
      } else if (hasData.current) {
        // Keep what is shown; a background refresh fails silently.
        if (!opts?.quiet) toast.error(t(`admin.error.${res.reason}`));
      } else setError(res.reason);
    },
    [load],
  );

  useFocusEffect(
    useCallback(() => {
      void reload();
      if (!everyMs) return;
      const timer = setInterval(() => void reload({ quiet: true }), everyMs);
      return () => clearInterval(timer);
    }, [reload, everyMs]),
  );

  const setData = useCallback((next: T) => {
    seq.current++;
    hasData.current = true;
    setDataState(next);
    setLoading(false);
    setUpdatedAt(new Date());
  }, []);

  return { data, error, loading, refreshing, updatedAt, reload, setData };
}
