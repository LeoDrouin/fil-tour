/**
 * Tells the server the app is open, for the admin's figures: once when it
 * comes to the foreground, then once a minute while it stays there. Each
 * signal carries counts about this device's data (how many people, messages,
 * dates…), never the data itself: no name, no text, no photo.
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { getLanguage } from '@/i18n';
import type { UserStats } from '@/domain/admin';
import { supabase } from '@/services/supabase';
import { useDatesStore } from '@/state/datesStore';
import { useHistoryStore } from '@/state/historyStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { useRewardsStore } from '@/state/rewardsStore';

/** Counts about this device's data. The example person doesn't count. */
export function collectStats(now = Date.now()): UserStats {
  const people = usePeopleStore.getState().people.filter((p) => !p.isSample);
  const sampleIds = new Set(usePeopleStore.getState().people.filter((p) => p.isSample).map((p) => p.id));
  const dates = useDatesStore.getState().dates.filter((d) => !sampleIds.has(d.personId));
  const history = useHistoryStore.getState();
  const profile = useProfileStore.getState().profile;
  return {
    people: people.filter((p) => !p.archived).length,
    archived: people.filter((p) => p.archived).length,
    messages: people.reduce((n, p) => n + p.messages.length, 0),
    memories: people.reduce((n, p) => n + p.memories.length, 0),
    dates: dates.length,
    upcoming: dates.filter((d) => d.status === 'planned' && Date.parse(d.at) > now).length,
    debriefs: dates.filter((d) => d.debrief).length,
    badges: useRewardsStore.getState().seen.filter((k) => k.startsWith('b:')).length,
    saved: history.favorites.length,
    askTurns: history.chat.length,
    objective: profile.objective,
    apps: [...profile.apps],
    notifications: profile.notifications.enabled,
  };
}

/** Whether signals can be sent at all (Supabase configured in this build). */
export function activityAvailable(): boolean {
  return typeof supabase?.rpc === 'function';
}

/** One signal. Never throws: the figures are a nice-to-have, the app goes on without them. */
export async function touchActivity(open: boolean): Promise<void> {
  if (!activityAvailable() || !supabase) return;
  try {
    await supabase.rpc('touch_activity', {
      p_open: open,
      p_platform: Platform.OS,
      p_version: Constants.expoConfig?.version ?? null,
      p_language: getLanguage(),
      p_stats: collectStats(),
    });
  } catch {
    // Offline or server hiccup: the next signal catches up.
  }
}
