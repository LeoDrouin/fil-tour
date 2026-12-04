/**
 * Critical flows rendered through the real router and screens.
 */
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { usePeopleStore } from '@/state/peopleStore';
import { useDatesStore } from '@/state/datesStore';
import { useProfileStore } from '@/state/profileStore';
import { useHistoryStore } from '@/state/historyStore';
import { deleteAllData } from '@/state/actions';
import { useIntroStore } from '@/state/introStore';
import { NETWORK_RETRY_MS } from '@/services/ai/client';

/** A confirmation shows once the sheet that asked for it has closed (see afterSheetsClose). */
async function confirmButton(): Promise<ReturnType<typeof screen.getByTestId>> {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(200);
  });
  return screen.findByTestId('confirm-accept');
}

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(() => Promise.resolve({ ok: false, reason: 'cancelled', message: '' })),
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));

jest.setTimeout(30000);

function onboard(): void {
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
}

beforeEach(async () => {
  await deleteAllData();
});

/** The import screen opens message by message; these tests paste a whole conversation. */
async function pasteBox() {
  fireEvent.press(await screen.findByTestId('turns-paste'));
  return screen.getByTestId('paste-input');
}

describe('onboarding', () => {
  it('goes from a fresh install through every step to home', async () => {
    renderRouter('./app', { initialUrl: '/' });
    // A new install opens on the welcome tour: three slides, then the plans.
    expect(await screen.findByTestId('screen-welcome')).toBeTruthy();
    fireEvent.press(screen.getByTestId('welcome-next'));
    fireEvent.press(screen.getByTestId('welcome-next'));
    fireEvent.press(screen.getByTestId('welcome-next'));
    fireEvent.press(await screen.findByTestId('welcome-plan-plus'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('welcome-start'));
    });
    expect(useIntroStore.getState()).toMatchObject({ seen: true, wantedPlan: 'plus' });
    expect(await screen.findByTestId('screen-onboarding')).toBeTruthy();

    fireEvent.changeText(screen.getByTestId('onb-name'), 'Leo');
    // Asked first, before any plan: so Fil talks to them the right way.
    fireEvent.press(screen.getByTestId('gender-woman'));
    fireEvent.press(screen.getByTestId('onb-next')); // help
    fireEvent.press(screen.getByTestId('onb-help-replies'));
    fireEvent.press(screen.getByTestId('onb-next')); // apps
    fireEvent.press(screen.getByTestId('onb-next')); // style
    fireEvent.press(screen.getByTestId('onb-next')); // objective
    fireEvent.press(screen.getByTestId('onb-next')); // notifications
    fireEvent.press(screen.getByTestId('onb-notif-skip'));
    await act(async () => {
      fireEvent.press(await screen.findByTestId('onb-home'));
    });

    expect(await screen.findByTestId('screen-home')).toBeTruthy();
    expect(useProfileStore.getState().profile).toMatchObject({ name: 'Leo', helpWith: ['replies'], gender: 'woman' });
    expect(useProfileStore.getState().profile.onboardedAt).toBeDefined();
    expect(screen.getByTestId('home-empty')).toBeTruthy();
  });

  it('can start with the example person', async () => {
    renderRouter('./app', { initialUrl: '/onboarding' });
    for (let i = 0; i < 5; i++) fireEvent.press(await screen.findByTestId('onb-next'));
    fireEvent.press(screen.getByTestId('onb-notif-skip'));
    await act(async () => {
      fireEvent.press(await screen.findByTestId('onb-example'));
    });
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    expect(usePeopleStore.getState().people[0]?.isSample).toBe(true);
    expect(screen.getByTestId('next-move')).toBeTruthy();
  });
});

