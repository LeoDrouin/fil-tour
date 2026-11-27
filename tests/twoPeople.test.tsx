/**
 * Two people at once, as it happens in real life: a message started for Laura
 * but not sent, then one sent about Vanessa; the same (or a different) message
 * sent about both a second apart; answers coming back in any order; replies
 * written for one, then for the other. Nothing may cross over: not the text,
 * not the draft, not Fil's answer, not what Fil remembers, not the suggestions.
 */
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { router } from 'expo-router';
import { resetAskEngine } from '@/features/ask/askEngine';
import { deleteAllData } from '@/state/actions';
import { threadOf, useHistoryStore } from '@/state/historyStore';
import { useIntroStore } from '@/state/introStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { useToastStore } from '@/state/toastStore';
import type { Message } from '@/domain/types';

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(),
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));

jest.setTimeout(60_000);

interface Call {
  task: string;
  question?: string;
  person: { name: string; memories: string[] } | null;
  transcript: { from: string; text: string }[];
  answer: (data: unknown) => void;
}

/** The AI route: every call waits until the test answers it, in any order. */
function mockRoute() {
  const calls: Call[] = [];
  jest.spyOn(global, 'fetch').mockImplementation(
    (_url, init) =>
      new Promise((resolve) => {
        const body = JSON.parse(String(init?.body)) as Omit<Call, 'answer'>;
        calls.push({ ...body, answer: (data) => resolve(new Response(JSON.stringify({ ok: true, data }), { status: 200 })) });
      }),
  );
  const tick = async (ms = 100) =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  return {
    calls,
    /** Lets Fil's short wait run out until `n` calls are open. */
    waitCalls: async (n: number) => {
      for (let i = 0; i < 100 && calls.length < n; i++) await tick();
      expect(calls).toHaveLength(n);
    },
    tick,
    answer: async (call: Call, data: unknown) => {
      await act(async () => {
        call.answer(data);
        await jest.advanceTimersByTimeAsync(0);
      });
    },
  };
}

const ids: Record<string, string> = {};
const thread = (personId: string | null) => threadOf(useHistoryStore.getState().chat, personId).map((turn) => turn.text);
const memories = (id: string) => usePeopleStore.getState().people.find((p) => p.id === id)!.memories.map((m) => m.text);
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const msg = (n: number, from: 'me' | 'them', text: string, min: number): Message => ({ id: `t${n}`, from, text, at: ago(min), timeKnown: true, source: 'manual' });
const fil = (answer: string, remember: { text: string; category: string }[] = []) => ({ answer, suggestions: [], remember });

beforeEach(async () => {
  jest.useFakeTimers();
  resetAskEngine();
  await deleteAllData();
  useToastStore.getState().dismiss();
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
  const people = usePeopleStore.getState();
  ids.laura = people.addPerson({ name: 'Laura', source: 'hinge' });
  ids.vanessa = people.addPerson({ name: 'Vanessa', source: 'tinder' });
  people.addMessages(ids.laura, [msg(1, 'me', 'Tu fais quoi ce weekend ?', 120), msg(2, 'them', 'Concert de jazz samedi !', 60)]);
  people.addMessages(ids.vanessa, [msg(3, 'me', 'Ça va ?', 300), msg(4, 'them', 'Je rentre de Lisbonne', 200)]);
  people.addMemories(ids.laura, [{ text: 'Joue du piano', category: 'interests' }]);
  people.addMemories(ids.vanessa, [{ text: 'Infirmière de nuit', category: 'work' }]);
});
afterEach(() => {
  resetAskEngine();
  jest.restoreAllMocks();
});

