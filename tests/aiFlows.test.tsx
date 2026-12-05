/**
 * AI features end to end through the real router and stores, with the AI
 * server mocked: what the user sees after each answer, and that the result
 * lands everywhere it should (person, people list, conversation, dates).
 */
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { usePeopleStore } from '@/state/peopleStore';
import { useDatesStore } from '@/state/datesStore';
import { useProfileStore } from '@/state/profileStore';
import { useHistoryStore } from '@/state/historyStore';
import { useIntroStore } from '@/state/introStore';
import { deleteAllData } from '@/state/actions';
import { pickImages, pickVideoFrames } from '@/services/images';

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(),
  pickVideoFrames: jest.fn(),
  VIDEO_FRAMES_MAX: 10,
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));

jest.setTimeout(30000);

const shot = { uri: 'file:///shot.jpg', width: 738, height: 1600, input: { mediaType: 'image/jpeg', data: '/9j/fake-screenshot-data' } };

function onboard(): void {
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
}

function analysis(over: Record<string, unknown> = {}) {
  return {
    readable: true,
    issue: '',
    detectedName: 'Camille',
    platform: 'iMessage',
    messages: [
      { from: 'them', text: 'Tu grimpes depuis longtemps ?', day: 'yesterday', time: '22:20' },
      { from: 'me', text: 'Depuis 3 ans !', day: 'yesterday', time: '22:21' },
      { from: 'them', text: 'On se fait une salle de bloc ?', day: 'today', time: '00:00' }, // any later time would be in the future when tests run just after midnight
    ],
    summary: 'Camille relance avec une proposition concrète.',
    tone: 'joueur',
    interest: 78,
    momentum: 'rising',
    positives: [{ text: 'Elle propose une activité', evidence: 'On se fait une salle de bloc ?' }],
    negatives: [],
    unanswered: ['On se fait une salle de bloc ?'],
    opportunities: ['Escalade ensemble'],
    nextMove: { action: 'suggest_date', headline: 'Dis oui et propose un jour', why: 'Elle a fait le premier pas.' },
    replies: [
      { style: 'safe', text: 'Carrément ! Samedi ?', why: 'Simple' },
      { style: 'playful', text: 'Seulement si tu me rattrapes 😏', why: 'Taquin' },
      { style: 'bold', text: 'Samedi 15h, je réserve', why: 'Concret' },
    ],
    memories: [{ text: 'Fait de l’escalade', category: 'interests' }],
    ...over,
  };
}

/** Answers like the AI route; `byTask` maps a task to its response body and status. */
function mockAI(byTask: Record<string, { status?: number; body: unknown }>) {
  return jest.spyOn(global, 'fetch').mockImplementation(async (_url, init) => {
    const task = JSON.parse(String(init?.body ?? '{}')).task as string;
    const r = byTask[task];
    if (!r) throw new Error(`unexpected AI task ${task}`);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  });
}

async function pickAndAnalyze(): Promise<void> {
  // Look the button up outside act: waiting inside it would hold back the first render.
  const pick = await screen.findByTestId('pick-screenshots', {}, { timeout: 8000 });
  await act(async () => {
    fireEvent.press(pick);
  });
  await act(async () => {
    fireEvent.press(screen.getByTestId('import-analyze'));
  });
}

beforeEach(async () => {
  await deleteAllData();
  jest.mocked(pickImages).mockResolvedValue({ ok: true, images: [shot] } as never);
});
afterEach(() => jest.restoreAllMocks());

/** The import screen opens message by message; these tests paste a whole conversation. */
async function pasteBox() {
  fireEvent.press(await screen.findByTestId('turns-paste'));
  return screen.getByTestId('paste-input');
}

