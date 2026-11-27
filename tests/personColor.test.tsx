/**
 * Each person has one color, the same everywhere, never the user's violet:
 * their bubbles in the thread, the "who's writing" switch, their photo.
 */
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { colors, personColor, personHues, pickTheirHue, theirHue } from '@/design/colors';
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
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
});

/** The last background color a view's style sets. */
const background = (style: unknown) =>
  ([style].flat(Infinity).filter(Boolean) as { backgroundColor?: string }[]).reduce<string | undefined>((bg, s) => s.backgroundColor ?? bg, undefined);

const msg = (id: string, from: 'me' | 'them', text: string) => ({ id, from, text, at: new Date(Date.now() - 60000).toISOString(), timeKnown: true, source: 'manual' as const });

describe('the color rule', () => {
  it('keeps every person color except the user’s violet ones', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(theirHue)).toEqual([1, 1, 2, 3, 4, 5, 1, 7]);
    expect(theirHue(undefined)).toBe(1);
    expect(theirHue(11)).toBe(3); // wraps like the palette
    for (let h = 0; h < 8; h++) expect(personColor(h)).not.toBe(colors.primary);
    expect(personColor(0)).not.toBe(personHues[6]);
  });

  it('never gives someone new the user’s violet', () => {
    for (let i = 0; i < 200; i++) expect([0, 6]).not.toContain(pickTheirHue());
    for (let i = 0; i < 50; i++) {
      const id = usePeopleStore.getState().addPerson({ name: `P${i}`, source: 'hinge' });
      expect([0, 6]).not.toContain(usePeopleStore.getState().people.find((p) => p.id === id)!.hue);
    }
  });
});

describe('in the conversation thread', () => {
  it('their messages in their color, mine in violet', async () => {
    const id = usePeopleStore.getState().addPerson({ name: 'Vanessa', source: 'hinge', hue: 4 });
    usePeopleStore.getState().addMessages(id, [msg('a', 'them', 'Tu fais quoi ?'), msg('b', 'me', 'Rien, et toi ?')]);
    renderRouter('./app', { initialUrl: `/person/${id}/conversation` });
    expect(await screen.findByTestId('screen-conversation')).toBeTruthy();
    expect(background(screen.getByLabelText(/^Vanessa: Tu fais quoi \?/).props.style)).toBe(personHues[4]);
    expect(background(screen.getByLabelText(/Rien, et toi \?/).props.style)).toBe(colors.primary);
  });

  it('the “who’s writing” switch takes their color, then mine', async () => {
    const id = usePeopleStore.getState().addPerson({ name: 'Vanessa', source: 'hinge', hue: 2 });
    renderRouter('./app', { initialUrl: `/person/${id}/conversation` });
    expect(await screen.findByTestId('screen-conversation')).toBeTruthy();
    expect(background(screen.getByTestId('composer-who').props.style)).toBe(personHues[2]);
    fireEvent.press(screen.getByTestId('composer-who'));
    expect(background(screen.getByTestId('composer-who').props.style)).toBe(colors.primary);
  });

  it('someone saved in violet before shows in another color, the same on their bubbles and their switch', async () => {
    const id = usePeopleStore.getState().addPerson({ name: 'Maya', source: 'hinge', hue: 0 });
    usePeopleStore.getState().addMessages(id, [msg('a', 'them', 'Coucou')]);
    renderRouter('./app', { initialUrl: `/person/${id}/conversation` });
    expect(await screen.findByTestId('screen-conversation')).toBeTruthy();
    const bubble = background(screen.getByLabelText(/^Maya: Coucou/).props.style);
    expect(bubble).toBe(personColor(0));
    expect(bubble).not.toBe(colors.primary);
    expect(background(screen.getByTestId('composer-who').props.style)).toBe(bubble);
  });
});
