/**
 * With accounts set up, nothing opens until the user is signed in.
 */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useProfileStore } from '@/state/profileStore';
import { useIntroStore } from '@/state/introStore';

const mockAuth = {
  session: null as null | { user: { id: string; email: string } },
  username: 'Leo' as string | null,
};

jest.mock('@/services/supabase', () => ({
  ...jest.requireActual('@/services/supabase'),
  supabase: {},
  useSession: () => mockAuth.session,
  usePlan: () => 'free',
  accessToken: () => Promise.resolve(null),
  fetchAccount: () => Promise.resolve({ plan: 'free', username: mockAuth.username }),
}));

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(),
  pickAvatar: jest.fn(),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));

jest.setTimeout(30000);

beforeEach(() => {
  useIntroStore.getState().finish(null);
  useProfileStore.getState().reset();
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
});

it('sends a signed-out user to sign-in, even from a tab', async () => {
  mockAuth.session = null;
  renderRouter('./app', { initialUrl: '/' });
  expect(await screen.findByTestId('screen-login')).toBeTruthy();
  screen.unmount();
  renderRouter('./app', { initialUrl: '/(tabs)/you' });
  expect(await screen.findByTestId('screen-login')).toBeTruthy();
});

it('shows a new install the welcome tour and the plans before sign-in', async () => {
  useIntroStore.getState().reset();
  mockAuth.session = null;
  renderRouter('./app', { initialUrl: '/' });
  expect(await screen.findByTestId('screen-welcome')).toBeTruthy();
  fireEvent.press(screen.getByTestId('welcome-skip'));
  fireEvent.press(await screen.findByTestId('welcome-plan-vip'));
  expect(screen.getByText('Continue with VIP')).toBeTruthy();
  await act(async () => {
    fireEvent.press(screen.getByTestId('welcome-start'));
  });
  expect(await screen.findByTestId('screen-login')).toBeTruthy();
  expect(useIntroStore.getState()).toMatchObject({ seen: true, wantedPlan: 'vip' });
});

it('asks for a username when the account has none', async () => {
  mockAuth.session = { user: { id: 'u1', email: 'leo@example.com' } };
  mockAuth.username = null;
  renderRouter('./app', { initialUrl: '/' });
  expect(await screen.findByTestId('screen-pseudo')).toBeTruthy();
});

it('lets a signed-in user in, greeted by their username, with this week’s goals on Home', async () => {
  mockAuth.session = { user: { id: 'u1', email: 'leo@example.com' } };
  mockAuth.username = 'gang2';
  renderRouter('./app', { initialUrl: '/' });
  expect(await screen.findByTestId('screen-home')).toBeTruthy();
  expect(screen.getByTestId('goals-card')).toBeTruthy();
  expect(await screen.findByText(/gang2/)).toBeTruthy();
  expect(useProfileStore.getState().profile.accountId).toBe('u1');
});

it('sign-up: Next on the keyboard goes field to field, and each error shows under its own field', async () => {
  mockAuth.session = null;
  renderRouter('./app', { initialUrl: '/login' });
  expect(await screen.findByTestId('screen-login')).toBeTruthy();
  expect(screen.getByTestId('account-username').props.returnKeyType).toBe('next');
  expect(screen.getByTestId('account-email').props.returnKeyType).toBe('next');

  fireEvent.changeText(screen.getByTestId('account-username'), 'L');
  fireEvent.changeText(screen.getByTestId('account-email'), 'leo@example.com');
  fireEvent.changeText(screen.getByTestId('account-password'), 'longenough1');
  await act(async () => {
    fireEvent.press(screen.getByTestId('account-submit'));
  });
  // The username error sits right after the username field, before the email label.
  const texts = screen.UNSAFE_getAllByType(require('react-native').Text).map((n: { props: { children?: unknown } }) => n.props.children).filter((c: unknown) => typeof c === 'string') as string[];
  const errorAt = texts.findIndex((s) => s.includes('2 to 30'));
  expect(errorAt).toBeGreaterThan(-1);
  expect(errorAt).toBeLessThan(texts.indexOf('Email'));
});
