/**
 * Every screen, opened with people added by hand (not the example person),
 * and the main buttons on the person, chat and People screens.
 */
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { DeviceEventEmitter, Platform } from 'react-native';
import { router } from 'expo-router';
import type { Message } from '@/domain/types';
import { celebrationSettings } from '@/features/goals/Celebration';
import { pickAvatar } from '@/services/images';
import { deleteAllData } from '@/state/actions';
import { useDatesStore } from '@/state/datesStore';
import { useHistoryStore } from '@/state/historyStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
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

const mockShare = jest.fn((_message: string) => Promise.resolve(true));
jest.mock('@/services/share', () => ({ shareText: (message: string) => mockShare(message) }));
const mockCalendar = jest.fn((_event: unknown) => Promise.resolve('saved'));
jest.mock('@/services/calendar', () => ({ addToCalendar: (event: unknown) => mockCalendar(event) }));

jest.setTimeout(60000);

const MIN = 60_000;

function thread(lines: [Message['from'], number, string][]): Message[] {
  const now = Date.now();
  return lines.map(([from, minutesAgo, text], i) => ({ id: `t${i}`, from, text, at: new Date(now - minutesAgo * MIN).toISOString(), timeKnown: true, source: 'manual' }));
}

interface Ids {
  empty: string;
  short: string;
  full: string;
  dateId: string;
}

function seed(): Ids {
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
  const people = usePeopleStore.getState();
  const empty = people.addPerson({ name: 'Clara', source: 'tinder' });
  const short = people.addPerson({ name: 'Sam', source: 'bumble', notes: 'Rencontrée à une soirée' });
  people.addMessages(short, thread([
    ['me', 300, 'Salut Sam !'],
    ['them', 200, 'Hey, ça va ?'],
    ['me', 100, 'Très bien et toi ?'],
  ]));
  const full = people.addPerson({ name: 'Inès', source: 'hinge' });
  people.addMessages(full, thread([
    ['me', 3000, 'Ton profil dit escalade, tu grimpes où ?'],
    ['them', 2900, 'Surtout en salle, mais je rêve de Fontainebleau ! Et toi ?'],
    ['me', 2800, 'Pareil, débutant motivé'],
    ['them', 2700, 'Haha on pourrait y aller ensemble un jour 😄'],
    ['me', 1500, 'Avec plaisir, tu es libre quand ?'],
    ['them', 1400, 'Ce week-end peut-être ? Tu préfères samedi ou dimanche ?'],
    ['me', 600, 'Samedi c’est parfait'],
    ['them', 30, 'Top ! On se dit 14h ?'],
  ]));
  people.addMemories(full, [{ text: 'Fait de l’escalade en salle', category: 'interests', important: true, source: 'user' }]);
  const dateId = useDatesStore.getState().addDate({ personId: full, at: new Date(Date.now() + 2 * 24 * 60 * MIN).toISOString(), activity: 'Escalade', place: 'Fontainebleau', notes: '' });
  return { empty, short, full, dateId };
}

let ids: Ids;

beforeEach(async () => {
  await deleteAllData();
  ids = seed();
});

