/**
 * A row's value ("Hinge", "2/3") is on screen next to its label: a screen
 * reader hears it too.
 */
import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { Row } from '../Section';

it('a row with a value says it', () => {
  render(<Row testID="moved" label="Conversation moved" value="Hinge" onPress={() => undefined} />);
  const row = screen.getByTestId('moved');
  expect(row.props.accessibilityLabel).toBe('Conversation moved');
  expect(row.props.accessibilityValue).toEqual({ text: 'Hinge' });
});

it('a row without a value has none', () => {
  render(<Row testID="plain" label="Archive" onPress={() => undefined} />);
  expect(screen.getByTestId('plain').props.accessibilityValue?.text).toBeUndefined();
});