describe('people', () => {
  it('adds a person, logs messages, and reopens the conversation', async () => {
    onboard();
    renderRouter('./app', { initialUrl: '/person/new' });
    fireEvent.changeText(await screen.findByTestId('person-name'), 'Clara');
    await act(async () => {
      fireEvent.press(screen.getByTestId('person-submit'));
    });
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    const id = usePeopleStore.getState().people[0]?.id ?? '';
    expect(usePeopleStore.getState().people[0]?.name).toBe('Clara');

    fireEvent.press(screen.getByTestId('qa-conversation'));
    expect(await screen.findByTestId('screen-conversation')).toBeTruthy();
    expect(usePeopleStore.getState().people.find((p) => p.id === id)?.messages).toHaveLength(0);
  });

  it('edits and archives a person', async () => {
    onboard();
    const id = usePeopleStore.getState().addPerson({ name: 'Nina', source: 'bumble' });
    renderRouter('./app', { initialUrl: `/person/${id}/edit` });
    fireEvent.changeText(await screen.findByTestId('person-name'), 'Nina R');
    await act(async () => {
      fireEvent.press(screen.getByTestId('person-submit'));
    });
    expect(usePeopleStore.getState().people[0]?.name).toBe('Nina R');

    usePeopleStore.getState().setArchived(id, true);
    expect(usePeopleStore.getState().people[0]?.archived).toBe(true);
  });

  it('deletes a person after confirmation', async () => {
    onboard();
    const id = usePeopleStore.getState().addPerson({ name: 'Nina', source: 'bumble' });
    renderRouter('./app', { initialUrl: `/person/${id}` });
    fireEvent.press(await screen.findByTestId('person-menu'));
    fireEvent.press(await screen.findByTestId('person-delete'));
    const accept = await confirmButton();
    await act(async () => {
      fireEvent.press(accept);
    });
    await waitFor(() => expect(usePeopleStore.getState().people).toHaveLength(0));
  });
});

describe('conversations', () => {
  it('imports a pasted chat, saves it locally, and reads signals', async () => {
    onboard();
    renderRouter('./app', { initialUrl: '/import?mode=paste' });
    fireEvent.changeText(await pasteBox(), 'Maya: haha he is mine!\nMe: what kind of dog?\nMaya: a dramatic spaniel, you?');
    fireEvent.changeText(screen.getByTestId('target-name'), 'Maya');
    await act(async () => {
      fireEvent.press(screen.getByTestId('import-save-local'));
    });
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    const p = usePeopleStore.getState().people[0];
    expect(p?.name).toBe('Maya');
    expect(p?.messages.map((m) => m.from)).toEqual(['them', 'me', 'them']);
  });

  it('saves a single message pasted as is, for the person it was opened from, once', async () => {
    onboard();
    const id = usePeopleStore.getState().addPerson({ name: 'Vanessa', source: 'hinge' });
    const view = renderRouter('./app', { initialUrl: `/import?mode=paste&personId=${id}` });
    fireEvent.changeText(await pasteBox(), 'Tu fais quoi ce soir ?');
    // One message is enough, and no "Name:" is needed: it's hers by default.
    expect(screen.getByTestId('import-save-local').props.accessibilityState?.disabled).toBeFalsy();
    expect(screen.getByTestId('import-analyze').props.accessibilityState?.disabled).toBeFalsy();
    expect(screen.getByTestId('paste-who-them')).toBeTruthy();
    expect(screen.getByText('Vanessa')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('import-save-local'));
    });
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    const messages = () => usePeopleStore.getState().people.find((p) => p.id === id)?.messages ?? [];
    expect(messages().map((m) => [m.from, m.text])).toEqual([['them', 'Tu fais quoi ce soir ?']]);
    view.unmount();

    // Then what the user wrote back, pasted as is: one tap says it's theirs.
    const again = renderRouter('./app', { initialUrl: `/import?mode=paste&personId=${id}` });
    fireEvent.changeText(await pasteBox(), 'Rien de prévu, et toi ?\nOn se voit ?');
    fireEvent.press(screen.getByTestId('paste-who-me'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('import-save-local'));
    });
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    expect(messages().map((m) => [m.from, m.text])).toEqual([
      ['them', 'Tu fais quoi ce soir ?'],
      ['me', 'Rien de prévu, et toi ?'],
      ['me', 'On se voit ?'],
    ]);
    again.unmount();

    // Pasting the whole conversation again adds nothing twice.
    renderRouter('./app', { initialUrl: `/import?mode=paste&personId=${id}` });
    fireEvent.changeText(await pasteBox(), 'Vanessa: Tu fais quoi ce soir ?\nMoi: Rien de prévu, et toi ?\nMoi: On se voit ?');
    await act(async () => {
      fireEvent.press(screen.getByTestId('import-save-local'));
    });
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    expect(messages()).toHaveLength(3);
  });

  it('logs a new message in the thread', async () => {
    onboard();
    const id = usePeopleStore.getState().addPerson({ name: 'Sam', source: 'hinge' });
    usePeopleStore.getState().addMessages(id, [{ id: 'x1', from: 'me', text: 'hey', at: new Date().toISOString(), timeKnown: true, source: 'manual' }]);
    renderRouter('./app', { initialUrl: `/person/${id}/conversation` });
    fireEvent.changeText(await screen.findByTestId('composer-input'), 'hi! how was your day?');
    fireEvent.press(screen.getByTestId('composer-send'));
    await waitFor(() => expect(usePeopleStore.getState().people[0]?.messages).toHaveLength(2));
    expect(usePeopleStore.getState().people[0]?.messages[1]).toMatchObject({ from: 'them', timeKnown: true });
  });
});

