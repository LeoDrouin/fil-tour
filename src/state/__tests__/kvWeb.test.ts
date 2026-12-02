/**
 * @jest-environment jsdom
 */
/**
 * Fil's data in a browser (src/state/kv.web.ts): Safari can leave the first
 * IndexedDB open of a page waiting for ever (Fil stayed an empty page). The
 * open is asked again a moment later, and the data is read.
 */
type Mod = typeof import('../kv.web');

interface FakeRequest {
  result?: unknown;
  onsuccess?: () => void;
  onerror?: () => void;
  onblocked?: () => void;
  onupgradeneeded?: () => void;
}

function fakeDb(values: Record<string, string>) {
  return {
    close: jest.fn(),
    onversionchange: null as null | (() => void),
    transaction: () => {
      const tx: { oncomplete?: () => void; onerror?: () => void; onabort?: () => void; objectStore: () => unknown; commit: () => void } = {
        commit: () => commits.push('commit'),
        objectStore: () => ({
          get: (key: string) => {
            const req: FakeRequest = {};
            setTimeout(() => {
              req.result = values[key];
              req.onsuccess?.();
              tx.oncomplete?.();
            }, 0);
            return req;
          },
        }),
      };
      return tx;
    },
  };
}

let opens: FakeRequest[];
let commits: string[];
let mod: Mod;

beforeEach(() => {
  jest.useFakeTimers();
  opens = [];
  commits = [];
  const database = fakeDb({ 'fil-people': '{"state":{}}' });
  (globalThis as unknown as { indexedDB: unknown }).indexedDB = {
    open: () => {
      const req: FakeRequest = {};
      opens.push(req);
      // The first open never answers (Safari); the next ones do.
      if (opens.length > 1) {
        setTimeout(() => {
          req.result = database;
          req.onsuccess?.();
        }, 0);
      }
      return req;
    },
    databases: jest.fn(() => Promise.resolve([])),
  };
  jest.isolateModules(() => {
    mod = require('../kv.web') as Mod;
  });
});
afterEach(() => jest.useRealTimers());

it('a first open left waiting: asked again, and the data is read', async () => {
  const value = mod.kv.getItem('fil-people');
  await jest.advanceTimersByTimeAsync(mod.IDB_RETRY_MS + 50);
  for (let i = 0; i < 5; i++) await jest.advanceTimersByTimeAsync(10);
  await expect(value).resolves.toBe('{"state":{}}');
  expect(opens.length).toBe(2);
  expect(document.documentElement.dataset.filStorage).toBe('open');
});

it('each read or write is committed at once (a page frozen by Safari mid-save holds nothing)', async () => {
  const value = mod.kv.getItem('fil-people');
  await jest.advanceTimersByTimeAsync(mod.IDB_RETRY_MS + 50);
  for (let i = 0; i < 5; i++) await jest.advanceTimersByTimeAsync(10);
  await value;
  expect(commits).toEqual(['commit']);
});
