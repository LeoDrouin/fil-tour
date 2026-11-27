/**
 * Android doesn't always report a lost connection by itself: the offline
 * banner asks again every few seconds while the app is open.
 */
import React from 'react';
import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';
import NetInfo from '@react-native-community/netinfo';
import { ONLINE_RECHECK_MS, useOnline } from '../useOnline';

function Probe(): React.ReactElement {
  return <Text>{useOnline() ? 'online' : 'offline'}</Text>;
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('checks the connection again every few seconds', () => {
  const refresh = NetInfo.refresh as jest.Mock;
  refresh.mockClear();
  const view = render(<Probe />);
  expect(refresh).not.toHaveBeenCalled();
  act(() => {
    jest.advanceTimersByTime(ONLINE_RECHECK_MS * 3);
  });
  expect(refresh).toHaveBeenCalledTimes(3);
  view.unmount();
  act(() => {
    jest.advanceTimersByTime(ONLINE_RECHECK_MS * 3);
  });
  // Stops with the banner.
  expect(refresh).toHaveBeenCalledTimes(3);
});
