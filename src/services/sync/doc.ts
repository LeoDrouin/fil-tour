/**
 * The synced document: everything the user built in Fil (profile and
 * preferences, people with their conversations, memories and photos, dates,
 * history and chats with Fil, rewards), read from and written back to the
 * stores. What only makes sense on this device stays out of it.
 */
import { normText } from '@/domain/text';
import { DEFAULT_PROFILE, useProfileStore } from '@/state/profileStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useDatesStore } from '@/state/datesStore';
import { MAX_THREAD, useHistoryStore, type ChatTurn, type HistoryEntry } from '@/state/historyStore';
import { useRewardsStore } from '@/state/rewardsStore';
import type { DatePlan, Person, UserProfile } from '@/domain/types';
import { deepEqual, merge3, type Json } from './merge';

export interface SyncDoc {
  profile: UserProfile;
  people: Person[];
  dates: DatePlan[];
  history: { entries: HistoryEntry[]; favorites: { id: string; text: string; personId?: string; createdAt: string }[]; chat: ChatTurn[] };
  rewards: { seen: string[]; ready: boolean };
}

/** Same as historyStore's cap. */
const MAX_HISTORY = 120;

/** Plain JSON copy (no functions, no undefined). */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Photos are synced as small embedded pictures; a file path means nothing on another device. */
const syncablePhoto = (uri: string | undefined) => (uri?.startsWith('data:') ? uri : undefined);

export function readLocal(): SyncDoc {
  // Which account owns this device's data is decided here (useAccountSync), never by another device.
  const { accountId: _owner, ...profile } = plain(useProfileStore.getState().profile);
  void _owner;
  // Whether notifications are allowed is a setting of this device (its permission).
  const { enabled: _enabled, ...notifications } = profile.notifications;
  void _enabled;
  const people = plain(usePeopleStore.getState().people).map((p) => {
    const photo = syncablePhoto(p.photoUri);
    const { photoUri: _photo, ...rest } = p;
    void _photo;
    return photo ? { ...rest, photoUri: photo } : rest;
  });
  const h = useHistoryStore.getState();
  const r = useRewardsStore.getState();
  return {
    profile: { ...profile, notifications: notifications as UserProfile['notifications'] },
    people: people as Person[],
    dates: plain(useDatesStore.getState().dates),
    history: plain({ entries: h.entries, favorites: h.favorites, chat: h.chat }),
    rewards: plain({ seen: r.seen, ready: r.ready }),
  };
}

/**
 * Puts a merged document into the stores, keeping what is this device's own
 * (notification permission, a photo file from before photos synced).
 * Only stores whose content changed are written.
 */
export function applyLocal(doc: SyncDoc): void {
  const current = readLocal();
  if (!deepEqual(current.profile, doc.profile)) {
    const { accountId, notifications: mine } = useProfileStore.getState().profile;
    const { accountId: _other, ...incoming } = doc.profile;
    void _other;
    useProfileStore.setState({ profile: { ...DEFAULT_PROFILE, ...incoming, accountId, notifications: { ...DEFAULT_PROFILE.notifications, ...doc.profile.notifications, enabled: mine.enabled } } });
  }
  if (!deepEqual(current.people, doc.people)) {
    const before = new Map(usePeopleStore.getState().people.map((p) => [p.id, p]));
    usePeopleStore.setState({
      people: doc.people.map((p) => {
        const mine = before.get(p.id)?.photoUri;
        return !p.photoUri && mine && !mine.startsWith('data:') ? { ...p, photoUri: mine } : p;
      }),
    });
  }
  if (!deepEqual(current.dates, doc.dates)) useDatesStore.setState({ dates: doc.dates });
  if (!deepEqual(current.history, doc.history)) useHistoryStore.setState({ entries: doc.history.entries, favorites: doc.history.favorites, chat: doc.history.chat });
  if (!deepEqual(current.rewards, doc.rewards)) useRewardsStore.setState({ seen: doc.rewards.seen, ready: doc.rewards.ready });
}

const time = (iso: string | undefined) => {
  const v = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(v) ? v : 0;
};

/**
 * Cleans up what two devices can produce together but one device never does:
 * two copies of the example person, the same memory noted twice, records
 * left pointing at a person deleted elsewhere, lists past their size limit.
 */