describe('every screen opens with hand-added people', () => {
  const global: [string, string][] = [
    ['/', 'screen-home'],
    ['/people', 'screen-people'],
    ['/fil', 'screen-fil'],
    ['/radar', 'screen-radar'],
    ['/dates', 'screen-dates'],
    ['/decode', 'screen-decode'],
    ['/photos', 'screen-photos'],
    ['/practice', 'screen-practice-setup'],
    ['/wrapped', 'screen-wrapped'],
    ['/you', 'screen-you'],
    ['/brief', 'screen-brief'],
    ['/insights', 'screen-insights'],
    ['/goals', 'screen-goals'],
    ['/history', 'screen-history'],
    ['/plans', 'screen-plans'],
    ['/account', 'screen-account'],
    ['/ask', 'screen-ask'],
    ['/openers', 'screen-openers'],
    ['/import', 'screen-import'],
    ['/person/new', 'screen-new-person'],
    ['/settings/notifications', 'screen-notifications'],
    ['/settings/privacy', 'screen-privacy'],
    ['/settings/style', 'screen-style'],
    ['/profile-review', 'screen-profile-review'],
    ['/invite', 'screen-invite'],
    ['/polls', 'screen-polls'],
    ['/poll/new', 'screen-poll-new'],
    ['/vote/abc', 'screen-vote'],
    ['/bio', 'screen-bio'],
    ['/keyboard', 'screen-keyboard'],
  ];
  it.each(global)('%s', async (url, testID) => {
    renderRouter('./app', { initialUrl: url });
    expect(await screen.findByTestId(testID)).toBeTruthy();
  });

  const perPerson: [string, string][] = [
    ['', 'screen-person'],
    ['/conversation', 'screen-conversation'],
    ['/edit', 'screen-edit-person'],
    ['/signals', 'screen-signals'],
    ['/timeline', 'screen-timeline'],
    ['/memories', 'screen-memories'],
    ['/radar', 'screen-person-radar'],
    ['/friendzone', 'screen-friendzone'],
    ['/compatibility', 'screen-compatibility'],
  ];
  for (const who of ['empty', 'short', 'full'] as const) {
    it.each(perPerson)(`${who} person: /person/[id]%s`, async (suffix, testID) => {
      renderRouter('./app', { initialUrl: `/person/${ids[who]}${suffix}` });
      expect(await screen.findByTestId(testID)).toBeTruthy();
      expect(screen.queryByText('Person not found')).toBeNull();
    });
    it(`${who} person: reply, plan date and import with them`, async () => {
      for (const [url, testID] of [
        [`/reply?personId=${ids[who]}&purpose=reply`, 'screen-reply'],
        [`/date/plan?personId=${ids[who]}`, 'screen-plan-date'],
        [`/import?personId=${ids[who]}&mode=paste`, 'screen-import'],
      ] as const) {
        const view = renderRouter('./app', { initialUrl: url });
        expect(await screen.findByTestId(testID)).toBeTruthy();
        view.unmount();
      }
    });
  }

  it('/date/[id]', async () => {
    renderRouter('./app', { initialUrl: `/date/${ids.dateId}` });
    expect(await screen.findByTestId('screen-date')).toBeTruthy();
  });

  it('/date/live/[id]', async () => {
    renderRouter('./app', { initialUrl: `/date/live/${ids.dateId}` });
    expect(await screen.findByTestId('screen-date-live')).toBeTruthy();
    expect(screen.getByTestId('live-start')).toBeTruthy();
  });
});

