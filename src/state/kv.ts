/**
 * Where Fil keeps its data on this device. Phones: AsyncStorage. Computers
 * (web) use kv.web.ts instead: IndexedDB, which has room for years of
 * conversations where the browser's localStorage stops at ~5 MB.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface KV {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
  clear: () => Promise<void>;
}

export const kv: KV = AsyncStorage;

/** Web only: stops every write (another tab took over). No-op on phones. */
export function freezeWrites(): void {}
