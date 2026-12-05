/**
 * The profile ("You") part, pressed in every direction: every row and card,
 * every settings page and what's inside them, in order, in reverse and on a
 * long random walk. After each step the profile is back, nothing changed,
 * nothing stacked twice, nothing logged as an error. Then the actions that
 * do change things: language, the example person, favorites, the username.
 */
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import * as supabaseService from '@/services/supabase';
import { msg, engagedThread } from '@/domain/testing/fixtures';
import { addSamplePerson, deleteAllData } from '@/state/actions';
import { useAccountStore } from '@/state/accountStore';
import { useDatesStore } from '@/state/datesStore';
import { useHistoryStore } from '@/state/historyStore';
import { useIntroStore } from '@/state/introStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { useToastStore } from '@/state/toastStore';

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(() => Promise.resolve({ ok: false, reason: 'cancelled', message: '' })),
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));

jest.setTimeout(300_000);

const logged: string[] = [];
const IGNORED = [/not wrapped in act/, /configured linking in multiple places/];

function seed(): void {
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
  const camille = usePeopleStore.getState().addPerson({ name: 'Camille', source: 'hinge' });
  usePeopleStore.getState().addMessages(camille, [...engagedThread(), msg('them', 3, 'On se voit ?')].map((m) => ({ ...m, source: 'screenshot' as const })));
  useHistoryStore.getState().log({ kind: 'reply', title: 'Réponse · Camille', personId: camille, texts: ['Grave, samedi ?'] });
  useHistoryStore.getState().toggleFavorite('Grave, samedi ?', camille);
}

const snapshot = () => ({
  profile: JSON.stringify({ ...useProfileStore.getState().profile }),
  people: usePeopleStore.getState().people.map((p) => [p.name, p.messages.length, p.isSample]),
  history: [useHistoryStore.getState().entries.length, useHistoryStore.getState().favorites.length],
  dates: useDatesStore.getState().dates.length,
});