describe('person page buttons', () => {
  const actions: [string, string][] = [
    ['qa-reply', 'screen-reply'],
    ['qa-import', 'screen-import'],
    ['qa-date', 'screen-plan-date'],
    ['qa-conversation', 'screen-conversation'],
    ['pulse-card', 'screen-signals'],
  ];
  it.each(actions)('%s opens %s', async (button, testID) => {
    renderRouter('./app', { initialUrl: `/person/${ids.full}` });
    fireEvent.press(await screen.findByTestId(button));
    expect(await screen.findByTestId(testID)).toBeTruthy();
  });

  it('the advice button does something for each person', async () => {
    for (const who of ['empty', 'short', 'full'] as const) {
      const view = renderRouter('./app', { initialUrl: `/person/${ids[who]}` });
      await screen.findByTestId('screen-person');
      const cta = screen.queryByTestId('next-move-cta');
      if (cta) {
        await act(async () => {
          fireEvent.press(cta);
        });
        expect(screen.queryByTestId('screen-person')).toBeNull();
      }
      view.unmount();
    }
  });

  it('shows the upcoming date and opens it', async () => {
    renderRouter('./app', { initialUrl: `/person/${ids.full}` });
    fireEvent.press(await screen.findByLabelText('Open date briefing'));
    expect(await screen.findByTestId('screen-date')).toBeTruthy();
  });

  it('switches tabs: memories (add) and story (full story, notes)', async () => {
    renderRouter('./app', { initialUrl: `/person/${ids.full}` });
    await screen.findByTestId('screen-person');
    fireEvent.press(screen.getByLabelText('Memories · 1'));
    expect(await screen.findByText('Fait de l’escalade en salle')).toBeTruthy();
    fireEvent.press(screen.getByTestId('memory-add'));
    expect(await screen.findByTestId('memory-text')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Story'));
    fireEvent.press(await screen.findByLabelText('Full story'));
    expect(await screen.findByTestId('screen-timeline')).toBeTruthy();
  });

  it('notes card opens the edit screen', async () => {
    renderRouter('./app', { initialUrl: `/person/${ids.short}` });
    await screen.findByTestId('screen-person');
    fireEvent.press(screen.getByLabelText('Story'));
    // A screen reader hears the notes themselves, not only "Notes".
    fireEvent.press(await screen.findByLabelText('Notes: Rencontrée à une soirée'));
    expect(await screen.findByTestId('screen-edit-person')).toBeTruthy();
  });

  it('someone just added gets the start card: chat, photo, memory', async () => {
    renderRouter('./app', { initialUrl: `/person/${ids.empty}` });
    expect(await screen.findByTestId('start-card')).toBeTruthy();
    fireEvent.press(screen.getByTestId('start-memory'));
    expect(await screen.findByTestId('memory-text')).toBeTruthy();
    fireEvent.press(screen.getByTestId('qa-conversation'));
    expect(await screen.findByTestId('screen-conversation')).toBeTruthy();
  });

  it('tapping the photo sets a new one', async () => {
    jest.mocked(pickAvatar).mockResolvedValueOnce('file:///avatars/new.jpg');
    renderRouter('./app', { initialUrl: `/person/${ids.empty}` });
    const button = await screen.findByTestId('person-photo');
    // A screen reader hears whether there's a photo yet.
    expect(button.props.accessibilityLabel).toMatch(/^Add a photo of /);
    await act(async () => {
      fireEvent.press(button);
    });
    expect(usePeopleStore.getState().people.find((p) => p.id === ids.empty)?.photoUri).toBe('file:///avatars/new.jpg');
    expect(screen.getByTestId('person-photo').props.accessibilityLabel).toMatch(/^Change .*’s photo$/);
  });

  it('says so when the photos can’t be opened', async () => {
    jest.mocked(pickAvatar).mockRejectedValueOnce(new Error('No access to photos'));
    renderRouter('./app', { initialUrl: `/person/${ids.empty}` });
    await act(async () => {
      fireEvent.press(await screen.findByTestId('person-photo'));
    });
    expect(await screen.findByText('No access to photos')).toBeTruthy();
  });

  it('the pencil opens the profile editor', async () => {
    renderRouter('./app', { initialUrl: `/person/${ids.full}` });
    fireEvent.press(await screen.findByTestId('person-edit'));
    expect(await screen.findByTestId('screen-edit-person')).toBeTruthy();
  });
});

describe('chat buttons', () => {
  it('switches who sent it and logs the message', async () => {
    renderRouter('./app', { initialUrl: `/person/${ids.short}/conversation` });
    fireEvent.press(await screen.findByTestId('composer-who'));
    fireEvent.changeText(screen.getByTestId('composer-input'), 'Et ton week-end ?');
    fireEvent.press(screen.getByTestId('composer-send'));
    const last = usePeopleStore.getState().people.find((p) => p.id === ids.short)?.messages.at(-1);
    expect(last).toMatchObject({ text: 'Et ton week-end ?' });
  });

  it('opens Write with Fil and Import from the chat', async () => {
    for (const [label, testID] of [
      ['Write with Fil', 'screen-reply'],
      ['Import', 'screen-import'],
    ] as const) {
      const view = renderRouter('./app', { initialUrl: `/person/${ids.full}/conversation` });
      fireEvent.press(await screen.findByLabelText(label));
      expect(await screen.findByTestId(testID)).toBeTruthy();
      view.unmount();
    }
  });
});

describe('People tab', () => {
  it('filters with the tiles and opens a person', async () => {
    renderRouter('./app', { initialUrl: '/people' });
    await screen.findByTestId('screen-people');
    for (const name of ['Clara', 'Sam', 'Inès']) expect(screen.getByTestId(`person-row-${name}`)).toBeTruthy();

    fireEvent.press(screen.getByTestId('people-tile-turn'));
    expect(screen.getByTestId('person-row-Inès')).toBeTruthy();
    expect(screen.queryByTestId('person-row-Sam')).toBeNull();
    fireEvent.press(screen.getByTestId('people-tile-turn'));
    expect(screen.getByTestId('person-row-Sam')).toBeTruthy();

    fireEvent.press(screen.getByTestId('person-row-Clara'));
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
  });

  it('a card tells a screen reader what Fil suggests doing next', async () => {
    renderRouter('./app', { initialUrl: '/people' });
    const card = await screen.findByTestId('person-row-Inès');
    expect(card.props.accessibilityLabel).toMatch(/^Inès, .*\. Top ! On se dit 14h \? Next: \S/);
  });

  it('adds a person by hand with the new form', async () => {
    renderRouter('./app', { initialUrl: '/person/new' });
    fireEvent.changeText(await screen.findByTestId('person-name'), 'Jade');
    fireEvent.press(screen.getByTestId('person-source-instagram'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('person-submit'));
    });
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    expect(usePeopleStore.getState().people.find((p) => p.name === 'Jade')).toMatchObject({ source: 'instagram', messages: [] });
  });

  it('refuses to add a person without a name', async () => {
    renderRouter('./app', { initialUrl: '/person/new' });
    await screen.findByTestId('person-name');
    await act(async () => {
      fireEvent.press(screen.getByTestId('person-submit'));
    });
    expect(screen.getByText('Add a name (or a nickname only you understand)')).toBeTruthy();
    expect(usePeopleStore.getState().people).toHaveLength(3);
  });
});

