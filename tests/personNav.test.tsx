/**
 * The person page, pressed in every direction: each button, in every order,
 * back each time, then a long random walk over everything pressable. After
 * each step the page must be back, intact, with nothing logged as an error.
 */
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { msg, engagedThread } from '@/domain/testing/fixtures';
import { deleteAllData } from '@/state/actions';
import { useDatesStore } from '@/state/datesStore';
import { useIntroStore } from '@/state/introStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(() => Promise.resolve({ ok: false, reason: 'cancelled', message: '' })),
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));

jest.setTimeout(240_000);

const OUTPUTS: Record<string, unknown> = {
  replies: { replies: [{ style: 'safe', text: 'Grave, samedi ?', why: 'simple' }, { style: 'playful', text: 'Seulement si tu perds', why: 'taquin' }, { style: 'bold', text: 'Samedi 15h', why: 'concret' }], tip: 'Reste léger' },
  ask: { answer: 'Bonne question.', suggestions: ['Et ensuite ?'], remember: [] },
  dateIdeas: { timingAdvice: 'Cette semaine', ideas: [{ title: 'Bloc', type: 'sport', why: 'Elle grimpe', where: 'Salle', when: 'Samedi' }], askMessage: 'Bloc samedi ?', confirmMessage: 'Top !', prepTips: ['Arrive tôt'] },
};

/** Every console error or warning is a bug until proven otherwise. */
const logged: string[] = [];
const IGNORED = [/not wrapped in act/, /configured linking in multiple places/];

let personId = '';

function seed(): void {
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
  const people = usePeopleStore.getState();
  personId = people.addPerson({ name: 'Camille', source: 'hinge' });
  people.addMessages(personId, [...engagedThread(), msg('them', 3, 'On se fait une salle de bloc ?')].map((m) => ({ ...m, source: 'screenshot' as const })));
  people.addMemories(personId, Array.from({ length: 8 }, (_, i) => ({ text: `Souvenir ${i}`, category: 'interests' as const, important: i === 0 })));
  useDatesStore.getState().addDate({ personId, at: new Date(Date.now() + 3 * 86_400_000).toISOString(), activity: 'Escalade', place: 'Arkose', notes: '' });
}

/** The page's own data, to check nothing changed by just looking around. */
const snapshot = () => {
  const p = usePeopleStore.getState().people.find((x) => x.id === personId)!;
  return { name: p.name, messages: p.messages.length, memories: p.memories.length, archived: p.archived, channel: p.channel, stagePin: p.stagePin, dates: useDatesStore.getState().dates.length };
};

async function settle(ms = 50): Promise<void> {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

/** Leaves the screen on top with its own back/close button, and checks the person page is back. */
async function backFrom(screenId: string): Promise<void> {
  const top = screen.getByTestId(screenId);
  await act(async () => {
    fireEvent.press(within(top).getByTestId('nav-back'));
  });
  await waitFor(() => expect(screen.queryByTestId(screenId)).toBeNull());
  expect(screen.getByTestId('screen-person')).toBeTruthy();
}

async function press(el: Parameters<typeof fireEvent.press>[0]): Promise<void> {
  await act(async () => {
    fireEvent.press(el);
  });
  await settle();
}

/** Opens a screen from the person page and comes back. */
const opens = (label: string, findButton: () => Promise<Parameters<typeof fireEvent.press>[0]>, screenId: string) => ({
  label,
  run: async () => {
    await press(await findButton());
    expect(await screen.findByTestId(screenId)).toBeTruthy();
    await settle(300); // let anything it starts (an AI call) run, then leave mid-way or after
    await backFrom(screenId);
  },
});

const tab = async (name: RegExp) => press(await screen.findByText(name));
const closeSheet = async () => press(screen.getAllByLabelText('Close').slice(-1)[0]!);

const MAIN = [
  opens('Répondre', () => screen.findByTestId('qa-reply'), 'screen-reply'),
  opens('Importer', () => screen.findByTestId('qa-import'), 'screen-import'),
  opens('Planifier', () => screen.findByTestId('qa-date'), 'screen-plan-date'),
  opens('Demander à Fil', () => screen.findByTestId('qa-ask'), 'screen-ask'),
];

const EVERYTHING = [
  ...MAIN,
  opens('Modifier (crayon)', () => screen.findByTestId('person-edit'), 'screen-edit-person'),
  opens('Conversation (aperçu)', () => screen.findByTestId('qa-conversation'), 'screen-conversation'),
  opens('Conversation (compteur)', () => screen.findByLabelText(/^\d+ messages$/), 'screen-conversation'),
  opens('Signaux (pouls)', async () => {
    await tab(/^Reading$/);
    return screen.findByTestId('pulse-card');
  }, 'screen-signals'),
  opens('Date à venir', () => screen.findByLabelText('Open date briefing'), 'screen-date'),
  opens('Tous les souvenirs', async () => {
    await tab(/^Memories/);
    return screen.findByText('See all');
  }, 'screen-memories'),
  opens('Toute l’histoire', async () => {
    await tab(/^Story$/);
    return screen.findByText('Full story');
  }, 'screen-timeline'),
  opens('Notes', async () => {
    await tab(/^Story$/);
    return screen.findByText('Notes');
  }, 'screen-edit-person'),
  {
    label: 'Conseil de Fil (bouton)',
    run: async () => {
      const before = new Set(['screen-reply', 'screen-plan-date', 'screen-date', 'screen-import'].filter((id) => screen.queryByTestId(id)));
      await press(await screen.findByTestId('next-move-cta'));
      const opened = await waitFor(() => {
        const id = ['screen-reply', 'screen-plan-date', 'screen-date', 'screen-import'].find((s) => !before.has(s) && screen.queryByTestId(s));
        if (!id) throw new Error('nothing opened');
        return id;
      });
      await settle(300);
      await backFrom(opened);
    },
  },
  { label: 'Onglet Analyse', run: () => tab(/^Reading$/) },
  { label: 'Onglet Souvenirs', run: () => tab(/^Memories/) },
  { label: 'Onglet Histoire', run: () => tab(/^Story$/) },
  { label: 'Compteur souvenirs', run: async () => press(await screen.findByLabelText(/^\d+ memories$/)) },
  { label: 'Photo (annulée)', run: async () => press(await screen.findByTestId('person-photo')) },
  {
    label: 'Ajouter un souvenir puis fermer',
    run: async () => {
      await tab(/^Memories/);
      await press(await screen.findByTestId('memory-add'));
      expect(await screen.findByTestId('memory-text')).toBeTruthy();
      await closeSheet();
      await waitFor(() => expect(screen.queryByTestId('memory-text')).toBeNull());
    },
  },
  {
    label: 'Menu … puis fermer',
    run: async () => {
      await press(await screen.findByTestId('person-menu'));
      expect(await screen.findByTestId('person-delete')).toBeTruthy();
      await closeSheet();
      await waitFor(() => expect(screen.queryByTestId('person-delete')).toBeNull());
    },
  },
  {
    label: 'Menu … > Conversation déplacée > fermer',
    run: async () => {
      await press(await screen.findByTestId('person-menu'));
      await press(await screen.findByText('Moved the conversation'));
      expect(await screen.findByText('WhatsApp')).toBeTruthy();
      await closeSheet();
      await waitFor(() => expect(screen.queryByText('WhatsApp')).toBeNull());
    },
  },
  {
    label: 'Menu … > Étape > fermer',
    run: async () => {
      await press(await screen.findByTestId('person-menu'));
      await press(await screen.findByText('Set stage manually'));
      expect(await screen.findByText('Automatic')).toBeTruthy();
      await closeSheet();
      await waitFor(() => expect(screen.queryByText('Automatic')).toBeNull());
    },
  },
  opens('Menu … > Modifier', async () => {
    await press(await screen.findByTestId('person-menu'));
    return screen.findByText('Edit profile');
  }, 'screen-edit-person'),
];

/** All orders of a list. */
function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  return items.flatMap((x, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [x, ...rest]));
}

