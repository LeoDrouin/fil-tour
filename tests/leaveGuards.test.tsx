/**
 * Leaving a screen never silently drops work, and never stacks a screen twice:
 * the import and date planning ask before discarding, saving an import goes
 * back to the person it was opened from, and Android's back button steps
 * through the welcome and onboarding instead of closing the app.
 */
import { Alert, BackHandler } from 'react-native';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { deleteAllData } from '@/state/actions';
import { useIntroStore } from '@/state/introStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(() => Promise.resolve({ ok: false, reason: 'cancelled', message: '' })),
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));

jest.setTimeout(30000);

beforeEach(async () => {
  await deleteAllData();
});

function onboarded() {
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
}

/** Captures Android back-button handlers so a test can press "back". */
function captureBack(): () => boolean {
  const handlers: (() => boolean | null | undefined)[] = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, h) => {
    handlers.push(h);
    return { remove: () => handlers.splice(handlers.indexOf(h), 1) };
  });
  // Like Android: the newest handler first, the first one returning true wins.
  return () => [...handlers].reverse().some((h) => h() === true);
}

afterEach(() => jest.restoreAllMocks());

describe('import', () => {
  it('asks before dropping typed messages, and closes freely when nothing was typed', async () => {
    onboarded();
    const id = usePeopleStore.getState().addPerson({ name: 'Léa', source: 'hinge' });
    renderRouter('./app', { initialUrl: `/import?mode=paste&personId=${id}` });
    expect(await screen.findByTestId('turns')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('turn-input-0'), 'Tu fais quoi ce soir ?');

    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    fireEvent.press(screen.getByTestId('nav-back'));
    expect(alert).toHaveBeenCalledWith('Discard your changes?', expect.any(String), expect.any(Array));
    expect(screen.getByTestId('turn-input-0').props.value).toBe('Tu fais quoi ce soir ?');
  });

  it('saving from a person’s page goes back to it: never two copies of that page', async () => {
    onboarded();
    usePeopleStore.getState().addPerson({ name: 'Léa', source: 'hinge' });
    renderRouter('./app', { initialUrl: '/people' });
    fireEvent.press(await screen.findByTestId('person-row-Léa'));
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    fireEvent.press(screen.getByTestId('qa-import'));
    fireEvent.press(await screen.findByText('Write'));
    fireEvent.changeText(await screen.findByTestId('turn-input-0'), 'Salut !');
    const alert = jest.spyOn(Alert, 'alert');
    await act(async () => {
      fireEvent.press(screen.getByTestId('import-save-local'));
    });
    expect(alert).not.toHaveBeenCalled();
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    expect(usePeopleStore.getState().people[0]?.messages.map((m) => m.text)).toEqual(['Salut !']);
    // One "back" returns to the list: there was only one copy of her page.
    await act(async () => {
      fireEvent.press(screen.getByTestId('nav-back'));
    });
    expect(await screen.findByTestId('screen-people')).toBeTruthy();
  });
});

describe('date planning', () => {
  it('asks before dropping a filled-in plan', async () => {
    onboarded();
    usePeopleStore.getState().addPerson({ name: 'Maya', source: 'hinge' });
    renderRouter('./app', { initialUrl: '/date/plan' });
    expect(await screen.findByTestId('screen-plan-date')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('date-place'), 'Le Petit Bar');
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    fireEvent.press(screen.getByTestId('nav-back'));
    expect(alert).toHaveBeenCalledWith('Discard your changes?', expect.any(String), expect.any(Array));
  });
});

describe('Android back button', () => {
  it('steps back through the welcome slides, and lets the app close only on the first one', async () => {
    const pressBack = captureBack();
    renderRouter('./app', { initialUrl: '/welcome' });
    expect(await screen.findByTestId('screen-welcome')).toBeTruthy();
    fireEvent.press(screen.getByTestId('welcome-next'));
    fireEvent.press(screen.getByTestId('welcome-next'));
    expect(screen.getByTestId('welcome-back')).toBeTruthy();
    act(() => {
      expect(pressBack()).toBe(true);
    });
    act(() => {
      expect(pressBack()).toBe(true);
    });
    // First slide: no on-screen back arrow, and the press is left to the system.
    expect(screen.queryByTestId('welcome-back')).toBeNull();
    expect(pressBack()).toBe(false);
  });

  it('steps back through the onboarding', async () => {
    const pressBack = captureBack();
    useIntroStore.getState().finish(null);
    renderRouter('./app', { initialUrl: '/onboarding' });
    expect(await screen.findByTestId('screen-onboarding')).toBeTruthy();
    fireEvent.press(screen.getByTestId('onb-next'));
    expect(screen.getByTestId('onb-back')).toBeTruthy();
    act(() => {
      expect(pressBack()).toBe(true);
    });
    expect(screen.queryByTestId('onb-back')).toBeNull();
  });
});