describe('tab bar', () => {
  it('reaches every tab', async () => {
    renderRouter('./app', { initialUrl: '/' });
    await screen.findByTestId('screen-home');
    for (const [tab, testID] of [
      ['tab-people', 'screen-people'],
      ['tab-fil', 'screen-fil'],
      ['tab-radar', 'screen-radar'],
      ['tab-you', 'screen-you'],
      ['tab-home', 'screen-home'],
    ] as const) {
      fireEvent.press(screen.getByTestId(tab));
      expect(await screen.findByTestId(testID)).toBeTruthy();
    }
  });
});

describe('date screens', () => {
  it('plans a date with a quick pick, another person and the chosen time', async () => {
    renderRouter('./app', { initialUrl: `/date/plan?personId=${ids.full}` });
    await screen.findByTestId('screen-plan-date');
    fireEvent.press(screen.getByLabelText('Sam'));
    fireEvent.press(screen.getByLabelText('Drinks'));
    fireEvent.press(screen.getByLabelText('Afternoon'));
    fireEvent.press(screen.getByLabelText('16:00'));
    fireEvent.changeText(screen.getByTestId('date-place'), 'Le Petit Bar');
    await act(async () => {
      fireEvent.press(screen.getByTestId('date-save'));
    });
    expect(await screen.findByTestId('screen-date')).toBeTruthy();
    const d = useDatesStore.getState().dates.find((x) => x.personId === ids.short);
    expect(d).toMatchObject({ activity: 'Drinks', place: 'Le Petit Bar', status: 'planned' });
    expect(new Date(d?.at ?? '').getHours()).toBe(16);
  });

  it('opens and closes Fil’s ideas panel', async () => {
    renderRouter('./app', { initialUrl: `/date/plan?personId=${ids.full}` });
    fireEvent.press(await screen.findByTestId('date-ideas-open'));
    expect(screen.getByTestId('date-ideas')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Hide Fil’s ideas'));
    expect(screen.queryByTestId('date-ideas')).toBeNull();
  });

  it.each([
    ['Confirm', 'screen-confirm-date'],
    ['Edit', 'screen-plan-date'],
  ])('the %s tile on an upcoming date opens %s', async (label, testID) => {
    renderRouter('./app', { initialUrl: `/date/${ids.dateId}` });
    fireEvent.press(await screen.findByLabelText(label));
    expect(await screen.findByTestId(testID)).toBeTruthy();
  });

  it('cancels from the tile, then debriefs once it happened', async () => {
    renderRouter('./app', { initialUrl: `/date/${ids.dateId}` });
    fireEvent.press(await screen.findByTestId('date-cancel'));
    const accept = await confirmButton();
    await act(async () => {
      fireEvent.press(accept);
    });
    expect(useDatesStore.getState().dates[0]?.status).toBe('cancelled');
    fireEvent.press(await screen.findByLabelText('Restore this date'));
    expect(useDatesStore.getState().dates[0]?.status).toBe('planned');

    fireEvent.press(screen.getByLabelText('It already happened'));
    await act(async () => {
      fireEvent.press(await screen.findByTestId('debrief-save'));
    });
    // No AI server here: its one more try (a connection just back) runs out first.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(NETWORK_RETRY_MS);
    });
    expect(useDatesStore.getState().dates[0]?.status).toBe('done');
    expect(await screen.findByTestId('followup-run')).toBeTruthy();
  });
});

