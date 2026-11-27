/**
 * A toast's button may show a toast of its own ("Copied. Sent it?" → "Log as
 * sent" → "Added to your chat with Maya"): that second toast must stay on screen.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastHost } from '../ToastHost';
import { toast, useToastStore } from '@/state/toastStore';

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

afterEach(() => act(() => useToastStore.getState().dismiss()));

it('the toast shown by a toast button stays visible', () => {
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ToastHost />
    </SafeAreaProvider>,
  );
  act(() => toast.success('Copied. Sent it?', { label: 'Log as sent', onPress: () => toast.success('Added to your chat with Maya') }));
  fireEvent.press(screen.getByLabelText('Log as sent'));
  expect(screen.getByText('Added to your chat with Maya')).toBeTruthy();
  expect(screen.queryByText('Copied. Sent it?')).toBeNull();
});

it('a button with no follow-up toast just closes the toast', () => {
  const onPress = jest.fn();
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ToastHost />
    </SafeAreaProvider>,
  );
  act(() => toast.info('Deleted', { label: 'Undo', onPress }));
  fireEvent.press(screen.getByLabelText('Undo'));
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Deleted')).toBeNull();
});
