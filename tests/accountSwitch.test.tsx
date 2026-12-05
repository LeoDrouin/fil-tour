/**
 * Another account signing in on a phone already used by someone: the first
 * account's people, dates and settings are cleared before anything shows,
 * and the newcomer goes through onboarding, not the welcome tour again
 * (they've just signed in, past it).
 */
import { renderRouter, waitFor } from 'expo-router/testing-library';
import { useIntroStore } from '@/state/introStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';

jest.mock('@/services/supabase', () => ({
  ...jest.requireActual('@/services/supabase'),
  supabase: {},
  useSession: () => ({ user: { id: 'u2', email: 'other@example.com' } }),
  usePlan: () => 'free',
  accessToken: () => Promise.resolve(null),
  fetchAccount: () => Promise.resolve({ plan: 'free', username: 'Other', isAdmin: false, aiBonus: 0, aiCredits: 0 }),
}));

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(),
  pickAvatar: jest.fn(),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));

jest.setTimeout(30000);

it('clears the previous account’s data and goes to onboarding, not the welcome tour', async () => {
  // The phone was used by account u1, onboarded, with someone in it.
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo', accountId: 'u1' });
  useProfileStore.getState().completeOnboarding();
  usePeopleStore.getState().addPerson({ name: 'Camille', source: 'hinge' });

  const app = renderRouter('./app', { initialUrl: '/' });
  await waitFor(() => expect(app.getPathname()).toBe('/onboarding'));
  expect(usePeopleStore.getState().people).toEqual([]);
  expect(useIntroStore.getState().seen).toBe(true);
  expect(useProfileStore.getState().profile).toMatchObject({ accountId: 'u2', name: 'Other' });
  expect(useProfileStore.getState().profile.onboardedAt).toBeUndefined();
});