describe('Dates tab', () => {
  it('shows the next date as a ticket and opens it', async () => {
    renderRouter('./app', { initialUrl: '/dates' });
    expect(await screen.findByText('Next date')).toBeTruthy();
    fireEvent.press(screen.getByTestId('date-card-Inès'));
    expect(await screen.findByTestId('screen-date')).toBeTruthy();
  });

  it('lists past dates and opens them', async () => {
    const past = useDatesStore.getState().addDate({ personId: ids.short, at: new Date(Date.now() - 5 * 24 * 60 * MIN).toISOString(), activity: 'Coffee', place: '', notes: '' });
    useDatesStore.getState().completeDate(past, { vibe: 4, again: 'yes', notes: '' });
    renderRouter('./app', { initialUrl: '/dates' });
    expect(screen.queryByTestId('date-card-Sam')).toBeNull();
    fireEvent.press(await screen.findByTestId('dates-past-toggle'));
    fireEvent.press(await screen.findByTestId('date-card-Sam'));
    expect(await screen.findByTestId('screen-date')).toBeTruthy();
  });
});

describe('confirm a date', () => {
  it('shows three ready messages built from the date, and copies one', async () => {
    renderRouter('./app', { initialUrl: `/date/confirm?dateId=${ids.dateId}` });
    expect(await screen.findByTestId('screen-confirm-date')).toBeTruthy();
    expect(screen.getByText(/Hey Inès! Still on for .* at Fontainebleau\?/)).toBeTruthy();
    expect(screen.getByText(/Still good for escalade at Fontainebleau\?/)).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('copy-0'));
    });
    expect(useProfileStore.getState().profile.style.learned.picks.safe).toBeGreaterThan(0);
  });

  it('goes to reminders, and to Fil for a custom message', async () => {
    for (const [button, testID] of [
      ['confirm-reminders', 'screen-notifications'],
      ['confirm-custom', 'screen-reply'],
    ] as const) {
      const view = renderRouter('./app', { initialUrl: `/date/confirm?dateId=${ids.dateId}` });
      fireEvent.press(await screen.findByTestId(button));
      expect(await screen.findByTestId(testID)).toBeTruthy();
      view.unmount();
    }
  });
});

describe('reminders page', () => {
  it('turns reminders on from the big button, then off again', async () => {
    renderRouter('./app', { initialUrl: '/settings/notifications' });
    await act(async () => {
      fireEvent.press(await screen.findByTestId('notif-master'));
    });
    expect(useProfileStore.getState().profile.notifications.enabled).toBe(true);
    expect(await screen.findByText('Reminders are on')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('notif-master'));
    });
    expect(useProfileStore.getState().profile.notifications.enabled).toBe(false);
  });

  it('switches one kind of notification and the brief time', async () => {
    useProfileStore.getState().updateNotifications({ enabled: true });
    renderRouter('./app', { initialUrl: '/settings/notifications' });
    fireEvent.press(await screen.findByLabelText('Cooling alerts'));
    expect(useProfileStore.getState().profile.notifications.coolingAlerts).toBe(false);
    fireEvent.press(screen.getByLabelText('18:00'));
    expect(useProfileStore.getState().profile.notifications.briefHour).toBe(18);
  });
});

describe('style page', () => {
  it('updates the live preview when the tone, length and emoji change', async () => {
    renderRouter('./app', { initialUrl: '/settings/style' });
    await screen.findByTestId('screen-style');
    fireEvent.press(screen.getByTestId('tone-bold'));
    fireEvent.press(screen.getByTestId('length-short'));
    fireEvent.press(screen.getByTestId('emoji-light'));
    expect(useProfileStore.getState().profile.style).toMatchObject({ tone: 'bold', length: 'short', emoji: 'light' });
    expect(screen.getByText(/^Great\. Yours\?.*😊$/)).toBeTruthy();
    fireEvent.press(screen.getByTestId('goal-casual'));
    expect(useProfileStore.getState().profile.objective).toBe('casual');
  });
});