describe('chat with Fil', () => {
  it('a message started for Laura and left unsent stays hers; the one sent is about Vanessa only', async () => {
    const route = mockRoute();
    renderRouter('./app', { initialUrl: `/ask?personId=${ids.laura}` });
    fireEvent.changeText(await screen.findByTestId('ask-input'), 'Je lui propose un resto ?');

    // Switches to Vanessa: an empty box, then a message sent about her.
    await act(async () => fireEvent.press(screen.getByTestId(`ask-thread-${ids.vanessa}`)));
    expect(screen.getByTestId('ask-input').props.value).toBe('');
    fireEvent.changeText(screen.getByTestId('ask-input'), 'Elle est dispo quand ?');
    await act(async () => fireEvent.press(screen.getByTestId('ask-send')));

    await route.waitCalls(1);
    const [call] = route.calls;
    // Fil is asked about Vanessa, with her messages and profile, and nothing of Laura.
    expect(call!.question).toBe('Elle est dispo quand ?');
    expect(call!.person?.name).toBe('Vanessa');
    expect(call!.person?.memories.join(' ')).toContain('Infirmière');
    expect(JSON.stringify(call)).not.toMatch(/Laura|resto|piano|jazz/i);

    await route.answer(call!, fil('Plutôt en journée, elle travaille de nuit.'));
    expect(await screen.findByText('Plutôt en journée, elle travaille de nuit.')).toBeTruthy();
    expect(thread(ids.vanessa!)).toEqual(['Elle est dispo quand ?', 'Plutôt en journée, elle travaille de nuit.']);
    expect(thread(ids.laura!)).toEqual([]);

    // Back to Laura: her unsent message is still there, never sent.
    await act(async () => fireEvent.press(screen.getByTestId(`ask-thread-${ids.laura}`)));
    expect(screen.getByTestId('ask-input').props.value).toBe('Je lui propose un resto ?');
    expect(screen.queryByText('Plutôt en journée, elle travaille de nuit.')).toBeNull();
    expect(route.calls).toHaveLength(1);
  });

  it('the same message about both, a second apart: two questions, each answered in its own chat, whatever the order', async () => {
    const route = mockRoute();
    renderRouter('./app', { initialUrl: `/ask?personId=${ids.laura}` });
    const send = async (text: string) => {
      fireEvent.changeText(screen.getByTestId('ask-input'), text);
      await act(async () => fireEvent.press(screen.getByTestId('ask-send')));
    };
    await screen.findByTestId('ask-input');
    await send('On fait quoi ce soir ?');
    await act(async () => fireEvent.press(screen.getByTestId(`ask-thread-${ids.vanessa}`)));
    await send('On fait quoi ce soir ?');

    // Not taken for a double tap: each chat has its message.
    expect(thread(ids.laura!)).toEqual(['On fait quoi ce soir ?']);
    expect(thread(ids.vanessa!)).toEqual(['On fait quoi ce soir ?']);

    await route.waitCalls(2);
    const forLaura = route.calls.find((c) => c.person?.name === 'Laura')!;
    const forVanessa = route.calls.find((c) => c.person?.name === 'Vanessa')!;
    expect(forLaura.transcript.map((m) => m.text).join(' ')).toContain('jazz');
    expect(forVanessa.transcript.map((m) => m.text).join(' ')).toContain('Lisbonne');
    expect(forVanessa.transcript.map((m) => m.text).join(' ')).not.toContain('jazz');

    // Vanessa's answer comes back first, Laura's after, each with something to remember.
    await route.answer(forVanessa, fil('Un brunch, elle rentre de voyage.', [{ text: 'Aime les brunchs', category: 'food' }]));
    await route.answer(forLaura, fil('Le concert de jazz !', [{ text: 'Fan de jazz', category: 'interests' }]));

    expect(thread(ids.laura!)).toEqual(['On fait quoi ce soir ?', 'Le concert de jazz !']);
    expect(thread(ids.vanessa!)).toEqual(['On fait quoi ce soir ?', 'Un brunch, elle rentre de voyage.']);
    expect(thread(null)).toEqual([]);
    // What Fil remembers lands on the right profile.
    expect(memories(ids.laura!)).toContain('Fan de jazz');
    expect(memories(ids.laura!)).not.toContain('Aime les brunchs');
    expect(memories(ids.vanessa!)).toContain('Aime les brunchs');
    expect(memories(ids.vanessa!)).not.toContain('Fan de jazz');

    // On screen (Vanessa's chat): only her answer; Laura's is announced.
    expect(screen.getByText('Un brunch, elle rentre de voyage.')).toBeTruthy();
    expect(screen.queryByText('Le concert de jazz !')).toBeNull();
    expect(useToastStore.getState().current?.message).toMatch(/Laura/);
  });

  it('different messages about both, crossing an answer in progress: nothing lost, nothing out of order', async () => {
    const route = mockRoute();
    renderRouter('./app', { initialUrl: `/ask?personId=${ids.laura}` });
    const send = async (text: string) => {
      fireEvent.changeText(screen.getByTestId('ask-input'), text);
      await act(async () => fireEvent.press(screen.getByTestId('ask-send')));
    };
    await screen.findByTestId('ask-input');
    await send('Laura 1');
    await route.waitCalls(1);
    // While Fil answers about Laura: one more for her, then one for Vanessa, then a general one.
    await send('Laura 2');
    await act(async () => fireEvent.press(screen.getByTestId(`ask-thread-${ids.vanessa}`)));
    await send('Vanessa 1');
    await act(async () => fireEvent.press(screen.getByTestId('ask-thread-general')));
    await send('Général 1');
    await route.waitCalls(3);

    const by = (q: string) => route.calls.find((c) => c.question === q)!;
    expect(by('Vanessa 1').person?.name).toBe('Vanessa');
    expect(by('Général 1').person).toBeNull();

    await route.answer(by('Général 1'), fil('Réponse générale'));
    await route.answer(by('Vanessa 1'), fil('Réponse Vanessa'));
    await route.answer(by('Laura 1'), fil('Réponse Laura 1'));
    // Laura 2 gets its own answer, after the first one.
    await route.waitCalls(4);
    expect(by('Laura 2').person?.name).toBe('Laura');
    await route.answer(by('Laura 2'), fil('Réponse Laura 2'));

    expect(thread(ids.laura!)).toEqual(['Laura 1', 'Réponse Laura 1', 'Laura 2', 'Réponse Laura 2']);
    expect(thread(ids.vanessa!)).toEqual(['Vanessa 1', 'Réponse Vanessa']);
    expect(thread(null)).toEqual(['Général 1', 'Réponse générale']);
    expect(route.calls).toHaveLength(4);
  });

  it('from the Fil tab, a question goes to the general chat, never into a person’s', async () => {
    const route = mockRoute();
    useHistoryStore.getState().addChat({ role: 'user', text: 'Ancienne question Laura', personId: ids.laura });
    useHistoryStore.getState().addChat({ role: 'fil', text: 'Ancienne réponse Laura', personId: ids.laura });
    renderRouter('./app', { initialUrl: '/fil' });
    fireEvent.changeText(await screen.findByTestId('hub-ask'), 'Comment relancer quelqu’un ?');
    fireEvent(screen.getByTestId('hub-ask'), 'submitEditing');
    await route.waitCalls(1);
    expect(route.calls[0]!.person).toBeNull();
    expect(thread(null)).toEqual(['Comment relancer quelqu’un ?']);
    expect(thread(ids.laura!)).toEqual(['Ancienne question Laura', 'Ancienne réponse Laura']);
  });
});

