/**
 * On iPhone, import / new person / edit person / plan a date slide up as a
 * card that starts below the status bar: their content must not leave room
 * for the status bar again (it showed as an empty band above the × button).
 */
import React from 'react';
import { Platform, Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { NavigationContext, NavigationRouteContext } from '@react-navigation/native';
import { SHEET_ROUTES, useInSheet } from '../sheets';

function Probe(): React.ReactElement {
  return <Text>{useInSheet() ? 'sheet' : 'full'}</Text>;
}

const inRoute = (name: string) => (
  <NavigationRouteContext.Provider value={{ key: name, name, params: undefined }}>
    <Probe />
  </NavigationRouteContext.Provider>
);

const setOS = (os: 'ios' | 'android') => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const realOS = Platform.OS;
afterEach(() => setOS(realOS as 'ios' | 'android'));

it('iPhone: the card screens are sheets, the others are not', () => {
  setOS('ios');
  for (const name of SHEET_ROUTES) {
    render(inRoute(name));
    expect(screen.getByText('sheet')).toBeTruthy();
    screen.unmount();
  }
  render(inRoute('brief'));
  expect(screen.getByText('full')).toBeTruthy();
});

it('Android: the same screens fill the display, never a sheet', () => {
  setOS('android');
  render(inRoute('date/plan'));
  expect(screen.getByText('full')).toBeTruthy();
});

it('outside any screen (the app-wide toast host): not a sheet', () => {
  setOS('ios');
  render(<Probe />);
  expect(screen.getByText('full')).toBeTruthy();
});

/** A screen inside the root stack, with the given routes below it. */
const inStack = (below: string[], name: string) => {
  const routes = [...below, name].map((n, i) => ({ key: `${n}-${i}`, name: n, params: undefined }));
  const me = routes[routes.length - 1];
  const navigation = { getState: () => ({ routes, index: routes.length - 1 }) } as never;
  return (
    <NavigationContext.Provider value={navigation}>
      <NavigationRouteContext.Provider value={me}>
        <Probe />
      </NavigationRouteContext.Provider>
    </NavigationContext.Provider>
  );
};

it('iPhone: a screen opened from a card stays inside that card (e.g. Demande à Fil from Planifier un date)', () => {
  setOS('ios');
  render(inStack(['(tabs)', 'person/[id]/index', 'date/plan'], 'ask'));
  expect(screen.getByText('sheet')).toBeTruthy();
  screen.unmount();
  render(inStack(['(tabs)', 'import', 'reply', 'history'], 'badges'));
  expect(screen.getByText('sheet')).toBeTruthy();
});

it('iPhone: a screen opened from the app or from the full-screen brief is not in a card', () => {
  setOS('ios');
  render(inStack(['(tabs)', 'person/[id]/index'], 'ask'));
  expect(screen.getByText('full')).toBeTruthy();
  screen.unmount();
  render(inStack(['(tabs)', 'date/plan', 'brief'], 'person/[id]/index'));
  expect(screen.getByText('full')).toBeTruthy();
});

it('Android: a screen opened from a card is never a sheet', () => {
  setOS('android');
  render(inStack(['(tabs)', 'date/plan'], 'ask'));
  expect(screen.getByText('full')).toBeTruthy();
});
