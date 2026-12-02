/**
 * Fil's data on a computer: IndexedDB (room for years of conversations; the
 * browser's localStorage stops at ~5 MB). Data an earlier version kept in
 * localStorage is moved over the first time it's read.
 *
 * Pages rendered on the server (no window) have no storage: reads find
 * nothing and writes are dropped.
 */
import type { KV } from './kv';

const DB = 'fil';
const STORE = 'kv';

let frozen = false;
/** Another tab took over: this one must not overwrite what it writes. */
export function freezeWrites(): void {
  frozen = true;
}

const hasIDB = typeof window !== 'undefined' && typeof indexedDB !== 'undefined';
const hasLS = (() => {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    return false;
  }
})();

let dbPromise: Promise<IDBDatabase | null> | null = null;

/** One attempt at opening Fil's database. */
function openOnce(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      // Private windows of some browsers refuse IndexedDB: localStorage then.
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** How long an open may take before Safari is nudged and asked again, and how many times. */
export const IDB_RETRY_MS = 1000;
const IDB_TRIES = 8;

/** Where opening the data stands (read by the tours when a page stays empty). */
function status(s: 'opening' | 'open' | 'none' | 'retrying'): void {
  if (typeof document !== 'undefined') document.documentElement.dataset.filStorage = s;
}

function db(): Promise<IDBDatabase | null> {
  if (!hasIDB) return Promise.resolve(null);
  dbPromise ??= new Promise((resolve) => {
    let done = false;
    status('opening');
    const finish = (d: IDBDatabase | null): void => {
      if (done) {
        d?.close();
        return;
      }
      done = true;
      clearInterval(timer);
      status(d ? 'open' : 'none');
      if (d) {
        // Asks the browser to keep Fil's data even when space runs low or the site
        // goes unused for a while (Safari otherwise may clear it after 7 days).
        void navigator.storage?.persist?.().catch(() => undefined);
        // Another tab upgrading the database (a newer Fil): let it, reopen later.
        d.onversionchange = () => {
          d.close();
          dbPromise = null;
        };
      }
      resolve(d);
    };
    // Safari can leave the first open of a page waiting for ever (Fil then stayed an empty
    // page): IndexedDB nudged (asking for the list of databases wakes it) and asked again;
    // the first answer wins.
    let tries = 1;
    const timer = setInterval(() => {
      if (done) return;
      if (tries >= IDB_TRIES) {
        clearInterval(timer);
        return;
      }
      tries++;
      status('retrying');
      void indexedDB.databases?.().catch(() => undefined);
      void openOnce().then(finish);
    }, IDB_RETRY_MS);
    void openOnce().then(finish);
  });
  return dbPromise;
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return db().then(
    (d) =>
      new Promise<T | undefined>((resolve, reject) => {
        if (!d) return resolve(undefined);
        try {
          const tx = d.transaction(STORE, mode);
          const req = fn(tx.objectStore(STORE));
          // One request per transaction: committed now, without waiting for the page to get
          // control back. Safari keeps a page it leaves in memory, frozen: a save caught in
          // the middle stayed open there and held the data, so every page after it waited
          // to read for ever (Fil showed nothing).
          tx.commit?.();
          tx.oncomplete = () => resolve(req.result);
          tx.onerror = () => reject(tx.error ?? new Error('storage error'));
          tx.onabort = () => reject(tx.error ?? new Error('storage aborted'));
        } catch (e) {
          reject(e instanceof Error ? e : new Error(String(e)));
        }
      }),
  );
}

function lsGet(key: string): string | null {
  try {
    return hasLS ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function lsRemove(key: string): void {
  try {
    if (hasLS) window.localStorage.removeItem(key);
  } catch {
    // Nothing to remove.
  }
}

/**
 * Writes to one key go out in order: a slow write can't land after a newer one.
 */
const queues = new Map<string, Promise<unknown>>();
function queued(key: string, work: () => Promise<void>): Promise<void> {
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(work);
  queues.set(key, next);
  void next.finally(() => {
    if (queues.get(key) === next) queues.delete(key);
  });
  return next;
}

export const kv: KV = {
  async getItem(key) {
    await queues.get(key)?.catch(() => undefined);
    const d = await db();
    if (!d) return lsGet(key);
    const v = await run<string | undefined>('readonly', (s) => s.get(key) as IDBRequest<string | undefined>);
    if (typeof v === 'string') return v;
    // Kept by an earlier version in localStorage: move it over.
    const legacy = lsGet(key);
    if (legacy !== null && !frozen) {
      await run('readwrite', (s) => s.put(legacy, key));
      lsRemove(key);
    }
    return legacy;
  },
  setItem(key, value) {
    if (frozen) return Promise.resolve();
    return queued(key, async () => {
      const d = await db();
      if (!d) {
        if (hasLS) window.localStorage.setItem(key, value);
        return;
      }
      await run('readwrite', (s) => s.put(value, key));
    });
  },
  removeItem(key) {
    if (frozen) return Promise.resolve();
    return queued(key, async () => {
      await run('readwrite', (s) => s.delete(key));
      lsRemove(key);
    });
  },
  async clear() {
    if (frozen) return;
    await Promise.all([...queues.values()].map((p) => p.catch(() => undefined)));
    await run('readwrite', (s) => s.clear());
    // Only Fil's own keys: the sign-in session lives there too and is cleared by signing out.
    try {
      if (hasLS) Object.keys(window.localStorage).filter((k) => k.startsWith('fil.')).forEach(lsRemove);
    } catch {
      // Nothing to clear.
    }
  },
};
