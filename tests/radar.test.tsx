/**
 * The Radar tab and everything it opens, through the real router and stores,
 * with the AI server mocked: the ranking, a person's Radar, the decoder, the
 * practice chat, the month in review, the double-text guard, and the Dates
 * page that moved under the Radar.
 */
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { engagedThread, fadingThread, msg } from '@/domain/testing/fixtures';
import { deleteAllData } from '@/state/actions';
import { useDatesStore } from '@/state/datesStore';
import { useHistoryStore } from '@/state/historyStore';
import { useIntroStore } from '@/state/introStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { sectionOf } from '@/features/shell/Sidebar';
import { shareText } from '@/services/share';

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(),
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));
jest.mock('@/services/share', () => ({ shareText: jest.fn(() => Promise.resolve(true)), openOutside: jest.fn(() => true) }));

jest.setTimeout(60_000);

const ids = {} as Record<'ana' | 'bo' | 'zed' | 'cy', string>;
/** A message on the real clock (the fixtures' clock is fixed in September). */
const recent = (from: 'me' | 'them', minutesAgo: number, text: string) => ({ ...msg(from, 0, text), at: new Date(Date.now() - minutesAgo * 60_000).toISOString() });
const reply = (style: string, text: string) => ({ style, text, why: 'parce que' });
const DECODE = {
  summary: 'Probablement intéressé, mais pas encore sûr du moment.',
  tone: 'léger',
  ambiguity: 72,
  readings: [
    { meaning: 'Garde la porte ouverte', likelihood: 'likely', why: '« on verra » sans refus' },
    { meaning: 'Un non poli', likelihood: 'possible', why: 'Pas de contre-proposition' },
  ],
  replies: [reply('safe', 'Ça marche, dis-moi quand !'), reply('playful', 'On verra… samedi ?'), reply('bold', 'Samedi 19h ?')],
  tip: 'Propose un jour précis.',
};

function onboard(): void {
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
}

function seed(): void {
  onboard();
  const people = usePeopleStore.getState();
  ids.ana = people.addPerson({ name: 'Ana', source: 'hinge' });
  people.addMessages(ids.ana, [...engagedThread(), msg('them', 3, 'On se voit ce week-end ? 😘')]);
  ids.bo = people.addPerson({ name: 'Bo', source: 'tinder' });
  people.addMessages(ids.bo, fadingThread());
  ids.zed = people.addPerson({ name: 'Zed', source: 'tinder' });
  people.addMessages(ids.zed, [msg('me', 50, 'Salut'), msg('them', 40, 'Prête-moi 200 € stp'), msg('me', 30, 'Pourquoi ?'), msg('them', 20, 'urgent')]);
  ids.cy = people.addPerson({ name: 'Cy', source: 'bumble' });
}

function mockAI(byTask: Record<string, { status?: number; body: unknown } | ((req: Record<string, unknown>) => { status?: number; body: unknown })>) {
  return jest.spyOn(global, 'fetch').mockImplementation(async (_url, init) => {
    const req = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    const r = byTask[req.task as string];
    if (!r) throw new Error(`unexpected AI task ${String(req.task)}`);
    const out = typeof r === 'function' ? r(req) : r;
    return new Response(JSON.stringify(out.body), { status: out.status ?? 200 });
  });
}

const requests = (spy: jest.SpyInstance) => spy.mock.calls.map(([, init]) => JSON.parse(String((init as RequestInit)?.body ?? '{}')) as Record<string, unknown>);

beforeEach(async () => {
  await deleteAllData();
  jest.mocked(shareText).mockClear();
});
afterEach(() => jest.restoreAllMocks());