describe('screen recording import', () => {
  const frame = (n: number) => ({ uri: `file:///frame-${n}.jpg`, width: 738, height: 1600, input: { mediaType: 'image/jpeg', data: `/9j/frame-${n}` }, fromVideo: true });

  it('reads the video as pictures (up to 10, more than screenshots) and tells Fil they come from a video', async () => {
    onboard();
    const fetchSpy = mockAI({ analyze: { body: { ok: true, data: analysis() } } });
    jest.mocked(pickVideoFrames).mockImplementation(async (room, onPicked) => {
      onPicked?.(8);
      return { ok: true, images: Array.from({ length: 8 }, (_, i) => frame(i + 1)) } as never;
    });
    renderRouter('./app', { initialUrl: '/import' });
    const button = await screen.findByTestId('pick-video', {}, { timeout: 8000 });
    expect(screen.getByText(/record your screen while you scroll/)).toBeTruthy();
    await act(async () => {
      fireEvent.press(button);
    });
    // A recording fills up to 10 pictures, not the 6 screenshots.
    expect(jest.mocked(pickVideoFrames).mock.calls[0]![0]).toBe(10);
    expect(screen.getByLabelText('Screenshot 8')).toBeTruthy();
    expect(screen.getByTestId('import-video-frames')).toBeTruthy();
    // Pictures already there: the video button gives way to them.
    expect(screen.queryByTestId('pick-video')).toBeNull();
    await act(async () => {
      fireEvent.press(screen.getByTestId('import-analyze'));
    });
    expect(await screen.findByTestId('screen-import-result')).toBeTruthy();
    const sent = JSON.parse(String((fetchSpy.mock.calls[0]![1] as RequestInit).body));
    expect(sent.video).toBe(true);
    expect(sent.images.map((i: { data: string }) => i.data)).toEqual(Array.from({ length: 8 }, (_, i) => `/9j/frame-${i + 1}`));
  });

  it('screenshots alone are not called a video', async () => {
    onboard();
    const fetchSpy = mockAI({ analyze: { body: { ok: true, data: analysis() } } });
    renderRouter('./app', { initialUrl: '/import' });
    await pickAndAnalyze();
    await screen.findByTestId('screen-import-result');
    expect(JSON.parse(String((fetchSpy.mock.calls[0]![1] as RequestInit).body)).video).toBeUndefined();
  });

  it('an unreadable or too long video says so and leaves the screen as it was', async () => {
    onboard();
    jest.mocked(pickVideoFrames).mockResolvedValue({ ok: false, reason: 'too_large', message: 'This video is too long (3 min at most). Record just the conversation.' } as never);
    renderRouter('./app', { initialUrl: '/import' });
    const button = await screen.findByTestId('pick-video', {}, { timeout: 8000 });
    await act(async () => {
      fireEvent.press(button);
    });
    expect((await screen.findAllByText(/This video is too long/)).length).toBeGreaterThan(0);
    expect(screen.getByTestId('pick-video')).toBeTruthy();
    expect(screen.getByTestId('import-analyze').props.accessibilityState?.disabled).toBe(true);
  });
});

