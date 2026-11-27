/**
 * On iPhone a card shown while a sheet is still closing is closed with it
 * ("Delete Maya?" from Maya's menu never showed). What's shown after a sheet
 * waits until that sheet has gone.
 */
import 'react-native-gesture-handler/jestSetup';
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Text } from 'react-native';
import { Sheet, afterSheetsClose } from '../Sheet';

// Whether a close animation reaches its end (it never does in the "stuck" cases).
let mockAnimationsEnd = true;
jest.mock('react-native-reanimated', () => {
  const real = jest.requireActual('react-native-reanimated/mock');
  return {
    __esModule: true,
    ...real,
    default: real.default,
    withTiming: (to: number, _config?: unknown, done?: (finished: boolean) => void) => {
      if (mockAnimationsEnd) done?.(true);
      return to;
    },
  };
});

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

function Menu({ visible }: { visible: boolean }): React.ReactElement {
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <Sheet visible={visible} onClose={() => undefined} title="Maya">
        <Text>Delete Maya</Text>
      </Sheet>
    </SafeAreaProvider>
  );
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.useRealTimers();
  mockAnimationsEnd = true;
});

it('waits for a closing sheet to be gone', async () => {
  // The close animation doesn't end by itself here: the sheet stays "closing".
  mockAnimationsEnd = false;
  const view = render(<Menu visible />);
  view.rerender(<Menu visible={false} />);
  const run = jest.fn();
  afterSheetsClose(run);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(500);
  });
  expect(run).not.toHaveBeenCalled();

  view.unmount();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(60);
  });
  expect(run).toHaveBeenCalledTimes(1);
});

it('runs right away when no sheet is closing', async () => {
  const run = jest.fn();
  afterSheetsClose(run);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1);
  });
  expect(run).toHaveBeenCalledTimes(1);
});

it('never waits forever on a sheet that never says it closed', async () => {
  mockAnimationsEnd = false;
  const view = render(<Menu visible />);
  view.rerender(<Menu visible={false} />);
  const run = jest.fn();
  afterSheetsClose(run);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1600);
  });
  expect(run).toHaveBeenCalledTimes(1);
  view.unmount();
});