describe('Radar tab', () => {
  it('replaces the Dates tab: ranking, alerts, tools and the way to the dates', async () => {
    seed();
    renderRouter('./app', { initialUrl: '/' });
    await screen.findByTestId('screen-home');
    expect(screen.queryByTestId('tab-dates')).toBeNull();
    fireEvent.press(screen.getByTestId('tab-radar'));
    expect(await screen.findByTestId('screen-radar')).toBeTruthy();

    // The most interested first; someone without messages last, "too early".
    const rows = screen.getAllByTestId(/^rank-/).map((r) => r.props.testID as string);
    expect(rows[0]).toBe('rank-Ana');
    expect(rows[rows.length - 1]).toBe('rank-Cy');
    expect(within(screen.getByTestId('rank-Cy')).getAllByText('Too early to tell').length).toBeGreaterThan(0);
    expect(within(screen.getByTestId('rank-Ana')).getByText('Romantic')).toBeTruthy();

    // A money request is the first thing to watch.
    expect(within(screen.getByTestId('radar-alert-0')).getByText(/Zed · Money request/)).toBeTruthy();

    for (const tool of ['decode', 'practice', 'wrapped']) expect(screen.getByTestId(`radar-tool-${tool}`)).toBeTruthy();

    fireEvent.press(screen.getByTestId('radar-dates'));
    expect(await screen.findByTestId('screen-dates')).toBeTruthy();
  });

  it('shows what to do when there is nobody yet', async () => {
    onboard();
    renderRouter('./app', { initialUrl: '/radar' });
    expect(await screen.findByTestId('radar-empty')).toBeTruthy();
    expect(screen.getByText('Nothing planned. The Radar will tell you when to ask.')).toBeTruthy();
  });

  it('counts the dates coming up and waiting for a debrief', async () => {
    seed();
    const DAY = 86_400_000;
    useDatesStore.getState().addDate({ personId: ids.ana, at: new Date(Date.now() + 2 * DAY).toISOString(), activity: 'Bloc', place: 'Arkose', notes: '' });
    useDatesStore.getState().addDate({ personId: ids.bo, at: new Date(Date.now() + 4 * DAY).toISOString(), activity: '', place: '', notes: '' });
    useDatesStore.getState().addDate({ personId: ids.zed, at: new Date(Date.now() - DAY).toISOString(), activity: 'Verre', place: '', notes: '' });
    renderRouter('./app', { initialUrl: '/radar' });
    const card = await screen.findByTestId('radar-dates');
    expect(within(card).getByText(/^Next: .* with Ana$/)).toBeTruthy();
    expect(within(card).getByText('2 coming up')).toBeTruthy();
    expect(within(card).getByText('1 debrief waiting')).toBeTruthy();
  });

  it('opens a person’s Radar from the ranking and from an alert, and comes back', async () => {
    seed();
    renderRouter('./app', { initialUrl: '/radar' });
    fireEvent.press(await screen.findByTestId('rank-Ana'));
    const page = await screen.findByTestId('screen-person-radar');
    for (const id of ['radar-friendzone', 'radar-investment', 'radar-flags', 'radar-ready', 'radar-best-time', 'radar-topics']) expect(within(page).getByTestId(id)).toBeTruthy();
    expect(within(page).getByText('Romance is in the air')).toBeTruthy();
    fireEvent.press(within(page).getByTestId('nav-back'));
    await waitFor(() => expect(screen.queryByTestId('screen-person-radar')).toBeNull());

    fireEvent.press(screen.getByTestId('radar-alert-0'));
    const zed = await screen.findByTestId('screen-person-radar');
    expect(within(zed).getByTestId('flag-money')).toBeTruthy();
  });

  // A second tap on back lands on the page already leaving: it does nothing (it used to
  // send the person page's "no page behind" way out, so the person's page opened instead).
  it('a double tap on back goes back once', async () => {
    seed();
    renderRouter('./app', { initialUrl: '/radar' });
    fireEvent.press(await screen.findByTestId('rank-Ana'));
    const back = within(await screen.findByTestId('screen-person-radar')).getByTestId('nav-back');
    // The button's own handler, kept from before the first tap: the page under the finger is the one leaving.
    let node: typeof back | null = back;
    while (node && typeof node.props.onPress !== 'function') node = node.parent;
    const onPress = node?.props.onPress as () => void;
    await act(async () => {
      onPress();
    });
    await act(async () => {
      onPress();
    });
    expect(await screen.findByTestId('screen-radar')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('screen-person')).toBeNull());
    expect(screen.queryByTestId('screen-person-radar')).toBeNull();
  });
});