describe('screenshot import', () => {
  it('creates the person with messages, memory and reading, and shows them everywhere', async () => {
    onboard();
    mockAI({ analyze: { body: { ok: true, data: analysis() } } });
    renderRouter('./app', { initialUrl: '/import' });
    await pickAndAnalyze();
    expect(await screen.findByTestId('screen-import-result')).toBeTruthy();
    expect(screen.getByText('Dis oui et propose un jour')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('import-save'));
    });

    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    const p = usePeopleStore.getState().people[0]!;
    expect(p.name).toBe('Camille');
    expect(p.messages.map((m) => [m.from, m.text, m.timeKnown])).toEqual([
      ['them', 'Tu grimpes depuis longtemps ?', true],
      ['me', 'Depuis 3 ans !', true],
      ['them', 'On se fait une salle de bloc ?', true],
    ]);
    // "yesterday 22:20" really is yesterday evening.
    const first = new Date(p.messages[0]!.at);
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    expect([first.getDate(), first.getHours(), first.getMinutes()]).toEqual([yesterday.getDate(), 22, 20]);
    expect(p.memories.map((m) => m.text)).toEqual(['Fait de l’escalade']);
    expect(p.reading).toMatchObject({ interest: 78, momentum: 'rising' });
    expect(useHistoryStore.getState().entries[0]).toMatchObject({ kind: 'analysis', personId: p.id });
  });

  it('lists the new person and their conversation on the other screens', async () => {
    onboard();
    mockAI({ analyze: { body: { ok: true, data: analysis() } } });
    renderRouter('./app', { initialUrl: '/import' });
    await pickAndAnalyze();
    await act(async () => {
      fireEvent.press(await screen.findByTestId('import-save'));
    });
    await screen.findByTestId('screen-person');
    const id = usePeopleStore.getState().people[0]!.id;

    renderRouter('./app', { initialUrl: '/people' });
    expect(await screen.findByTestId('screen-people')).toBeTruthy();
    expect(screen.getAllByText('Camille').length).toBeGreaterThan(0);

    renderRouter('./app', { initialUrl: `/person/${id}/conversation` });
    expect(await screen.findByText('On se fait une salle de bloc ?')).toBeTruthy();

    renderRouter('./app', { initialUrl: `/person/${id}/memories` });
    expect(await screen.findByText('Fait de l’escalade')).toBeTruthy();
  });

  it('adds only the new messages when an overlapping screenshot is imported from the person page', async () => {
    onboard();
    const id = usePeopleStore.getState().addPerson({ name: 'Camille', source: 'hinge' });
    // Already saved yesterday evening at 22:20, 22:21 and 22:30.
    const yesterdayAt = (h: number, m: number) => {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      d.setHours(h, m, 0, 0);
      return d.toISOString();
    };
    const old = analysis().messages.map((m, i) => ({ id: `o${i}`, from: m.from as 'me' | 'them', text: m.text, at: yesterdayAt(22, [20, 21, 30][i]!), timeKnown: true, source: 'screenshot' as const }));
    usePeopleStore.getState().addMessages(id, old);
    usePeopleStore.getState().addMemories(id, [{ text: 'Fait de l’escalade', category: 'interests', source: 'ai' }]);
    const later = analysis({
      messages: [
        { from: 'them', text: 'On se fait une salle de bloc ?', day: 'yesterday', time: '22:30' },
        { from: 'me', text: 'Grave, samedi ?', day: null, time: null },
      ],
    });
    const fetchSpy = mockAI({ analyze: { body: { ok: true, data: later } } });

    // The real path: person page, "Import", analyze, save, back on the person.
    renderRouter('./app', { initialUrl: `/person/${id}` });
    const importTile = await screen.findByTestId('qa-import', {}, { timeout: 8000 });
    await act(async () => {
      fireEvent.press(importTile);
    });
    await pickAndAnalyze();
    // The AI is told who this is and what is already known.
    expect(JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body)).person).toMatchObject({ name: 'Camille' });
    await act(async () => {
      fireEvent.press(await screen.findByTestId('import-save'));
    });
    expect(await screen.findByTestId('screen-person')).toBeTruthy();

    const people = usePeopleStore.getState().people;
    expect(people).toHaveLength(1);
    expect(people[0]!.messages.map((m) => m.text)).toEqual(['Tu grimpes depuis longtemps ?', 'Depuis 3 ans !', 'On se fait une salle de bloc ?', 'Grave, samedi ?']);
    expect(people[0]!.memories).toHaveLength(1);
  });

  it('shows Fil’s heads-up when part of the chat is cut off', async () => {
    onboard();
    const cut = analysis({ messages: [{ from: 'them', text: '…raclette à 3h du mat', day: null, time: '22:14' }, ...analysis().messages] });
    mockAI({ analyze: { body: { ok: true, data: cut } } });
    renderRouter('./app', { initialUrl: '/import' });
    await pickAndAnalyze();
    expect(await screen.findByTestId('fil-heads-up')).toBeTruthy();
    expect(screen.getByText('Part of the conversation looks cut off. Add the screenshot just before it for a fuller read.')).toBeTruthy();
  });

  it('explains an unreadable screenshot, saves nothing, and offers to paste instead', async () => {
    onboard();
    const issue = 'Cette image est un ticket de caisse, pas une conversation.';
    mockAI({ analyze: { body: { ok: true, data: analysis({ readable: false, issue, messages: [], replies: [], memories: [] }) } } });
    renderRouter('./app', { initialUrl: '/import' });
    await pickAndAnalyze();
    expect(await screen.findByTestId('screen-import-unreadable')).toBeTruthy();
    expect(screen.getByText(issue)).toBeTruthy();
    expect(usePeopleStore.getState().people).toHaveLength(0);
    await act(async () => {
      fireEvent.press(screen.getByText('Write the conversation instead'));
    });
    expect(await screen.findByTestId('turns')).toBeTruthy();
  });

  it('keeps the screenshots and offers a retry when the AI fails', async () => {
    onboard();
    const fetchSpy = mockAI({ analyze: { status: 502, body: { ok: false, error: { code: 'invalid_response', message: 'Fil lost the thread there. Try again.', retryable: true } } } });
    renderRouter('./app', { initialUrl: '/import' });
    await pickAndAnalyze();
    expect(await screen.findByText('Try again')).toBeTruthy();
    expect(usePeopleStore.getState().people).toHaveLength(0);

    fetchSpy.mockImplementation(async () => new Response(JSON.stringify({ ok: true, data: analysis() }), { status: 200 }));
    await act(async () => {
      fireEvent.press(screen.getByText('Try again'));
    });
    expect(await screen.findByTestId('screen-import-result')).toBeTruthy();
  });
});

