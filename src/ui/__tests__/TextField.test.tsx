/** Touching a field's label puts the cursor in that field, not in the one above. */
import React, { createRef } from 'react';
import { Keyboard, Platform, type TextInput } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { TextField } from '../TextField';

it('the label focuses its own field', () => {
  const bio = createRef<TextInput>();
  const about = createRef<TextInput>();
  render(
    <>
      <TextField ref={bio} label="Their bio" />
      <TextField ref={about} label="Something about you" />
    </>,
  );
  // The test renderer shares one focus mock between fields: check which field it ran on.
  const focus = jest.spyOn(about.current as TextInput, 'focus');
  fireEvent.press(screen.getByText('Something about you'));
  expect(focus).toHaveBeenCalledTimes(1);
  expect(focus.mock.contexts[0]).toBe(about.current);
  expect(focus.mock.contexts[0]).not.toBe(bio.current);
});

describe('iPhone keyboard bar', () => {
  it('each field gets an "OK" bar above the keyboard that closes it', () => {
    // Also checked when the suite runs as Android.
    jest.replaceProperty(Platform, 'OS', 'ios');
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    render(
      <>
        <TextField label="Their bio" multiline />
        <TextField label="Something about you" multiline />
      </>,
    );
    const ids = screen.getAllByLabelText(/Their bio|Something about you/).map((f) => f.props.inputAccessoryViewID as string);
    expect(ids[0]).toBeTruthy();
    expect(ids[0]).not.toBe(ids[1]);
    const done = screen.getAllByTestId('keyboard-done');
    expect(done).toHaveLength(2);
    fireEvent.press(screen.getAllByLabelText('Hide keyboard')[1]);
    expect(dismiss).toHaveBeenCalledTimes(1);
    jest.restoreAllMocks();
  });

  it('is not shown on Android, which has its own back gesture', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    render(<TextField label="Notes" multiline />);
    expect(screen.queryByTestId('keyboard-done')).toBeNull();
    expect(screen.getByLabelText('Notes').props.inputAccessoryViewID).toBeUndefined();
    jest.restoreAllMocks();
  });
});