describe('goals, tiers and celebrations', () => {
  afterEach(() => {
    celebrationSettings.enabled = false;
  });

  it('shows the tier reached, today’s mini-goals and the week’s goals, never the tiers ahead', async () => {
    renderRouter('./app', { initialUrl: '/goals' });
    expect(await screen.findByTestId('screen-goals')).toBeTruthy();
    // There is always a tier (the week starts at bronze); how far the seed gets depends on the weekday.
    const order = ['Bronze', 'Silver', 'Gold', 'Diamond'];
    const shown = order.findIndex((name) => screen.queryByText(`${name} tier`));
    expect(shown).toBeGreaterThanOrEqual(0);
    expect(screen.getByText(/XP this week/)).toBeTruthy();
    expect(screen.getByTestId('daily-message')).toBeTruthy();
    expect(screen.getByTestId('goal-date')).toBeTruthy();
    // The tiers ahead stay a mystery: no names, no thresholds.
    for (const hidden of [...order.slice(shown + 1), /(100|180|260)/]) expect(screen.queryByText(hidden)).toBeNull();
  });

  it('shows the tier on Home and on the You tab, both opening the goals', async () => {
    for (const [url, button] of [
      ['/', 'goals-card'],
      ['/you', 'you-tier'],
    ] as const) {
      const view = renderRouter('./app', { initialUrl: url });
      fireEvent.press(await screen.findByTestId(button));
      expect(await screen.findByTestId('screen-goals')).toBeTruthy();
      view.unmount();
    }
  });

  it('celebrates a goal the moment it is met, once', async () => {
    celebrationSettings.enabled = true;
    renderRouter('./app', { initialUrl: `/person/${ids.full}` });
    await screen.findByTestId('screen-person');
    // Nothing to celebrate for what was already done before.
    expect(screen.queryByTestId('celebration')).toBeNull();

    // Asking Fil for the first time today meets a daily goal.
    await act(async () => {
      useHistoryStore.getState().log({ kind: 'reply', title: 'Reply · Inès', personId: ids.full, texts: ['Hey!'] });
    });
    expect(await screen.findByTestId('celebration')).toBeTruthy();
    expect(screen.getByText('Well done!')).toBeTruthy();
    expect(screen.getByText(/Daily goal · Ask Fil/)).toBeTruthy();
    expect(screen.getByText('+10 XP')).toBeTruthy();

    // Depending on the day the test runs, that point can also unlock a tier: it's celebrated right after.
    for (let i = 0; i < 3 && screen.queryByTestId('celebration-continue'); i++) fireEvent.press(screen.getByTestId('celebration-continue'));
    await waitFor(() => expect(screen.queryByTestId('celebration')).toBeNull());

    // Asking again the same day doesn't celebrate the same goal twice.
    await act(async () => {
      useHistoryStore.getState().log({ kind: 'reply', title: 'Reply · Sam', personId: ids.short, texts: ['Yo'] });
    });
    expect(screen.queryByTestId('celebration')).toBeNull();
  });

  it('never pops up while typing: it waits for the keyboard to close', async () => {
    celebrationSettings.enabled = true;
    renderRouter('./app', { initialUrl: `/person/${ids.full}` });
    await screen.findByTestId('screen-person');
    const keyboard = { endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 300 }, duration: 0, easing: 'keyboard' };
    // iPhone announces the keyboard before it moves, Android once it's there.
    const [shown, hidden] = Platform.OS === 'ios' ? ['keyboardWillShow', 'keyboardWillHide'] : ['keyboardDidShow', 'keyboardDidHide'];
    act(() => {
      DeviceEventEmitter.emit(shown, keyboard);
    });
    await act(async () => {
      useHistoryStore.getState().log({ kind: 'reply', title: 'Reply · Inès', personId: ids.full, texts: ['Hey!'] });
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1000);
    });
    expect(screen.queryByTestId('celebration')).toBeNull();
    act(() => {
      DeviceEventEmitter.emit(hidden, keyboard);
    });
    expect(await screen.findByTestId('celebration')).toBeTruthy();
  });

  it('waits for a screen just opened to settle (its field may open the keyboard)', async () => {
    celebrationSettings.enabled = true;
    renderRouter('./app', { initialUrl: `/person/${ids.full}` });
    await screen.findByTestId('screen-person');
    await act(async () => {
      useHistoryStore.getState().log({ kind: 'reply', title: 'Reply · Inès', personId: ids.full, texts: ['Hey!'] });
      router.push('/person/new');
    });
    await screen.findByTestId('screen-new-person');
    expect(screen.queryByTestId('celebration')).toBeNull();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(700);
    });
    expect(await screen.findByTestId('celebration')).toBeTruthy();
  });

  // Reading what Fil said (a decoded message, a practice chat) isn't cut by a popup: it waits for the way out.
  it.each(['/decode', '/practice', '/reply', '/ask', '/photos', 'a person’s friendzone read', 'a compatibility report'])('waits until the user leaves %s', async (page) => {
    const url = page.startsWith('/') ? page : `/person/${ids.full}/${page.includes('friendzone') ? 'friendzone' : 'compatibility'}`;
    celebrationSettings.enabled = true;
    renderRouter('./app', { initialUrl: '/radar' });
    await screen.findByTestId('screen-radar');
    await act(async () => {
      router.push(url as never);
    });
    await act(async () => {
      useHistoryStore.getState().log({ kind: 'reply', title: 'Reply · Inès', personId: ids.full, texts: ['Hey!'] });
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1500);
    });
    expect(screen.queryByTestId('celebration')).toBeNull();
    await act(async () => {
      router.back();
    });
    await screen.findByTestId('screen-radar');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(700);
    });
    expect(await screen.findByTestId('celebration')).toBeTruthy();
  });
});