describe('pasted chat with AI', () => {
  it('saves the pasted lines with the AI reading and memories', async () => {
    onboard();
    const fetchSpy = mockAI({ analyze: { body: { ok: true, data: analysis({ detectedName: null, platform: null }) } } });
    renderRouter('./app', { initialUrl: '/import?mode=paste' });
    fireEvent.changeText(await pasteBox(), 'Maya: haha he is mine!\nMe: what kind of dog?\nMaya: a dramatic spaniel, you?');
    fireEvent.changeText(screen.getByTestId('target-name'), 'Maya');
    await act(async () => {
      fireEvent.press(screen.getByTestId('import-analyze'));
    });
    const sent = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body));
    expect(sent.images).toEqual([]);
    expect(sent.transcript.map((l: { from: string }) => l.from)).toEqual(['them', 'me', 'them']);

    await act(async () => {
      fireEvent.press(await screen.findByTestId('import-save'));
    });
    await screen.findByTestId('screen-person');
    const p = usePeopleStore.getState().people[0]!;
    expect(p.name).toBe('Maya');
    // The pasted text is what gets saved, not the AI's re-reading of it.
    expect(p.messages.map((m) => m.text)).toEqual(['haha he is mine!', 'what kind of dog?', 'a dramatic spaniel, you?']);
    expect(p.reading).toMatchObject({ interest: 78 });
    expect(p.memories).toHaveLength(1);
  });

  it('refuses gibberish pasted text with the AI’s explanation', async () => {
    onboard();
    const issue = 'Ça ressemble à des touches tapées au hasard.';
    mockAI({ analyze: { body: { ok: true, data: analysis({ readable: false, issue, messages: [], replies: [], memories: [] }) } } });
    renderRouter('./app', { initialUrl: '/import?mode=paste' });
    fireEvent.changeText(await pasteBox(), 'azeqsd qsdkjh\nmlkjmlkj ppp');
    fireEvent.changeText(screen.getByTestId('target-name'), 'X');
    await act(async () => {
      fireEvent.press(screen.getByTestId('import-analyze'));
    });
    expect(await screen.findByText(issue)).toBeTruthy();
    expect(usePeopleStore.getState().people).toHaveLength(0);
  });
});

describe('dates with AI ideas', () => {
  it('fills the plan from an idea and shows the date on the person and the Dates tab', async () => {
    onboard();
    const id = usePeopleStore.getState().addPerson({ name: 'Camille', source: 'hinge' });
    const ideas = {
      timingAdvice: 'Propose-le maintenant.',
      ideas: [{ title: 'Salle de bloc', type: 'sport', why: 'Elle grimpe', where: 'Arkose Nation', when: 'Samedi après-midi' }],
      askMessage: 'Bloc samedi ?',
      confirmMessage: 'Hâte de samedi !',
      prepTips: ['Prends des chaussons'],
    };
    mockAI({ dateIdeas: { body: { ok: true, data: ideas } } });
    renderRouter('./app', { initialUrl: `/date/plan?personId=${id}` });
    const openIdeas = await screen.findByTestId('date-ideas-open', {}, { timeout: 8000 });
    await act(async () => {
      fireEvent.press(openIdeas);
    });
    const getIdeas = await screen.findByTestId('date-ideas');
    await act(async () => {
      fireEvent.press(getIdeas);
    });
    const idea = await screen.findByLabelText(/Salle de bloc/);
    await act(async () => {
      fireEvent.press(idea);
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('date-save'));
    });
    expect(await screen.findByTestId('screen-date')).toBeTruthy();
    expect(useDatesStore.getState().dates[0]).toMatchObject({ personId: id, activity: 'Salle de bloc', place: 'Arkose Nation', status: 'planned' });

    renderRouter('./app', { initialUrl: '/dates' });
    expect(await screen.findByTestId('screen-dates')).toBeTruthy();
    expect(screen.getAllByText(/Salle de bloc/).length).toBeGreaterThan(0);

    renderRouter('./app', { initialUrl: `/person/${id}` });
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText(/Salle de bloc/).length).toBeGreaterThan(0));
  });
});

