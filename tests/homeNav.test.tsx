/**
 * The home page, pressed in every direction: every card and tool, the tabs,
 * goals and badges, the daily brief, in every order and on a long random
 * walk. After each step home is back, intact, never stacked twice, with
 * nothing logged as an error. Then badges, challenges and celebrations.
 */
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { celebrationSettings } from '@/features/goals/Celebration';
import { msg, engagedThread, fadingThread } from '@/domain/testing/fixtures';
import { addSamplePerson, deleteAllData } from '@/state/actions';
import { useDatesStore } from '@/state/datesStore';
import { useIntroStore } from '@/state/introStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { useRewardsStore } from '@/state/rewardsStore';

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(() => Promise.resolve({ ok: false, reason: 'cancelled', message: '' })),
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));

jest.setTimeout(300_000);

const OUTPUTS: Record<string, unknown> = {
  replies: { replies: [{ style: 'safe', text: 'Grave, samedi ?', why: 'simple' }, { style: 'playful', text: 'Seulement si tu perds', why: 'taquin' }, { style: 'bold', text: 'Samedi 15h', why: 'concret' }], tip: 'Reste léger' },
  ask: { answer: 'Bonne question.', suggestions: [], remember: [] },
};

const logged: string[] = [];
const IGNORED = [/not wrapped in act/, /configured linking in multiple places/];

function onboard(): void {
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo', helpWith: ['replies'] });
  useProfileStore.getState().completeOnboarding();
}

function seed(): void {
  onboard();
  const people = usePeopleStore.getState();
  const camille = people.addPerson({ name: 'Camille', source: 'hinge' });
  people.addMessages(camille, [...engagedThread(), msg('them', 3, 'On se fait une salle de bloc ?')].map((m) => ({ ...m, source: 'screenshot' as const })));
  const jordan = people.addPerson({ name: 'Jordan', source: 'tinder' });
  people.addMessages(jordan, fadingThread().map((m) => ({ ...m, source: 'screenshot' as const })));
  useDatesStore.getState().addDate({ personId: camille, at: new Date(Date.now() + 2 * 86_400_000).toISOString(), activity: 'Escalade', place: 'Arkose', notes: '' });
}

