/** Touching a field's label puts the cursor in that field, not in the one above. */
import React, { createRef } from 'react';
import type { TextInput } from 'react-native';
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