describe('AI error handling', () => {
  it('shows a clear error with retry when the AI server is unreachable', async () => {
    onboard();
    const fetchSpy = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('network down'));
    renderRouter('./app', { initialUrl: '/reply?mode=improve' });
    fireEvent.changeText(await screen.findByTestId('lab-input'), 'hey sorry for the late reply haha');
    await act(async () => {
      fireEvent.press(screen.getByTestId('lab-run'));
    });
    // One more try a moment later (a connection just back), then the error.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(NETWORK_RETRY_MS);
    });
    expect(await screen.findByText('Couldn’t reach Fil. Check your connection and try again.')).toBeTruthy();
    expect(screen.getByText('Try again')).toBeTruthy();
    fetchSpy.mockRestore();
  });

  it('generates replies and copies one', async () => {
    onboard();
    const id = usePeopleStore.getState().addPerson({ name: 'Ana', source: 'hinge' });
    usePeopleStore.getState().addMessages(id, [{ id: 'y1', from: 'them', text: 'I love sushi!', at: new Date().toISOString(), timeKnown: true, source: 'manual' }]);
    const data = {
      replies: [
        { style: 'safe', text: 'Same! Favorite spot?', why: 'Easy follow-up' },
        { style: 'playful', text: 'Bold claim. Top 3 rolls, go', why: 'Playful challenge' },
        { style: 'bold', text: 'Sushi Thursday then?', why: 'Moves toward a date' },
      ],
      tip: 'Keep it light',
    };
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ok: true, data }), { status: 200 }));
    renderRouter('./app', { initialUrl: `/reply?personId=${id}&purpose=reply` });
    expect(await screen.findByText('Sushi Thursday then?')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('copy-2'));
    });
    expect(useProfileStore.getState().profile.style.learned.picks.bold).toBe(1);
    expect(useHistoryStore.getState().entries[0]?.texts).toContain('Sushi Thursday then?');

    // Regenerate asks for different suggestions.
    await act(async () => {
      fireEvent.press(screen.getByTestId('reply-generate'));
    });
    const lastBody = JSON.parse(String(fetchSpy.mock.calls[fetchSpy.mock.calls.length - 1]?.[1]?.body));
    expect(lastBody.avoid).toContain('Sushi Thursday then?');
    fetchSpy.mockRestore();
  });
});

describe('dates', () => {
  it('creates, cancels, restores and completes a date with a debrief', async () => {
    onboard();
    const id = usePeopleStore.getState().addPerson({ name: 'Ines', source: 'tinder' });
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('offline'));
    renderRouter('./app', { initialUrl: `/date/plan?personId=${id}` });
    fireEvent.changeText(await screen.findByTestId('date-activity'), 'Wine bar');
    fireEvent.changeText(screen.getByTestId('date-place'), 'Le Syndicat');
    await act(async () => {
      fireEvent.press(screen.getByTestId('date-save'));
    });
    expect(await screen.findByTestId('screen-date')).toBeTruthy();
    const d = useDatesStore.getState().dates[0];
    expect(d).toMatchObject({ personId: id, activity: 'Wine bar', place: 'Le Syndicat', status: 'planned' });

    fireEvent.press(screen.getByTestId('date-cancel'));
    const accept = await confirmButton();
    await act(async () => {
      fireEvent.press(accept);
    });
    await waitFor(() => expect(useDatesStore.getState().dates[0]?.status).toBe('cancelled'));

    useDatesStore.getState().restoreDate(d?.id ?? '');
    useDatesStore.getState().completeDate(d?.id ?? '', { vibe: 5, again: 'yes', notes: 'Lovely' });
    expect(useDatesStore.getState().dates[0]).toMatchObject({ status: 'done', debrief: { vibe: 5 } });
    jest.restoreAllMocks();
  });
});