describe('a person’s Radar', () => {
  it('reads the friendzone with its clues, and offers to talk it over with Fil', async () => {
    onboard();
    const id = usePeopleStore.getState().addPerson({ name: 'Lou', source: 'hinge' });
    usePeopleStore.getState().addMessages(id, [
      msg('me', 900, 'Ça te dit un verre samedi ?'),
      msg('them', 890, 'Ah pas dispo désolé, une autre fois mon pote'),
      msg('me', 700, 'Et dimanche ?'),
      msg('them', 690, 'Je sais pas trop, on verra'),
      msg('me', 500, 'Ok !'),
      msg('them', 490, 'Au fait mon crush m’a enfin répondu haha'),
      msg('me', 300, 'Ah cool'),
      msg('them', 290, 'T’es trop gentil, t’es un vrai ami'),
    ]);
    renderRouter('./app', { initialUrl: `/person/${id}/radar` });
    const page = await screen.findByTestId('screen-person-radar');
    expect(within(page).getByText('Looks like the friendzone')).toBeTruthy();
    expect(within(page).getByText(/^Lou mentions someone else/)).toBeTruthy();
    expect(within(page).getByTestId('flag-dodging')).toBeTruthy();

    fireEvent.press(within(page).getByTestId('radar-ask-fil'));
    await screen.findByTestId('screen-ask');
    expect(screen.getByDisplayValue('Am I in the friendzone with Lou? What should I do?')).toBeTruthy();
  });

  it('asks for messages when there are none, and back leads to the person', async () => {
    onboard();
    const id = usePeopleStore.getState().addPerson({ name: 'Noé', source: 'hinge' });
    renderRouter('./app', { initialUrl: `/person/${id}/radar` });
    expect(await screen.findByText('Nothing to read yet')).toBeTruthy();
    fireEvent.press(screen.getByTestId('nav-back'));
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
  });

  it('says so when the person was deleted', async () => {
    onboard();
    renderRouter('./app', { initialUrl: '/person/nobody/radar' });
    expect(await screen.findByText('Person not found')).toBeTruthy();
    fireEvent.press(screen.getByText('Back to People'));
    expect(await screen.findByTestId('screen-people')).toBeTruthy();
  });

  it('is one tap from the person page', async () => {
    seed();
    renderRouter('./app', { initialUrl: `/person/${ids.ana}` });
    fireEvent.press(await screen.findByTestId('person-radar'));
    expect(await screen.findByTestId('screen-person-radar')).toBeTruthy();
  });

  it('opens the invitation writer when it is time to ask', async () => {
    seed();
    const spy = mockAI({ replies: { body: { ok: true, data: { replies: [reply('safe', 'Samedi ?'), reply('playful', 'Haha'), reply('bold', 'Go')], tip: 'Vas-y' } } } });
    renderRouter('./app', { initialUrl: `/person/${ids.ana}/radar` });
    fireEvent.press(await screen.findByTestId('radar-ask-out'));
    await screen.findByTestId('screen-reply');
    await waitFor(() => expect(requests(spy).some((r) => r.purpose === 'ask_out')).toBe(true));
  });
});

describe('double-text guard', () => {
  function waitingThread(): string {
    onboard();
    const id = usePeopleStore.getState().addPerson({ name: 'Mia', source: 'hinge' });
    usePeopleStore.getState().addMessages(id, [recent('them', 600, 'Hey ! Ça va ?'), recent('me', 120, 'Super et toi ? Tu fais quoi ce week-end ?')]);
    return id;
  }

  it('warns in the chat before the user logs another message of their own', async () => {
    const id = waitingThread();
    renderRouter('./app', { initialUrl: `/person/${id}/conversation` });
    await screen.findByTestId('screen-conversation');
    // Their message is the default side: no warning while logging what they said.
    expect(screen.queryByTestId('double-text-guard')).toBeNull();
    fireEvent.press(screen.getByTestId('composer-who'));
    expect(await screen.findByTestId('double-text-guard')).toBeTruthy();
    expect(screen.getByText('Hold on a little')).toBeTruthy();
  });

  it('in the writer, offers a light nudge instead', async () => {
    const id = waitingThread();
    const spy = mockAI({ replies: { body: { ok: true, data: { replies: [reply('safe', 'Coucou'), reply('playful', 'Hé'), reply('bold', 'Alors ?')], tip: 'Léger' } } } });
    renderRouter('./app', { initialUrl: `/reply?personId=${id}&purpose=reply` });
    const note = await screen.findByTestId('reply-double-text');
    await act(async () => {
      fireEvent.press(within(note).getByTestId('reply-switch-nudge'));
    });
    await waitFor(() => expect(requests(spy).some((r) => r.purpose === 're_engage')).toBe(true));
    await waitFor(() => expect(screen.queryByTestId('reply-double-text')).toBeNull());
  });
});

