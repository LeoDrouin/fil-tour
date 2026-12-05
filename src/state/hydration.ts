import { useEffect, useState } from 'react';
import { useDatesStore } from './datesStore';
import { useHistoryStore } from './historyStore';
import { usePeopleStore } from './peopleStore';
import { useProfileStore } from './profileStore';
import { useIntroStore } from './introStore';
import { useRewardsStore } from './rewardsStore';
import { usePollsStore } from './pollsStore';

const stores = [useProfileStore, usePeopleStore, useDatesStore, useHistoryStore, useRewardsStore, useIntroStore, usePollsStore];

/** True once every persisted store has loaded from device storage. */
export function useHydrated(): boolean {
  const [ready, setReady] = useState(() => stores.every((s) => s.persist.hasHydrated()));
  useEffect(() => {
    if (ready) return;
    const check = () => setReady(stores.every((s) => s.persist.hasHydrated()));
    const unsubs = stores.map((s) => s.persist.onFinishHydration(check));
    check();
    return () => unsubs.forEach((u) => u());
  }, [ready]);
  return ready;
}