describe('a date, across every screen', () => {
  it('shows up everywhere once planned, and leaves cleanly when cancelled', async () => {
    // Plan it from Sam's page.
    let view = renderRouter('./app', { initialUrl: `/person/${ids.short}` });
    fireEvent.press(await screen.findByTestId('qa-date'));
    fireEvent.press(await screen.findByLabelText('Drinks'));
    fireEvent.changeText(screen.getByTestId('date-place'), 'Le Petit Bar');
    await act(async () => {
      fireEvent.press(screen.getByTestId('date-save'));
    });
    expect(await screen.findByTestId('screen-date')).toBeTruthy();
    const date = useDatesStore.getState().dates.find((d) => d.personId === ids.short);
    expect(date).toBeTruthy();
    view.unmount();

    // Sam's page: the upcoming date card and the "date planned" stage.
    view = renderRouter('./app', { initialUrl: `/person/${ids.short}` });
    expect(await screen.findByLabelText('Open date briefing')).toBeTruthy();
    expect(screen.getAllByText('Date planned').length).toBeGreaterThan(0);
    view.unmount();

    // The Dates tab lists it among the upcoming ones.
    view = renderRouter('./app', { initialUrl: '/dates' });
    expect(await screen.findByTestId('date-card-Sam')).toBeTruthy();
    view.unmount();

    // The People tab files Sam under dates.
    view = renderRouter('./app', { initialUrl: '/people' });
    fireEvent.press(await screen.findByTestId('people-tile-dates'));
    expect(screen.getByTestId('person-row-Sam')).toBeTruthy();
    view.unmount();

    // Cancelled: gone from Sam's page and from the upcoming list, kept in the folded past.
    await act(async () => {
      useDatesStore.getState().cancelDate(date?.id ?? '');
    });
    view = renderRouter('./app', { initialUrl: `/person/${ids.short}` });
    await screen.findByTestId('screen-person');
    expect(screen.queryByLabelText('Open date briefing')).toBeNull();
    expect(screen.queryByText('Date planned')).toBeNull();
    view.unmount();

    renderRouter('./app', { initialUrl: '/dates' });
    await screen.findByTestId('screen-dates');
    expect(screen.queryByTestId('date-card-Sam')).toBeNull();
    fireEvent.press(screen.getByTestId('dates-past-toggle'));
    expect(await screen.findByTestId('date-card-Sam')).toBeTruthy();
  });
});