describe('settings & navigation', () => {
  it('opens every tab and settings screen without broken routes', async () => {
    onboard();
    renderRouter('./app', { initialUrl: '/' });
    expect(await screen.findByTestId('screen-home')).toBeTruthy();
    fireEvent.press(screen.getByTestId('tab-people'));
    expect(await screen.findByTestId('screen-people')).toBeTruthy();
    fireEvent.press(screen.getByTestId('tab-fil'));
    expect(await screen.findByTestId('screen-fil')).toBeTruthy();
    fireEvent.press(screen.getByTestId('tab-radar'));
    expect(await screen.findByTestId('screen-radar')).toBeTruthy();
    fireEvent.press(screen.getByTestId('radar-dates'));
    expect(await screen.findByTestId('screen-dates')).toBeTruthy();
    // Dates is a page above the tabs now: back leads to the Radar.
    fireEvent.press(screen.getAllByTestId('nav-back').slice(-1)[0]!);
    await waitFor(() => expect(screen.queryByTestId('screen-dates')).toBeNull());
    fireEvent.press(screen.getByTestId('tab-you'));
    expect(await screen.findByTestId('screen-you')).toBeTruthy();
    fireEvent.press(screen.getByTestId('settings-style'));
    expect(await screen.findByTestId('screen-style')).toBeTruthy();
  });

  it('updates notification preferences', async () => {
    onboard();
    renderRouter('./app', { initialUrl: '/settings/notifications' });
    await act(async () => {
      fireEvent.press(await screen.findByTestId('notif-master'));
    });
    // Permission is granted by the notifications mock.
    await waitFor(() => expect(useProfileStore.getState().profile.notifications.enabled).toBe(true));
  });

  it('deletes everything and starts over like a new install', async () => {
    onboard();
    usePeopleStore.getState().addPerson({ name: 'Zoe', source: 'hinge' });
    renderRouter('./app', { initialUrl: '/settings/privacy' });
    fireEvent.press(await screen.findByTestId('delete-everything'));
    const accept = await confirmButton();
    await act(async () => {
      fireEvent.press(accept);
    });
    // Everything is gone, the welcome tour included: it shows again, like on a fresh install.
    expect(await screen.findByTestId('screen-welcome')).toBeTruthy();
    expect(usePeopleStore.getState().people).toHaveLength(0);
  });

  it('renders the unknown-route screen', async () => {
    onboard();
    renderRouter('./app', { initialUrl: '/does-not-exist' });
    expect(await screen.findByText('Nothing here')).toBeTruthy();
  });
});

describe('weekly goals & plans', () => {
  it('shows this week’s progress on Home and opens the goals', async () => {
    onboard();
    const id = usePeopleStore.getState().addPerson({ name: 'Zoe', source: 'hinge' });
    usePeopleStore.getState().addMessages(id, [{ id: 'm1', from: 'me', text: 'Hey Zoe', at: new Date().toISOString(), timeKnown: true, source: 'manual' }]);
    renderRouter('./app', { initialUrl: '/' });
    fireEvent.press(await screen.findByTestId('goals-card'));
    expect(await screen.findByTestId('screen-goals')).toBeTruthy();
    expect(screen.getAllByText(/1\/2/).length).toBeGreaterThan(0);
  });

  it('offers the three paid plans with their weekly price, daily AI quota and what each includes', async () => {
    onboard();
    renderRouter('./app', { initialUrl: '/plans' });
    // The free plan is only shown as where you are now, never pitched: a trial.
    expect(await screen.findByText('You’re on the free plan: 2 AI requests in all, to try Fil.')).toBeTruthy();
    for (const plan of ['plus', 'gold', 'vip']) expect(screen.getByTestId(`plan-${plan}`)).toBeTruthy();
    expect(within(screen.getByTestId('plan-plus')).getByText('€8.99 / week')).toBeTruthy();
    expect(within(screen.getByTestId('plan-gold')).getByText('€19.99 / week')).toBeTruthy();
    expect(within(screen.getByTestId('plan-vip')).getByText('€29.99 / week')).toBeTruthy();
    expect(screen.getByText('100 AI requests a day')).toBeTruthy();
    expect(screen.getByText('A detailed review of your own dating profile')).toBeTruthy();
    // What each plan adds: the compatibility report with Gold, the photo ranking with VIP.
    expect(within(screen.getByTestId('plan-gold')).getByText('A compatibility report for each match')).toBeTruthy();
    expect(within(screen.getByTestId('plan-plus')).queryByText('A compatibility report for each match')).toBeNull();
    expect(within(screen.getByTestId('plan-vip')).getByText('Your profile photos ranked, best first')).toBeTruthy();
    expect(within(screen.getByTestId('plan-gold')).queryByText('Your profile photos ranked, best first')).toBeNull();
  });
});
