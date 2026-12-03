/**
 * The Dates part, pressed in every direction: from the Radar tab, every date (next,
 * coming up, to debrief, past, cancelled), every button inside a date, in
 * order, in reverse and on a long random walk. After each step the screen
 * is back, nothing changed, nothing stacked twice, nothing logged as an error.
 * Then the full life of a date, end to end.
 */
import { Linking, Platform } from 'react-native';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { msg, engagedThread } from '@/domain/testing/fixtures';
import { addToCalendar } from '@/services/calendar';
import { shareText } from '@/services/share';
import { deleteAllData } from '@/state/actions';
import { useDatesStore } from '@/state/datesStore';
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
jest.mock('@/services/calendar', () => ({ addToCalendar: jest.fn(() => Promise.resolve('canceled')) }));
jest.mock('@/services/share', () => ({ shareText: jest.fn(() => Promise.resolve(false)) }));

jest.setTimeout(300_000);

const reply = (style: string, text: string) => ({ style, text, why: 'parce que' });
const OUTPUTS: Record<string, unknown> = {
  replies: { replies: [reply('safe', 'Grave'), reply('playful', 'Haha'), reply('bold', 'Samedi')], tip: 'Reste léger' },
  dateIdeas: { timingAdvice: 'Cette semaine', ideas: [{ title: 'Bloc', type: 'sport', why: 'Elle grimpe', where: 'Salle', when: 'Samedi' }], askMessage: 'Bloc samedi ?', confirmMessage: 'Top !', prepTips: ['Arrive tôt'] },
  debrief: { read: 'Ça s’est bien passé.', nextMove: { headline: 'Relance demain', why: 'Bon feeling' }, followUps: [reply('safe', 'Merci pour hier'), reply('playful', 'Revanche ?'), reply('bold', 'On remet ça')] },
};

const logged: string[] = [];
const IGNORED = [/not wrapped in act/, /configured linking in multiple places/];
const DAY = 86_400_000;
const ids: Record<string, string> = {};

function seed(): void {
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
  const people = usePeopleStore.getState();
  const add = (name: string) => people.addPerson({ name, source: 'hinge' });
  ids.camille = add('Camille');
  people.addMessages(ids.camille, [...engagedThread(), msg('them', 3, 'On se voit quand ?')].map((m) => ({ ...m, source: 'screenshot' as const })));
  ids.jordan = add('Jordan');
  ids.sam = add('Sam');
  ids.lou = add('Lou');
  const dates = useDatesStore.getState();
  ids.next = dates.addDate({ personId: ids.camille, at: new Date(Date.now() + 2 * DAY).toISOString(), activity: 'Escalade', place: 'Arkose', notes: 'Prendre des chaussons' });
  ids.later = dates.addDate({ personId: ids.jordan, at: new Date(Date.now() + 5 * DAY).toISOString(), activity: '', place: '', notes: '' });
  ids.awaiting = dates.addDate({ personId: ids.sam, at: new Date(Date.now() - DAY).toISOString(), activity: 'Verre', place: 'Le Perchoir', notes: '' });
  ids.done = dates.addDate({ personId: ids.lou, at: new Date(Date.now() - 10 * DAY).toISOString(), activity: 'Ciné', place: 'MK2', notes: '' });
  dates.completeDate(ids.done, { vibe: 5, again: 'yes', notes: 'Super soirée' });
  ids.cancelled = dates.addDate({ personId: ids.jordan, at: new Date(Date.now() - 3 * DAY).toISOString(), activity: 'Dîner', place: '', notes: '' });
  dates.cancelDate(ids.cancelled);
}