describe('planning a date never lands in the past', () => {
  it('moves "today" to a time still ahead and refuses a time already gone', async () => {
    renderRouter('./app', { initialUrl: `/date/plan?personId=${ids.full}` });
    await screen.findByTestId('screen-plan-date');
    fireEvent.press(screen.getByLabelText('Today'));
    // Whatever time it is, the chosen time is now in the future (or tomorrow if the day is over).
    await act(async () => {
      fireEvent.press(screen.getByTestId('date-save'));
    });
    const d = useDatesStore.getState().dates.find((x) => x.personId === ids.full && x.id !== ids.dateId);
    expect(new Date(d?.at ?? 0).getTime()).toBeGreaterThan(Date.now());
  });
});

describe('date safety and calendar', () => {
  it('tells a friend with a ready message, then turns on the check-in reminder', async () => {
    renderRouter('./app', { initialUrl: `/date/${ids.dateId}` });
    await act(async () => {
      fireEvent.press(await screen.findByTestId('safety-share'));
    });
    expect(mockShare.mock.calls.at(-1)?.[0]).toMatch(/I have a date with Inès .* at Fontainebleau/);
    const d = useDatesStore.getState().dates.find((x) => x.id === ids.dateId);
    expect(d?.safety).toMatchObject({ checkIn: true });
    expect(d?.safety?.sharedAt).toBeTruthy();
    expect(await screen.findByText('A friend knows where you’ll be')).toBeTruthy();
  });

  it('adds the date to the phone calendar and remembers it', async () => {
    renderRouter('./app', { initialUrl: `/date/${ids.dateId}` });
    await act(async () => {
      fireEvent.press(await screen.findByTestId('date-calendar'));
    });
    expect(mockCalendar.mock.calls.at(-1)?.[0]).toMatchObject({ title: 'Date with Inès', location: 'Fontainebleau' });
    expect(useDatesStore.getState().dates.find((x) => x.id === ids.dateId)?.calendarAt).toBeTruthy();
    expect(await screen.findByText('In your calendar')).toBeTruthy();
  });
});

describe('badges and challenges', () => {
  it('opens from the goals page and shows challenges and badges', async () => {
    renderRouter('./app', { initialUrl: '/goals' });
    fireEvent.press(await screen.findByTestId('goals-badges'));
    expect(await screen.findByTestId('screen-badges')).toBeTruthy();
    expect(screen.getByTestId('challenge-month_dates')).toBeTruthy();
    // Seeded data: three people added this month with messages from me.
    expect(screen.getByTestId('badge-first_chat')).toBeTruthy();
    expect(screen.getAllByText('???')).toHaveLength(2);
  });

  it('is reachable from the You tab', async () => {
    renderRouter('./app', { initialUrl: '/you' });
    fireEvent.press(await screen.findByTestId('you-badges'));
    expect(await screen.findByTestId('screen-badges')).toBeTruthy();
  });

  it('offers to import a WhatsApp export in paste mode', async () => {
    renderRouter('./app', { initialUrl: '/import?mode=paste' });
    // Writing opens message by message; the export is one tap away, and says so.
    fireEvent.press(await screen.findByText('Paste a whole conversation or a WhatsApp export'));
    expect(await screen.findByTestId('paste-file')).toBeTruthy();
  });
});

describe('celebrations after a bulk load', () => {
  afterEach(() => {
    celebrationSettings.enabled = false;
  });

  it('stays quiet when many achievements land at once, like a restored backup', async () => {
    celebrationSettings.enabled = true;
    renderRouter('./app', { initialUrl: '/people' });
    await screen.findByTestId('screen-people');
    await act(async () => {
      // A restore brings years of history at once: lots of memories, dates done, AI history.
      const id = usePeopleStore.getState().addPerson({ name: 'Old', source: 'hinge' });
      usePeopleStore.getState().addMemories(id, Array.from({ length: 12 }, (_, i) => ({ text: `old fact ${i}`, category: 'other' as const, important: false, source: 'user' as const })));
      for (let i = 0; i < 5; i++) useHistoryStore.getState().log({ kind: 'reply', title: 'x', personId: id, texts: ['y'] });
    });
    expect(screen.queryByTestId('celebration')).toBeNull();
  });
});