/** A small seeded random generator, so a failing walk can be replayed. */
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

beforeEach(async () => {
  logged.length = 0;
  await deleteAllData();
  seed();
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

describe('the person page, pressed in every direction', () => {
  it('opens and leaves the four main buttons in all 24 orders', async () => {
    renderRouter('./app', { initialUrl: `/person/${personId}` });
    await screen.findByTestId('screen-person');
    const before = snapshot();
    const orders = permutations(MAIN);
    expect(orders).toHaveLength(24);
    for (const order of orders) {
      for (const step of order) {
        try {
          await step.run();
        } catch (e) {
          throw new Error(`order ${order.map((s) => s.label).join(' → ')}, at "${step.label}": ${(e as Error).message}`);
        }
      }
    }
    expect(snapshot()).toEqual(before);
    expect(logged).toEqual([]);
  });

  it('works the same for someone just added (nothing yet) and for someone archived', async () => {
    const fresh = usePeopleStore.getState().addPerson({ name: 'Inès', source: 'tinder' });
    const view = renderRouter('./app', { initialUrl: `/person/${fresh}` });
    await screen.findByTestId('start-card');
    const steps = [
      ...MAIN,
      opens('Commencer : conversation', () => screen.findByTestId('qa-conversation'), 'screen-conversation'),
      { label: 'Commencer : photo', run: async () => press(await screen.findByTestId('start-photo')) },
      {
        label: 'Commencer : souvenir puis fermer',
        run: async () => {
          await press(await screen.findByTestId('start-memory'));
          expect(await screen.findByTestId('memory-text')).toBeTruthy();
          await closeSheet();
          await waitFor(() => expect(screen.queryByTestId('memory-text')).toBeNull());
        },
      },
    ];
    for (const order of [steps, [...steps].reverse()]) for (const step of order) await step.run();
    expect(usePeopleStore.getState().people.find((p) => p.id === fresh)).toMatchObject({ messages: [], memories: [] });
    view.unmount();

    usePeopleStore.getState().setArchived(personId, true);
    renderRouter('./app', { initialUrl: `/person/${personId}` });
    await screen.findByTestId('screen-person');
    for (const step of EVERYTHING) await step.run();
    expect(usePeopleStore.getState().people.find((p) => p.id === personId)?.archived).toBe(true);
    expect(logged).toEqual([]);
  });

  it('survives a long random walk over everything pressable', async () => {
    renderRouter('./app', { initialUrl: `/person/${personId}` });
    await screen.findByTestId('screen-person');
    const before = snapshot();
    const next = rng(42);
    const path: string[] = [];
    // Every action at least once, then random ones.
    const steps = [...EVERYTHING, ...Array.from({ length: 70 }, () => EVERYTHING[Math.floor(next() * EVERYTHING.length)]!)];
    for (const step of steps) {
      path.push(step.label);
      try {
        await step.run();
      } catch (e) {
        throw new Error(`after: ${path.slice(-6).join(' → ')}: ${(e as Error).message}`);
      }
      expect(screen.getByTestId('screen-person')).toBeTruthy();
    }
    expect(snapshot()).toEqual(before);
    expect(logged).toEqual([]);
  });
});