describe('message decoder', () => {
  it('decodes a message for someone, with what it may mean and what to reply', async () => {
    seed();
    const spy = mockAI({ decode: { body: { ok: true, data: DECODE } } });
    renderRouter('./app', { initialUrl: '/decode' });
    await screen.findByTestId('screen-decode');
    expect(screen.getByTestId('decode-run').props.accessibilityState?.disabled).toBe(true);
    fireEvent.press(screen.getByTestId('decode-person-Ana'));
    fireEvent.press(await screen.findByTestId('decode-use-last'));
    expect(screen.getByDisplayValue('On se voit ce week-end ? 😘')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('decode-message'), 'haha on verra');
    fireEvent.changeText(screen.getByTestId('decode-context'), 'premier date hier');
    await act(async () => {
      fireEvent.press(screen.getByTestId('decode-run'));
    });
    const result = await screen.findByTestId('decode-result');
    expect(within(result).getByText(DECODE.summary)).toBeTruthy();
    expect(within(result).getByText('Garde la porte ouverte')).toBeTruthy();
    expect(within(result).getByText('Likely')).toBeTruthy();
    expect(within(result).getByText('Very unclear')).toBeTruthy();
    const sent = requests(spy)[0]!;
    expect(sent).toMatchObject({ task: 'decode', message: 'haha on verra', context: 'premier date hier' });
    expect((sent.person as { name: string }).name).toBe('Ana');
    expect((sent.transcript as unknown[]).length).toBeGreaterThan(0);
    expect(useHistoryStore.getState().entries[0]).toMatchObject({ kind: 'decode', personId: ids.ana });
  });

  it('shows the error and retries', async () => {
    onboard();
    let calls = 0;
    mockAI({ decode: () => (++calls === 1 ? { status: 502, body: { ok: false, error: { code: 'upstream', message: 'Oops', retryable: true } } } : { body: { ok: true, data: DECODE } }) });
    renderRouter('./app', { initialUrl: '/decode' });
    fireEvent.changeText(await screen.findByTestId('decode-message'), 'ok.');
    await act(async () => {
      fireEvent.press(screen.getByTestId('decode-run'));
    });
    await act(async () => {
      fireEvent.press(await screen.findByText('Try again'));
    });
    expect(await screen.findByTestId('decode-result')).toBeTruthy();
  });

  it('opens from a message in the chat, already filled in', async () => {
    seed();
    renderRouter('./app', { initialUrl: `/person/${ids.bo}/conversation` });
    await screen.findByTestId('screen-conversation');
    fireEvent(screen.getAllByText('maybe')[0]!, 'longPress');
    fireEvent.press(await screen.findByTestId('chat-decode'));
    await screen.findByTestId('screen-decode');
    expect(screen.getByDisplayValue('maybe')).toBeTruthy();
    expect(screen.getByText('Bo’s message')).toBeTruthy();
  });
});