describe('reply suggestions', () => {
  const replies = (prefix: string) => ({
    replies: [
      { style: 'safe', text: `${prefix} safe`, why: 'Simple' },
      { style: 'playful', text: `${prefix} playful`, why: 'Taquin' },
      { style: 'bold', text: `${prefix} bold`, why: 'Direct' },
    ],
    tip: 'Propose un plan',
  });

  function withChat(): string {
    const id = usePeopleStore.getState().addPerson({ name: 'Maya', source: 'hinge' });
    usePeopleStore.getState().addMessages(id, [
      { id: 'a', from: 'me', text: 'tu fais quoi ce week-end ?', at: new Date(Date.now() - 120_000).toISOString(), timeKnown: true, source: 'manual' },
      { id: 'b', from: 'them', text: 'rien de prévu, et toi ?', at: new Date(Date.now() - 60_000).toISOString(), timeKnown: true, source: 'manual' },
    ]);
    return id;
  }

  it('writes three styles on open, and writes again as soon as an intent is tapped', async () => {
    onboard();
    const id = withChat();
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (_u, init) => {
      const body = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ ok: true, data: replies(body.purpose) }), { status: 200 });
    });
    renderRouter('./app', { initialUrl: `/reply?personId=${id}&purpose=reply` });
    expect(await screen.findByText('reply safe', {}, { timeout: 8000 })).toBeTruthy();
    expect(screen.getByText('reply playful')).toBeTruthy();
    expect(screen.getByText('reply bold')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByTestId('purpose-ask_out'));
    });
    expect(await screen.findByText('ask_out safe')).toBeTruthy();
    const last = JSON.parse(String(fetchSpy.mock.calls.at(-1)?.[1]?.body));
    expect(last).toMatchObject({ purpose: 'ask_out', style: expect.any(Object) });
    // The user's own messages go along, so suggestions can sound like them.
    expect(last.transcript).toContainEqual({ from: 'me', text: 'tu fais quoi ce week-end ?' });
  });

  it('learns from thumbs up and down, and avoids a rejected message next time', async () => {
    onboard();
    const id = withChat();
    let n = 0;
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async () => {
      n += 1;
      return new Response(JSON.stringify({ ok: true, data: replies(`v${n}`) }), { status: 200 });
    });
    renderRouter('./app', { initialUrl: `/reply?personId=${id}&purpose=reply` });
    await screen.findByText('v1 safe', {}, { timeout: 8000 });

    await act(async () => {
      fireEvent.press(screen.getByTestId('like-0'));
    });
    expect(useProfileStore.getState().profile.style.learned.picks.safe).toBe(1);
    // A vote is final: the other thumb is greyed out, not a button that silently does nothing.
    expect(screen.getByTestId('dislike-0')).toBeDisabled();

    await act(async () => {
      fireEvent.press(screen.getByTestId('dislike-2'));
    });
    expect(useProfileStore.getState().profile.style.learned.dislikes?.bold).toBe(1);
    // The toast offers fresh ideas right away.
    await act(async () => {
      fireEvent.press(await screen.findByText('Other ideas'));
    });
    expect(await screen.findByText('v2 safe')).toBeTruthy();
    const last = JSON.parse(String(fetchSpy.mock.calls.at(-1)?.[1]?.body));
    expect(last.avoid).toContain('v1 bold');
  });
});

describe('conversation written message by message, with AI', () => {
  it('Fil reads the messages in the order written, each from the right person', async () => {
    onboard();
    const fetchSpy = mockAI({ analyze: { body: { ok: true, data: analysis({ detectedName: null, platform: null }) } } });
    renderRouter('./app', { initialUrl: '/import?mode=paste' });
    const write = async (i: number, text: string) => {
      const input = await screen.findByTestId(`turn-input-${i}`);
      fireEvent.changeText(input, text);
      fireEvent(input, 'submitEditing');
    };
    fireEvent.press(await screen.findByTestId('turns-start-me'));
    await write(0, 'Hey, how was the hike?');
    await write(1, 'Muddy but great');
    await write(2, 'Pictures or it didn’t happen');
    fireEvent.changeText(screen.getByTestId('target-name'), 'Maya');
    await act(async () => {
      fireEvent.press(screen.getByTestId('import-analyze'));
    });
    const sent = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body));
    expect(sent.transcript).toEqual([
      { from: 'me', text: 'Hey, how was the hike?' },
      { from: 'them', text: 'Muddy but great' },
      { from: 'me', text: 'Pictures or it didn’t happen' },
    ]);
    await act(async () => {
      fireEvent.press(await screen.findByTestId('import-save'));
    });
    await screen.findByTestId('screen-person');
    expect(usePeopleStore.getState().people[0]!.messages.map((m) => [m.from, m.text])).toEqual([
      ['me', 'Hey, how was the hike?'],
      ['them', 'Muddy but great'],
      ['me', 'Pictures or it didn’t happen'],
    ]);
  });
});