const snapshot = () => ({
  dates: useDatesStore.getState().dates.map((d) => [d.id, d.status, d.at, d.activity, d.place, !!d.debrief, !!d.calendarAt, !!d.safety?.sharedAt]),
  people: usePeopleStore.getState().people.map((p) => [p.name, p.messages.length]),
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

async function backFrom(screenId: string, count = screen.queryAllByTestId(screenId).length): Promise<void> {
  await press(within(top(screenId)).getByTestId('nav-back'));
  await waitFor(() => expect(screen.queryAllByTestId(screenId)).toHaveLength(count - 1));
}

async function atDates(): Promise<void> {
  await waitFor(() => expect(screen.getAllByTestId('screen-dates')).toHaveLength(1));
  expect(screen.queryByTestId('screen-date')).toBeNull();
}

/** Opens a date from the Dates tab, runs something inside it, then back to the tab. */
const inDate = (label: string, find: () => Promise<Parameters<typeof fireEvent.press>[0]>, inside: () => Promise<void> = async () => undefined) => ({
  label,
  run: async () => {
    await press(await find());
    await screen.findByTestId('screen-date');
    await inside();
    await backFrom('screen-date');
    await atDates();
  },
});

/** Inside a date: opens a screen and comes back to the date. */
const fromDate = (testID: string, screenId: string) => async () => {
  await press(within(top('screen-date')).getByTestId(testID));
  expect(await screen.findByTestId(screenId)).toBeTruthy();
  await settle(200);
  await backFrom(screenId);
  expect(top('screen-date')).toBeTruthy();
};

const card = (name: string, nth = 0) => async () => (await screen.findAllByTestId(`date-card-${name}`))[nth]!;
const showPast = async () => {
  if (!screen.queryAllByTestId(/^date-card-(Lou|Jordan)$/).some((el) => within(el).queryByText(/Cancelled|Annulé|Done|Passé/i))) await press(screen.getByTestId('dates-past-toggle'));
};

const STEPS = [
  {
    label: 'Planifier (+)',
    run: async () => {
      await press(screen.getByTestId('dates-add'));
      await screen.findByTestId('screen-plan-date');
      await backFrom('screen-plan-date');
      await atDates();
    },
  },
  inDate('Prochain date', card('Camille')),
  inDate('Prochain date > Confirmer', card('Camille'), fromDate('date-confirm', 'screen-confirm-date')),
  inDate('Prochain date > Modifier', card('Camille'), fromDate('date-edit', 'screen-plan-date')),
  inDate('Prochain date > Itinéraire', card('Camille'), async () => {
    await press(within(top('screen-date')).getByTestId('date-directions'));
  }),
  inDate('Prochain date > Annuler puis non', card('Camille'), async () => {
    await press(within(top('screen-date')).getByTestId('date-cancel'));
    await screen.findByText('Cancel this date?');
    // The way out says what it does: "Keep the date", not a second "Cancel".
    await press(screen.getByText('Keep the date'));
  }),
  inDate('Prochain date > Calendrier (refusé)', card('Camille'), async () => {
    await press(within(top('screen-date')).getByTestId('date-calendar'));
  }),
  inDate('Prochain date > Rappels', card('Camille'), async () => {
    await press(within(top('screen-date')).getByLabelText(/^Reminders\./));
    await screen.findByTestId('screen-notifications');
    await backFrom('screen-notifications');
  }),
  inDate('Prochain date > Préparer avec Fil', card('Camille'), async () => {
    await press(within(top('screen-date')).getByTestId('date-prep'));
    await settle(300);
  }),
  inDate('Prochain date > Prévenir un proche (annulé)', card('Camille'), async () => {
    await press(within(top('screen-date')).getByTestId('safety-share'));
  }),
  inDate('Prochain date > C’est déjà fait puis fermer', card('Camille'), async () => {
    await press(within(top('screen-date')).getByText('It already happened'));
    expect(await screen.findByTestId('debrief-save')).toBeTruthy();
    await press(screen.getAllByLabelText('Close').slice(-1)[0]!);
    await waitFor(() => expect(screen.queryByTestId('debrief-save')).toBeNull());
  }),
  inDate('Date suivant (sans lieu)', card('Jordan'), async () => {
    expect(within(top('screen-date')).getByTestId('date-directions').props.accessibilityState?.disabled).toBe(true);
  }),
  inDate('Date à débriefer > ouvrir puis fermer', card('Sam'), async () => {
    await press(within(top('screen-date')).getByTestId('debrief-open'));
    expect(await screen.findByTestId('debrief-save')).toBeTruthy();
    await press(screen.getAllByLabelText('Close').slice(-1)[0]!);
    await waitFor(() => expect(screen.queryByTestId('debrief-save')).toBeNull());
  }),
  {
    label: 'Passés > date fait > relances',
    run: async () => {
      await showPast();
      await press(await card('Lou')());
      await screen.findByTestId('screen-date');
      await press(within(top('screen-date')).getByTestId('followup-run'));
      await settle(300);
      await backFrom('screen-date');
      await atDates();
    },
  },
  {
    label: 'Passés > date annulé',
    run: async () => {
      await showPast();
      const cards = await screen.findAllByTestId('date-card-Jordan');
      await press(cards[cards.length - 1]!);
      await screen.findByTestId('screen-date');
      expect(within(top('screen-date')).getByText('Restore this date')).toBeTruthy();
      await backFrom('screen-date');
      await atDates();
    },
  },
  { label: 'Plier / déplier les passés', run: async () => press(screen.getByTestId('dates-past-toggle')) },
  {
    label: 'Retour au Radar puis Dates',
    run: async () => {
      await press(within(top('screen-dates')).getByTestId('nav-back'));
      await screen.findByTestId('screen-radar');
      await waitFor(() => expect(screen.queryAllByTestId('screen-dates')).toHaveLength(0));
      await press(screen.getByTestId('radar-dates'));
      await atDates();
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
  jest.mocked(addToCalendar).mockClear();
  jest.mocked(shareText).mockClear();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  jest.spyOn(global, 'fetch').mockImplementation(async (_url, init) => {
    const task = JSON.parse(String(init?.body ?? '{}')).task as string;
    return new Response(JSON.stringify(OUTPUTS[task] ? { ok: true, data: OUTPUTS[task] } : { ok: false, error: { code: 'upstream', message: 'x', retryable: true } }), { status: 200 });
  });
  for (const level of ['error', 'warn'] as const) {
    jest.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      const text = args.map(String).join(' ');
      if (!IGNORED.some((r) => r.test(text))) logged.push(`${level}: ${text.slice(0, 300)}`);
    });
  }
});
afterEach(() => jest.restoreAllMocks());

describe('Dates, pressed in every direction', () => {
  it('opens and leaves everything once, then in reverse order, without changing anything', async () => {
    seed();
    renderRouter('./app', { initialUrl: '/dates' });
    await atDates();
    const before = snapshot();
    await walk([...STEPS, ...[...STEPS].reverse()]);
    expect(snapshot()).toEqual(before);
    expect(Linking.openURL).toHaveBeenCalledWith(expect.stringContaining('Arkose'));
    expect(logged).toEqual([]);
  });

  it('survives a long random walk', async () => {
    seed();
    renderRouter('./app', { initialUrl: '/dates' });
    await atDates();
    const before = snapshot();
    const next = rng(11);
    await walk(Array.from({ length: 70 }, () => STEPS[Math.floor(next() * STEPS.length)]!));
    expect(snapshot()).toEqual(before);
    expect(logged).toEqual([]);
  });
});

describe('messages on modal screens', () => {
  it('shows a toast on a modal screen once: inside it on iPhone (a modal covers the app), from the app on Android', async () => {
    seed();
    renderRouter('./app', { initialUrl: '/date/plan' });
    const modal = await screen.findByTestId('screen-plan-date');
    await act(async () => {
      useToastStore.getState().show('That time has already passed', 'error');
    });
    if (Platform.OS === 'ios') {
      expect(within(modal).getByText('That time has already passed')).toBeTruthy();
      // The app's own one is there too, but behind the modal: only the modal's is seen.
    } else {
      // On Android a modal is a screen like the others: the app's toast shows over it, and only that one.
      expect(within(modal).queryByText('That time has already passed')).toBeNull();
      expect(screen.getAllByText('That time has already passed')).toHaveLength(1);
    }
  });
});

describe('the life of a date, end to end', () => {
  it('plan, edit, cancel, undo, debrief, follow-ups, delete: each step lands where it should', async () => {
    seed();
    renderRouter('./app', { initialUrl: '/dates' });
    await atDates();

    // Plan with Sam, in three days.
    await press(screen.getByTestId('dates-add'));
    await screen.findByTestId('screen-plan-date');
    await press(screen.getByLabelText('Sam'));
    fireEvent.changeText(screen.getByTestId('date-place'), 'Café Oberkampf');
    await press(screen.getByTestId('date-save'));
    const planned = useDatesStore.getState().dates.find((d) => d.place === 'Café Oberkampf')!;
    expect(planned).toMatchObject({ personId: ids.sam, status: 'planned' });
    await screen.findByTestId('screen-date');

    // Edit: back on the same date, changed.
    await press(within(top('screen-date')).getByTestId('date-edit'));
    await screen.findByTestId('screen-plan-date');
    fireEvent.changeText(screen.getByTestId('date-place'), 'Café Charlot');
    await press(screen.getByTestId('date-save'));
    await waitFor(() => expect(screen.queryByTestId('screen-plan-date')).toBeNull());
    expect(useDatesStore.getState().dates.find((d) => d.id === planned.id)?.place).toBe('Café Charlot');
    expect(screen.getAllByTestId('screen-date')).toHaveLength(1);

    // Cancel, then undo from the toast.
    await press(within(top('screen-date')).getByTestId('date-cancel'));
    await press(await screen.findByTestId('confirm-accept'));
    expect(useDatesStore.getState().dates.find((d) => d.id === planned.id)?.status).toBe('cancelled');
    await act(async () => useToastStore.getState().current?.action?.onPress());
    expect(useDatesStore.getState().dates.find((d) => d.id === planned.id)?.status).toBe('planned');

    // It happened: debrief, then Fil's follow-ups.
    await press(within(top('screen-date')).getByText('It already happened'));
    await press(await screen.findByTestId('debrief-save'));
    expect(useDatesStore.getState().dates.find((d) => d.id === planned.id)).toMatchObject({ status: 'done', debrief: { vibe: 4, again: 'yes' } });
    expect(await screen.findByText('Relance demain')).toBeTruthy();

    // Delete: straight back to the tab, never a "not found" page, and it's gone.
    await press(within(top('screen-date')).getByText('Delete date'));
    await press(await screen.findByTestId('confirm-accept'));
    await atDates();
    expect(screen.queryByText('Date not found')).toBeNull();
    expect(useDatesStore.getState().dates.find((d) => d.id === planned.id)).toBeUndefined();
    expect(logged).toEqual([]);
  });
});