describe('practice chat', () => {
  it('plays a character, scores each message, and ends on a yes', async () => {
    onboard();
    const spy = mockAI({
      practice: (req) => {
        const date = /samedi/i.test(String((req.history as { text: string }[]).slice(-1)[0]?.text));
        return { body: { ok: true, data: { reply: date ? 'Carrément, samedi !' : 'Haha salut, merci 😅', interest: date ? 82 : 55, ended: date, feedback: { score: date ? 9 : 6, good: 'Précis.', better: 'Pose une question.' } } } };
      },
    });
    renderRouter('./app', { initialUrl: '/practice' });
    await screen.findByTestId('screen-practice-setup');
    fireEvent.press(screen.getByTestId('practice-persona-sarcastic'));
    fireEvent.press(screen.getByText('Get a date'));
    fireEvent.press(screen.getByTestId('practice-start'));
    await screen.findByTestId('screen-practice');
    expect(screen.getByText('Alex')).toBeTruthy();

    fireEvent.changeText(screen.getByTestId('practice-input'), 'Salut ! Ta photo au ski m’a fait rire');
    await act(async () => {
      fireEvent.press(screen.getByTestId('practice-send'));
    });
    expect(await screen.findByText('Haha salut, merci 😅')).toBeTruthy();
    expect(screen.getByText('Fil: 6/10')).toBeTruthy();
    expect(screen.getByText('55/100')).toBeTruthy();

    fireEvent.changeText(screen.getByTestId('practice-input'), 'Un verre samedi ?');
    await act(async () => {
      fireEvent.press(screen.getByTestId('practice-send'));
    });
    expect(await screen.findByTestId('practice-result')).toBeTruthy();
    expect(screen.getByText('Nicely done!')).toBeTruthy();
    expect(screen.queryByTestId('practice-input')).toBeNull();

    const sent = requests(spy);
    expect(sent[0]).toMatchObject({ task: 'practice', persona: 'sarcastic', goal: 'ask_out' });
    expect((sent[1]!.history as unknown[]).length).toBe(3);

    // Play again: a clean chat with the same choices.
    fireEvent.press(screen.getByTestId('practice-restart'));
    await screen.findByTestId('screen-practice-setup');
    fireEvent.press(screen.getByTestId('practice-start'));
    await screen.findByTestId('screen-practice');
    expect(screen.queryByText('Haha salut, merci 😅')).toBeNull();
  });
});

describe('month in review', () => {
  it('shows this month and shares it without names', async () => {
    seed();
    renderRouter('./app', { initialUrl: '/wrapped' });
    const card = await screen.findByTestId('wrapped-card');
    expect(within(card).getByTestId('wrapped-sent')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('wrapped-share'));
    });
    const text = jest.mocked(shareText).mock.calls[0]![0];
    expect(text).toMatch(/^My dating month · /);
    for (const name of ['Ana', 'Bo', 'Zed', 'Cy']) expect(text).not.toContain(name);
    expect(screen.getByTestId('wrapped-next').props.accessibilityState?.disabled).toBe(true);
  });

  it('says "1 message", not "1 messages"', async () => {
    onboard();
    const id = usePeopleStore.getState().addPerson({ name: 'Lou', source: 'hinge' });
    usePeopleStore.getState().addMessages(id, [recent('me', 30, 'Salut !'), recent('them', 20, 'Hey'), recent('them', 10, 'Ça va ?')]);
    renderRouter('./app', { initialUrl: '/wrapped' });
    await screen.findByTestId('wrapped-card');
    expect(screen.getByLabelText('1 message sent')).toBeTruthy();
    expect(screen.getByLabelText('2 received')).toBeTruthy();
    expect(screen.getByLabelText('1 conversation')).toBeTruthy();
    expect(screen.getByLabelText('0 dates')).toBeTruthy();
    expect(screen.getByText('Most talked with: Lou (3 messages)')).toBeTruthy();
  });

  it('is empty when nothing happened yet', async () => {
    onboard();
    renderRouter('./app', { initialUrl: '/wrapped' });
    expect(await screen.findByTestId('wrapped-empty')).toBeTruthy();
    expect(screen.queryByTestId('wrapped-share')).toBeNull();
  });
});

describe('computer sidebar', () => {
  it('lights the Radar for every page under it', () => {
    for (const p of ['/radar', '/dates', '/date/abc', '/date/plan', '/decode', '/practice', '/wrapped', '/person/x/radar']) expect([p, sectionOf(p)]).toEqual([p, 'radar']);
    expect(sectionOf('/person/x')).toBe('people');
    expect(sectionOf('/person/x/conversation')).toBe('people');
  });
});
