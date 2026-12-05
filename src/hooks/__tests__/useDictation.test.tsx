/**
 * Two fields with a microphone: the one that starts listening gets the words.
 * Taking the mic from another field stops that one for good, and the aborted
 * session's late "end" doesn't stop the field listening now.
 */
import React from 'react';
import { Text } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';

type MockListener = (event: never) => void;
// Built on first use: the hook's module registers a listener as soon as it is imported.
function mockListenerTable(): Map<string, Set<MockListener>> {
  return ((globalThis as { __speech?: Map<string, Set<MockListener>> }).__speech ??= new Map());
}
function emit(name: string, event: unknown = null): void {
  for (const fn of [...(mockListenerTable().get(name) ?? [])]) (fn as (e: unknown) => void)(event);
}

jest.mock('expo-speech-recognition', () => {
  const add = (name: string, fn: MockListener) => {
    const table = mockListenerTable();
    if (!table.has(name)) table.set(name, new Set());
    table.get(name)!.add(fn);
    return { remove: () => table.get(name)!.delete(fn) };
  };
  const { useEffect, useRef } = jest.requireActual<typeof import('react')>('react');
  return {
    ExpoSpeechRecognitionModule: {
      isRecognitionAvailable: jest.fn(() => true),
      requestPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true })),
      start: jest.fn(),
      stop: jest.fn(),
      abort: jest.fn(),
      addListener: jest.fn(add),
    },
    useSpeechRecognitionEvent: (name: string, fn: MockListener) => {
      const ref = useRef(fn);
      ref.current = fn;
      useEffect(() => {
        const sub = add(name, (e) => ref.current(e));
        return () => {
          sub.remove();
        };
      }, [name]);
    },
  };
});

// eslint-disable-next-line import/first
import { useDictation } from '../useDictation';

const values: Record<string, string> = { a: '', b: '' };
const toggles: Record<string, () => void> = {};

function Field({ name }: { name: 'a' | 'b' }): React.ReactElement {
  const [text, setText] = React.useState('');
  values[name] = text;
  const d = useDictation(text, setText);
  toggles[name] = d.toggle;
  return <Text testID={name}>{`${d.listening ? 'on' : 'off'}:${text}`}</Text>;
}

async function tap(name: string): Promise<void> {
  await act(async () => {
    toggles[name]!();
    await Promise.resolve();
  });
}

it('hands the microphone over without mixing up the two sessions', async () => {
  render(
    <>
      <Field name="a" />
      <Field name="b" />
    </>,
  );
  expect(useSpeechRecognitionEvent).toBeDefined();
  await tap('a');
  act(() => emit('start'));
  act(() => emit('result', { results: [{ transcript: 'salut' }] }));
  expect(screen.getByTestId('a').props.children).toBe('on:salut');
  expect(screen.getByTestId('b').props.children).toBe('off:');

  // B takes over: A stops at once, the old session is aborted.
  await tap('b');
  expect(ExpoSpeechRecognitionModule.abort).toHaveBeenCalled();
  expect(screen.getByTestId('a').props.children).toBe('off:salut');
  act(() => emit('start'));
  // The aborted session ends late: B keeps listening.
  // The hook's module listens to every ending too, before the fields.
  expect(mockListenerTable().get('end')?.size).toBe(3);
  act(() => emit('error', { error: 'aborted' }));
  // Each event comes on its own turn, as from the phone.
  await act(async () => {
    emit('end');
    await Promise.resolve();
  });
  expect(screen.getByTestId('b').props.children).toBe('on:');
  act(() => emit('result', { results: [{ transcript: 'ça va' }] }));
  expect(screen.getByTestId('b').props.children).toBe('on:ça va');
  expect(screen.getByTestId('a').props.children).toBe('off:salut');

  // B's own end stops it.
  act(() => emit('end'));
  expect(screen.getByTestId('b').props.children).toBe('off:ça va');
});

it('says it heard nothing when listening ends without a word, but not when stopped on purpose', async () => {
  const { toast } = jest.requireActual<typeof import('@/state/toastStore')>('@/state/toastStore');
  const info = jest.spyOn(toast, 'info');
  render(<Field name="a" />);
  await tap('a');
  act(() => emit('start'));
  act(() => emit('end'));
  expect(info).toHaveBeenCalledTimes(1);
  await tap('a');
  act(() => emit('start'));
  await tap('a'); // stop
  act(() => emit('end'));
  expect(info).toHaveBeenCalledTimes(1);
  info.mockRestore();
});