describe('writing a reply', () => {
  const replies = (who: string) => ({
    replies: [
      { style: 'safe', text: `Réponse sûre pour ${who}`, why: '.' },
      { style: 'playful', text: `Réponse joueuse pour ${who}`, why: '.' },
      { style: 'bold', text: `Réponse audacieuse pour ${who}`, why: '.' },
    ],
    tip: `Astuce ${who}`,
  });

  it('suggestions for Laura never show up for Vanessa, even when Vanessa’s page opens over Laura’s', async () => {
    const route = mockRoute();
    renderRouter('./app', { initialUrl: `/reply?personId=${ids.laura}&purpose=reply` });
    await route.waitCalls(1);
    expect(route.calls[0]!.person?.name).toBe('Laura');
    await route.answer(route.calls[0]!, replies('Laura'));
    expect(await screen.findByText('Réponse sûre pour Laura')).toBeTruthy();

    // A notification about Vanessa opens her reply page while Laura's is on screen.
    await act(async () => router.push({ pathname: '/reply', params: { personId: ids.vanessa!, purpose: 'reply' } }));
    await route.waitCalls(2);
    expect(route.calls[1]!.person?.name).toBe('Vanessa');
    expect(JSON.stringify(route.calls[1]!.transcript)).not.toMatch(/jazz/);
    // Laura's suggestions are not shown as if they were for Vanessa.
    const screens = screen.getAllByTestId('screen-reply');
    const top = screens[screens.length - 1]!;
    expect(within(top).queryByText('Réponse sûre pour Laura')).toBeNull();
    await route.answer(route.calls[1]!, replies('Vanessa'));
    await waitFor(() => expect(within(screen.getAllByTestId('screen-reply').at(-1)!).getByText('Réponse sûre pour Vanessa')).toBeTruthy());

    // Each person's history entry has their own suggestions.
    const entries = useHistoryStore.getState().entries;
    expect(entries.find((e) => e.personId === ids.laura)?.texts[0]).toBe('Réponse sûre pour Laura');
    expect(entries.find((e) => e.personId === ids.vanessa)?.texts[0]).toBe('Réponse sûre pour Vanessa');
  });

  it('Laura’s answer arriving after the page moved on to Vanessa is not shown for Vanessa', async () => {
    const route = mockRoute();
    renderRouter('./app', { initialUrl: `/reply?personId=${ids.laura}&purpose=reply` });
    await route.waitCalls(1);
    // Before Laura's suggestions arrive, Vanessa's page opens.
    await act(async () => router.push({ pathname: '/reply', params: { personId: ids.vanessa!, purpose: 'reply' } }));
    await route.waitCalls(2);
    // Laura's answer lands late, then Vanessa's.
    await route.answer(route.calls[0]!, replies('Laura'));
    await route.answer(route.calls[1]!, replies('Vanessa'));
    const top = screen.getAllByTestId('screen-reply').at(-1)!;
    expect(within(top).getByText('Réponse sûre pour Vanessa')).toBeTruthy();
    expect(within(top).queryByText('Réponse sûre pour Laura')).toBeNull();
  });
});