async function settle(ms = 50): Promise<void> {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function press(el: Parameters<typeof fireEvent.press>[0]): Promise<void> {
  await act(async () => {
    fireEvent.press(el);
  });
  await settle();
}

const top = (screenId: string) => {
  const all = screen.getAllByTestId(screenId);
  return all[all.length - 1]!;
};

async function backFrom(screenId: string): Promise<void> {
  const count = screen.queryAllByTestId(screenId).length;
  await press(within(top(screenId)).getByTestId('nav-back'));
  await waitFor(() => expect(screen.queryAllByTestId(screenId)).toHaveLength(count - 1));
}

async function atYou(): Promise<void> {
  await waitFor(() => expect(screen.getAllByTestId('screen-you')).toHaveLength(1));
}

/** A page opened from the profile, maybe something inside it, then back. */
const opens = (label: string, find: () => Promise<Parameters<typeof fireEvent.press>[0]>, screenId: string, inside: () => Promise<void> = async () => undefined) => ({
  label,
  run: async () => {
    await press(await find());
    expect(await screen.findByTestId(screenId)).toBeTruthy();
    await inside();
    await backFrom(screenId);
    await atYou();
  },
});

/** Asks a destructive question and backs out of it: nothing must happen. */
const askAndBackOut = (label: string) => async () => {
  await press(within(top('screen-privacy')).getByText(label));
  await press(await screen.findByTestId('confirm-dismiss'));
  await waitFor(() => expect(screen.queryByTestId('confirm-dismiss')).toBeNull());
};

const STEPS = [
  opens('Niveau', () => screen.findByTestId('you-tier'), 'screen-goals'),
  opens('Formule', () => screen.findByTestId('you-plan'), 'screen-plans'),
  opens('Mon style', () => screen.findByTestId('settings-style'), 'screen-style'),
  opens('Avis sur mon profil', () => screen.findByText('Review my dating profile'), 'screen-profile-review'),
  opens('Historique', () => screen.findByText('History & favorites'), 'screen-history'),
  opens('Objectifs', () => screen.findByText('This week’s goals'), 'screen-goals'),
  opens('Médailles', () => screen.findByTestId('you-badges'), 'screen-badges'),
  opens('Compte', () => screen.findByTestId('settings-account'), 'screen-account'),
  opens('Notifications', () => screen.findByTestId('settings-notifications'), 'screen-notifications'),
  opens('Confidentialité', () => screen.findByTestId('settings-privacy'), 'screen-privacy'),
  opens('Confidentialité > effacer l’historique IA, puis non', () => screen.findByTestId('settings-privacy'), 'screen-privacy', askAndBackOut('Clear AI history')),
  opens('Confidentialité > supprimer les conversations, puis non', () => screen.findByTestId('settings-privacy'), 'screen-privacy', askAndBackOut('Delete all conversations')),
  opens('Confidentialité > tout supprimer, puis non', () => screen.findByTestId('settings-privacy'), 'screen-privacy', async () => {
    await press(within(top('screen-privacy')).getByTestId('delete-everything'));
    await press(await screen.findByTestId('confirm-dismiss'));
  }),
  opens('Objectifs > Médailles', () => screen.findByTestId('you-tier'), 'screen-goals', async () => {
    await press(within(top('screen-goals')).getByTestId('goals-badges'));
    await screen.findByTestId('screen-badges');
    await backFrom('screen-badges');
  }),
  opens('Formule > (boutons « bientôt »)', () => screen.findByTestId('you-plan'), 'screen-plans'),
  {
    label: 'Onglet Accueil puis Toi',
    run: async () => {
      await press(screen.getByTestId('tab-home'));
      await screen.findByTestId('screen-home');
      await press(screen.getByTestId('tab-you'));
      await atYou();
    },
  },
];

function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

async function walk(steps: typeof STEPS): Promise<void> {
  const path: string[] = [];
  for (const step of steps) {
    path.push(step.label);
    try {
      await step.run();
    } catch (e) {
      throw new Error(`after: ${path.slice(-5).join(' → ')}: ${(e as Error).message}`);
    }
  }
}

beforeEach(async () => {
  logged.length = 0;
  await deleteAllData();
  useToastStore.getState().dismiss();
  jest.spyOn(global, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ ok: true, configured: true }), { status: 200 }));
  for (const level of ['error', 'warn'] as const) {
    jest.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      const text = args.map(String).join(' ');
      if (!IGNORED.some((r) => r.test(text))) logged.push(`${level}: ${text.slice(0, 300)}`);
    });
  }
});
afterEach(() => {
  useAccountStore.getState().clear();
  jest.restoreAllMocks();
});

describe('the profile, pressed in every direction', () => {
  it('opens and leaves everything once, then in reverse order, without changing anything', async () => {
    seed();
    renderRouter('./app', { initialUrl: '/you' });
    await atYou();
    const before = snapshot();
    await walk([...STEPS, ...[...STEPS].reverse()]);
    expect(snapshot()).toEqual(before);
    expect(logged).toEqual([]);
  });

  it('survives a long random walk', async () => {
    seed();
    renderRouter('./app', { initialUrl: '/you' });
    await atYou();
    const before = snapshot();
    const next = rng(23);
    await walk(Array.from({ length: 70 }, () => STEPS[Math.floor(next() * STEPS.length)]!));
    expect(snapshot()).toEqual(before);
    expect(logged).toEqual([]);
  });
});