const snapshot = () => ({
  people: usePeopleStore.getState().people.map((p) => [p.name, p.messages.length, p.memories.length, p.archived]),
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

/** Home is on screen, and only once (going back and forth never stacks it). */
async function atHome(): Promise<void> {
  await waitFor(() => expect(screen.getAllByTestId('screen-home')).toHaveLength(1));
}

async function backFrom(screenId: string): Promise<void> {
  await press(within(screen.getByTestId(screenId)).getByTestId('nav-back'));
  await waitFor(() => expect(screen.queryByTestId(screenId)).toBeNull());
  await atHome();
}

/** A stack screen opened from home, then left with its own back/close button. */
const opens = (label: string, find: () => Promise<Parameters<typeof fireEvent.press>[0]>, screenId: string) => ({
  label,
  run: async () => {
    await press(await find());
    expect(await screen.findByTestId(screenId)).toBeTruthy();
    await settle(300);
    await backFrom(screenId);
  },
});

/** A tab opened from home, then back with the Home tab. */
const tab = (label: string, find: () => Promise<Parameters<typeof fireEvent.press>[0]>, screenId: string) => ({
  label,
  run: async () => {
    await press(await find());
    expect(await screen.findByTestId(screenId)).toBeTruthy();
    await press(screen.getByTestId('tab-home'));
    await atHome();
  },
});

/** Goals, then something inside it, then all the way back home. */
const viaGoals = (label: string, testID: string, screenId: string) => ({
  label,
  run: async () => {
    await press(await screen.findByTestId('goals-card'));
    await screen.findByTestId('screen-goals');
    const target = screen.queryByTestId(testID);
    if (target && !target.props.accessibilityState?.disabled) {
      await press(target);
      expect(await screen.findByTestId(screenId)).toBeTruthy();
      await settle(200);
      // Back from where the goal led (a stack screen has its own back; a tab goes back with Home).
      const inner = within(screen.getByTestId(screenId)).queryByTestId('nav-back');
      if (inner) await press(inner);
      else await press(screen.getByTestId('tab-home'));
    }
    if (screen.queryByTestId('screen-goals')) await backFrom('screen-goals');
    await atHome();
    expect(screen.queryByTestId('screen-goals')).toBeNull();
  },
});

const STEPS = [
  opens('Objectifs (anneau)', () => screen.findByTestId('goals-card'), 'screen-goals'),
  opens('Analyses', () => screen.findByLabelText('Insights'), 'screen-insights'),
  opens('Prochain date', () => screen.findByTestId('next-date-card'), 'screen-date'),
  opens('Brief du jour', () => screen.findByText('Daily brief'), 'screen-brief'),
  opens('Personne qui attend', async () => (await screen.findAllByTestId(/^needs-/))[0]!, 'screen-person'),
  opens('Lire des captures', () => screen.findByTestId('capture-screenshot'), 'screen-import'),
  opens('Outil : coller', () => screen.findByTestId('tool-paste'), 'screen-import'),
  opens('Outil : répondre', () => screen.findByTestId('tool-reply'), 'screen-reply'),
  opens('Outil : améliorer', () => screen.findByTestId('tool-improve'), 'screen-reply'),
  opens('Outil : premiers messages', () => screen.findByTestId('tool-openers'), 'screen-openers'),
  opens('Outil : profil', () => screen.findByTestId('tool-profile'), 'screen-profile-review'),
  opens('Outil : date', () => screen.findByTestId('tool-date'), 'screen-plan-date'),
  tab('Fil (mascotte)', async () => screen.getAllByLabelText(/Fil/).find((el) => el.props.accessibilityRole === 'button' || el.props.onClick || el.props.onPress) ?? screen.getByTestId('tab-fil'), 'screen-fil'),
  tab('Onglet Personnes', () => screen.findByTestId('tab-people'), 'screen-people'),
  tab('Onglet Fil', () => screen.findByTestId('tab-fil'), 'screen-fil'),
  tab('Onglet Radar', () => screen.findByTestId('tab-radar'), 'screen-radar'),
  tab('Onglet Toi', () => screen.findByTestId('tab-you'), 'screen-you'),
  viaGoals('Objectifs > Médailles', 'goals-badges', 'screen-badges'),
  viaGoals('Objectifs > objectif du jour (message)', 'daily-message', 'screen-people'),
  viaGoals('Objectifs > objectif du jour (Fil)', 'daily-askFil', 'screen-fil'),
  viaGoals('Objectifs > objectif du jour (souvenir)', 'daily-memory', 'screen-people'),
  viaGoals('Objectifs > objectif de la semaine (conversations)', 'goal-conversations', 'screen-people'),
  viaGoals('Objectifs > objectif de la semaine (Fil)', 'goal-fil', 'screen-fil'),
  viaGoals('Objectifs > objectif de la semaine (date)', 'goal-date', 'screen-plan-date'),
];

function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

beforeEach(async () => {
  logged.length = 0;
  celebrationSettings.enabled = false;
  await deleteAllData();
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
afterEach(() => {
  celebrationSettings.enabled = false;
  jest.restoreAllMocks();
});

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

describe('the home page, pressed in every direction', () => {
  it('opens and leaves everything once, then in reverse order', async () => {
    seed();
    renderRouter('./app', { initialUrl: '/' });
    await atHome();
    const before = snapshot();
    await walk([...STEPS, ...[...STEPS].reverse()]);
    expect(snapshot()).toEqual(before);
    expect(logged).toEqual([]);
  });

  it('survives a long random walk', async () => {
    seed();
    renderRouter('./app', { initialUrl: '/' });
    await atHome();
    const before = snapshot();
    const next = rng(7);
    await walk(Array.from({ length: 90 }, () => STEPS[Math.floor(next() * STEPS.length)]!));
    expect(snapshot()).toEqual(before);
    expect(logged).toEqual([]);
  });

  it('works on a first visit with nobody yet', async () => {
    onboard();
    renderRouter('./app', { initialUrl: '/' });
    await atHome();
    expect(screen.getByTestId('home-empty')).toBeTruthy();
    expect(screen.queryByTestId('next-date-card')).toBeNull();
    // Everything that doesn't need someone works from an empty home too.
    await walk(STEPS.filter((s) => !['Prochain date', 'Personne qui attend', 'Brief du jour'].includes(s.label)));
    // "Explore with an example" opens the example person; then home has someone, so the button goes.
    await press(await screen.findByText('Explore with an example'));
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    await backFrom('screen-person');
    expect(screen.queryByTestId('home-empty')).toBeNull();
    // Asking for the example again (from People) never makes a second one.
    await press(screen.getByTestId('tab-people'));
    await act(async () => {
      addSamplePerson();
    });
    expect(usePeopleStore.getState().people.filter((p) => p.isSample)).toHaveLength(1);
    expect(logged).toEqual([]);
  });
});

describe('badges, challenges and celebrations', () => {
  it('celebrates the "add 3 people" challenge once, and shows it done in Badges', async () => {
    onboard();
    renderRouter('./app', { initialUrl: '/' });
    await atHome();
    await settle(100); // first look: whatever is already done is remembered quietly
    celebrationSettings.enabled = true;
    for (const name of ['Ana', 'Bea', 'Cleo']) {
      await act(async () => {
        usePeopleStore.getState().addPerson({ name, source: 'hinge' });
      });
    }
    expect(await screen.findByTestId('celebration')).toBeTruthy();
    expect(screen.getByText('Challenge complete!')).toBeTruthy();
    await press(screen.getByTestId('celebration-continue'));
    await waitFor(() => expect(screen.queryByTestId('celebration')).toBeNull());

    // A fourth person: no second party for the same challenge.
    await act(async () => {
      usePeopleStore.getState().addPerson({ name: 'Dana', source: 'hinge' });
    });
    await settle(200);
    expect(screen.queryByTestId('celebration')).toBeNull();

    await press(screen.getByTestId('goals-card'));
    await press(await screen.findByTestId('goals-badges'));
    const challenge = await screen.findByTestId('challenge-month_people');
    expect(within(challenge).getByText('3/3')).toBeTruthy();
    expect(logged).toEqual([]);
  });

  it('waits while the user looks at the plans (often right after "your trial is over"), then celebrates', async () => {
    onboard();
    renderRouter('./app', { initialUrl: '/' });
    await atHome();
    await settle(100);
    celebrationSettings.enabled = true;
    await act(async () => {
      router.push('/plans');
    });
    expect(await screen.findByTestId('screen-plans')).toBeTruthy();
    for (const name of ['Ana', 'Bea', 'Cleo']) {
      await act(async () => {
        usePeopleStore.getState().addPerson({ name, source: 'hinge' });
      });
    }
    await settle(1000);
    expect(screen.queryByTestId('celebration')).toBeNull();
    await act(async () => {
      router.back();
    });
    expect(await screen.findByTestId('celebration')).toBeTruthy();
    expect(screen.getByText('Challenge complete!')).toBeTruthy();
    expect(logged).toEqual([]);
  });

  it('keeps an earned badge after months of daily keys, and never celebrates it twice', () => {
    const rewards = useRewardsStore.getState();
    rewards.start(['b:first_chat', 'b:streak_2']);
    for (let d = 0; d < 300; d++) rewards.markSeen([`d:day${d}:message`, `d:day${d}:memory`, `w:wk${d}:fil`]);
    const seen = useRewardsStore.getState().seen;
    expect(seen).toContain('b:first_chat');
    expect(seen).toContain('b:streak_2');
    expect(seen.filter((k) => !k.startsWith('b:'))).toHaveLength(400);
    expect(seen).toContain('w:wk299:fil');
  });
});
