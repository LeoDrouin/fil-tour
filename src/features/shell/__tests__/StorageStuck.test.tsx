/**
 * Data that can't be read in a browser (src/features/shell/StorageStuck.tsx):
 * never an empty Fil. After a while the page is reloaded once; stuck again
 * right after, it says what to do.
 */
import React from 'react';
import { Platform, Text } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { STORAGE_STUCK_MS, useStorageStuck } from '../StorageStuck';

function Probe({ waiting }: { waiting: boolean }): React.ReactElement {
  return <Text>{useStorageStuck(waiting) ? 'stuck' : 'waiting'}</Text>;
}

const realOS = Platform.OS;
let reload: jest.Mock;

beforeEach(() => {
  jest.useFakeTimers();
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), clear: () => store.clear() },
    configurable: true,
  });
  reload = jest.fn();
  Object.defineProperty(globalThis, 'location', { value: { reload }, configurable: true });
});
afterEach(() => {
  jest.useRealTimers();
  Object.defineProperty(Platform, 'OS', { value: realOS, configurable: true });
});

it('waits, then reloads once', () => {
  const screen = render(<Probe waiting />);
  act(() => jest.advanceTimersByTime(STORAGE_STUCK_MS - 1));
  expect(reload).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(2));
  expect(reload).toHaveBeenCalledTimes(1);
  expect(screen.getByText('waiting')).toBeTruthy();
});

it('stuck again right after the reload: says so instead of reloading again', () => {
  sessionStorage.setItem('fil-storage-reloaded', String(Date.now()));
  const screen = render(<Probe waiting />);
  act(() => jest.advanceTimersByTime(STORAGE_STUCK_MS + 1));
  expect(reload).not.toHaveBeenCalled();
  expect(screen.getByText('stuck')).toBeTruthy();
});

it('data read in time: nothing happens', () => {
  const screen = render(<Probe waiting={false} />);
  act(() => jest.advanceTimersByTime(STORAGE_STUCK_MS * 2));
  expect(reload).not.toHaveBeenCalled();
  expect(screen.getByText('waiting')).toBeTruthy();
});