describe('what the profile changes', () => {
  it('switches language and back, staying on the profile', async () => {
    seed();
    renderRouter('./app', { initialUrl: '/you' });
    await atYou();
    await press(screen.getByText('Français'));
    await settle(100);
    expect(await screen.findByText('Avis sur mon profil de dating')).toBeTruthy();
    await atYou();
    await press(screen.getByText('English'));
    await settle(100);
    expect(await screen.findByText('Review my dating profile')).toBeTruthy();
    await atYou();
    expect(logged).toEqual([]);
  });

  it('removes the example person, and only them', async () => {
    seed();
    addSamplePerson();
    renderRouter('./app', { initialUrl: '/you' });
    await atYou();
    await press(await screen.findByText('Remove the example person'));
    expect(usePeopleStore.getState().people.map((p) => p.name)).toEqual(['Camille']);
    expect(screen.queryByText('Remove the example person')).toBeNull();
  });

  it('removes a favorite with an undo', async () => {
    seed();
    renderRouter('./app', { initialUrl: '/history' });
    await screen.findByTestId('screen-history');
    await press(screen.getByLabelText('Remove favorite'));
    expect(useHistoryStore.getState().favorites).toHaveLength(0);
    await act(async () => useToastStore.getState().current?.action?.onPress());
    expect(useHistoryStore.getState().favorites.map((f) => f.text)).toEqual(['Grave, samedi ?']);
  });

  /** Signed in as "leo", the way the app sees it once the account is loaded. */
  function signedIn(): void {
    jest.spyOn(supabaseService, 'useSession').mockReturnValue({ user: { id: 'u1', email: 'leo@example.com' } } as never);
    jest.spyOn(supabaseService, 'fetchAccount').mockResolvedValue({ plan: 'gold', username: 'leo', isAdmin: false, aiBonus: 0, aiCredits: 0 });
    jest.spyOn(supabaseService, 'aiUsageCounts').mockResolvedValue({ today: 3, total: 9 });
  }

  it('edits the username with a way back, prefilled, and returns to the profile', async () => {
    seed();
    signedIn();
    const save = jest.spyOn(supabaseService, 'saveUsername').mockResolvedValue(true);
    renderRouter('./app', { initialUrl: '/you' });
    await atYou();
    await waitFor(() => expect(useAccountStore.getState().username).toBe('leo'));
    // Today's AI use, read for real (no "0" before it's known).
    expect(await screen.findByText('3/100')).toBeTruthy();
    await press(await screen.findByLabelText('Change username'));
    const page = await screen.findByTestId('screen-pseudo');
    // An edit: the current name is there, and there is a way out without saving.
    expect(within(page).getByTestId('pseudo-input').props.value).toBe('leo');
    expect(within(page).getByTestId('pseudo-save').props.accessibilityState?.disabled).toBe(true);
    await backFrom('screen-pseudo');
    await atYou();

    await press(await screen.findByLabelText('Change username'));
    fireEvent.changeText(await screen.findByTestId('pseudo-input'), 'leo_2');
    await press(screen.getByTestId('pseudo-save'));
    expect(save).toHaveBeenCalledWith('u1', 'leo_2');
    await atYou();
    expect(useAccountStore.getState().username).toBe('leo_2');
  });

  it('never stays stuck on "saving" when the username can’t be saved', async () => {
    seed();
    signedIn();
    jest.spyOn(supabaseService, 'saveUsername').mockRejectedValue(new Error('network'));
    renderRouter('./app', { initialUrl: '/you' });
    await waitFor(() => expect(useAccountStore.getState().username).toBe('leo'));
    await press(await screen.findByLabelText('Change username'));
    fireEvent.changeText(await screen.findByTestId('pseudo-input'), 'leo_3');
    await press(screen.getByTestId('pseudo-save'));
    await waitFor(() => expect(useToastStore.getState().current?.tone).toBe('error'));
    expect(screen.getByTestId('pseudo-save').props.accessibilityState?.busy).toBeFalsy();
    expect(useAccountStore.getState().username).toBe('leo');
  });
});

describe('notifications', () => {
  it('says they are blocked when the phone blocks them, even if turned on in Fil', async () => {
    seed();
    useProfileStore.getState().updateNotifications({ enabled: true });
    const notifications = jest.requireMock('expo-notifications') as { getPermissionsAsync: jest.Mock };
    notifications.getPermissionsAsync.mockResolvedValue({ status: 'denied' });
    renderRouter('./app', { initialUrl: '/settings/notifications' });
    expect(await screen.findByText('Blocked by your phone')).toBeTruthy();
    expect(screen.queryByText('Reminders are on')).toBeNull();
  });
});