export function normalize(doc: SyncDoc): SyncDoc {
  // One example person, the oldest.
  const samples = doc.people.filter((p) => p.isSample).sort((a, b) => time(a.createdAt) - time(b.createdAt));
  const extraSamples = new Set(samples.slice(1).map((p) => p.id));
  const people = doc.people
    .filter((p) => !extraSamples.has(p.id))
    .map((p) => {
      const seen = new Set<string>();
      const memories = p.memories.filter((m) => {
        const key = normText(m.text);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      // Stable sort: messages with the same time keep their order.
      const messages = p.messages
        .map((m, i) => ({ m, i }))
        .sort((a, b) => time(a.m.at) - time(b.m.at) || a.i - b.i)
        .map((x) => x.m);
      return { ...p, memories, messages };
    });
  const ids = new Set(people.map((p) => p.id));
  const known = (personId: string | undefined) => !personId || ids.has(personId);

  const favSeen = new Set<string>();
  const favorites = doc.history.favorites.filter((f) => {
    if (!known(f.personId) || favSeen.has(f.text)) return false;
    favSeen.add(f.text);
    return true;
  });
  const entries = doc.history.entries
    .filter((e) => known(e.personId))
    .sort((a, b) => time(b.createdAt) - time(a.createdAt))
    .slice(0, MAX_HISTORY);
  // Each chat (general, or one per person) keeps its newest MAX_THREAD turns.
  const perThread = new Map<string, number>();
  const chat = [...doc.history.chat]
    .filter((c) => known(c.personId))
    .reverse()
    .filter((c) => {
      const key = c.personId ?? '';
      const n = (perThread.get(key) ?? 0) + 1;
      perThread.set(key, n);
      return n <= MAX_THREAD;
    })
    .reverse();

  return {
    ...doc,
    people,
    dates: doc.dates.filter((d) => ids.has(d.personId)),
    history: { entries, favorites, chat },
  };
}

/**
 * Merges this device's data with the other devices' (see merge.ts). With no
 * common base yet (this device joins), the cloud copy wins where both have a
 * different value: it's the account's history; this device only just started.
 */
export function mergeDocs(base: SyncDoc | null, local: SyncDoc, remote: SyncDoc): SyncDoc {
  const merged = merge3(base as unknown as Json, local as unknown as Json, remote as unknown as Json, base ? 'local' : 'remote') as unknown as SyncDoc;
  return normalize(merged);
}

/** The document kept in a backup made before sync existed (format 1: each store's saved JSON). */
export function docFromV1(stores: Record<string, string | null | undefined>, keys: Record<'profile' | 'people' | 'dates' | 'history' | 'rewards', string>): SyncDoc {
  const state = <T>(key: string): Partial<T> => {
    try {
      const raw = stores[key];
      return raw ? ((JSON.parse(raw) as { state?: Partial<T> }).state ?? {}) : {};
    } catch {
      return {};
    }
  };
  const { accountId: _owner, ...profile } = state<{ profile: UserProfile }>(keys.profile).profile ?? DEFAULT_PROFILE;
  void _owner;
  const { enabled: _enabled, ...notifications } = { ...DEFAULT_PROFILE.notifications, ...profile.notifications };
  void _enabled;
  const h = state<SyncDoc['history']>(keys.history);
  const r = state<SyncDoc['rewards']>(keys.rewards);
  return normalize({
    profile: { ...profile, notifications: notifications as UserProfile['notifications'] },
    people: (state<{ people: Person[] }>(keys.people).people ?? []).map((p) => {
      const { photoUri, ...rest } = p;
      return photoUri?.startsWith('data:') ? p : (rest as Person);
    }),
    dates: state<{ dates: DatePlan[] }>(keys.dates).dates ?? [],
    history: { entries: h.entries ?? [], favorites: h.favorites ?? [], chat: h.chat ?? [] },
    rewards: { seen: r.seen ?? [], ready: r.ready ?? false },
  });
}

/** An empty account (nothing synced yet), as a document. */
export function emptyDoc(): SyncDoc {
  const { enabled: _enabled, ...notifications } = DEFAULT_PROFILE.notifications;
  void _enabled;
  return {
    profile: plain({ ...DEFAULT_PROFILE, notifications: notifications as UserProfile['notifications'] }),
    people: [],
    dates: [],
    history: { entries: [], favorites: [], chat: [] },
    rewards: { seen: [], ready: false },
  };
}
