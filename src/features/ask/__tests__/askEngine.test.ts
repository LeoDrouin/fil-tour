import { ASK_WAIT_MS, answerNow, draftOf, mentionedPeople, messageLanguage, noteTyping, saveDraft, plainText, resetAskEngine, resumeChat, retryStalled, sendToFil, stopChat, useAskStore } from '../askEngine';
import { deleteAllData, deletePerson, personContext, styleContext, transcriptOf } from '@/state/actions';
import { useProfileStore } from '@/state/profileStore';
import { threadOf, useHistoryStore, MAX_THREAD } from '@/state/historyStore';
import { usePeopleStore } from '@/state/peopleStore';
import { AIRequestSchema } from '@/services/ai/schemas';
import { buildUserPrompt } from '@/server/prompts';

jest.mock('@/services/images', () => ({ deleteStoredPhoto: jest.fn(), deleteAllStoredPhotos: jest.fn() }));

type Body = { task: string; question: string; history: { role: string; text: string }[]; person: { name: string } | null; transcript: { from: string; text: string }[] };

/** The AI route, answering each call when the test says so. */
function mockRoute() {
  const calls: Body[] = [];
  const pending: ((answer: string | { status: number; body: unknown }) => void)[] = [];
  const spy = jest.spyOn(global, 'fetch').mockImplementation(
    (_url, init) =>
      new Promise((resolve, reject) => {
        calls.push(JSON.parse(String(init?.body)) as Body);
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        pending.push((answer) =>
          resolve(
            typeof answer === 'string'
              ? new Response(JSON.stringify({ ok: true, data: { answer, suggestions: ['Et après ?'] } }), { status: 200 })
              : new Response(JSON.stringify(answer.body), { status: answer.status }),
          ),
        );
      }),
  );
  /** Answers the oldest open call, then lets the app handle it. */
  const answer = async (a: string | { status: number; body: unknown }) => {
    pending.shift()?.(a);
    await jest.advanceTimersByTimeAsync(0);
  };
  return { calls, answer, spy };
}

const texts = (personId: string | null = null) => threadOf(useHistoryStore.getState().chat, personId).map((turn) => `${turn.role}: ${turn.text}`);
const status = (personId: string | null = null) => useAskStore.getState().threads[personId ?? '~general']?.status ?? 'idle';

beforeEach(async () => {
  jest.useFakeTimers();
  resetAskEngine();
  await deleteAllData();
});
afterEach(() => {
  resetAskEngine();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('Ask Fil chat engine', () => {
  it('waits for a burst of messages and answers them together, once', async () => {
    const route = mockRoute();
    sendToFil(null, 'Salut Fil');
    await jest.advanceTimersByTimeAsync(500);
    sendToFil(null, 'J’ai un date samedi');
    await jest.advanceTimersByTimeAsync(500);
    sendToFil(null, 'Je stresse un peu');
    expect(status()).toBe('waiting');
    await jest.advanceTimersByTimeAsync(ASK_WAIT_MS - 100);
    expect(route.calls).toHaveLength(0);
    await jest.advanceTimersByTimeAsync(200);

    expect(route.calls).toHaveLength(1);
    expect(route.calls[0]?.question).toBe('Salut Fil\nJ’ai un date samedi\nJe stresse un peu');
    expect(route.calls[0]?.history).toEqual([]);
    expect(status()).toBe('loading');

    await route.answer('Normal ! Respire.');
    expect(texts()).toEqual(['user: Salut Fil', 'user: J’ai un date samedi', 'user: Je stresse un peu', 'fil: Normal ! Respire.']);
    expect(status()).toBe('idle');
    expect(route.calls).toHaveLength(1);
  });

  it('holds its answer while the user is still typing, but not forever', async () => {
    const route = mockRoute();
    sendToFil(null, 'Question');
    for (let i = 0; i < 4; i++) {
      await jest.advanceTimersByTimeAsync(1000);
      noteTyping(null);
    }
    expect(route.calls).toHaveLength(0);
    // Typing stops: Fil answers shortly after.
    await jest.advanceTimersByTimeAsync(3500);
    expect(route.calls).toHaveLength(1);
    await route.answer('Ok');

    // Someone who keeps typing without sending still gets an answer within 12 s.
    sendToFil(null, 'Autre question');
    for (let i = 0; i < 16; i++) {
      await jest.advanceTimersByTimeAsync(1000);
      noteTyping(null);
    }
    expect(route.calls).toHaveLength(2);
  });

  it('answers a message sent while Fil was answering right after, and keeps question-answer order', async () => {
    const route = mockRoute();
    sendToFil(null, 'Premier', { now: true });
    await jest.advanceTimersByTimeAsync(0);
    expect(route.calls).toHaveLength(1);

    sendToFil(null, 'Deuxième');
    await jest.advanceTimersByTimeAsync(ASK_WAIT_MS * 2);
    expect(route.calls).toHaveLength(1); // never two answers at once in one chat

    await route.answer('Réponse au premier');
    expect(texts()).toEqual(['user: Premier', 'fil: Réponse au premier', 'user: Deuxième']);
    // Its time never reads later than the message under it.
    const [, answer, second] = threadOf(useHistoryStore.getState().chat, null);
    expect(answer!.at <= second!.at).toBe(true);
    expect(status()).toBe('waiting');

    await jest.advanceTimersByTimeAsync(ASK_WAIT_MS);
    expect(route.calls).toHaveLength(2);
    expect(route.calls[1]?.question).toBe('Deuxième');
    expect(route.calls[1]?.history).toEqual([
      { role: 'user', text: 'Premier' },
      { role: 'fil', text: 'Réponse au premier' },
    ]);
    await route.answer('Réponse au deuxième');
    expect(texts()).toEqual(['user: Premier', 'fil: Réponse au premier', 'user: Deuxième', 'fil: Réponse au deuxième']);
  });

  it('keeps one memory per person: each chat only sees its own history, plus that person’s profile and messages', async () => {
    const route = mockRoute();
    const people = usePeopleStore.getState();
    const camille = people.addPerson({ name: 'Camille', source: 'hinge' });
    const jordan = people.addPerson({ name: 'Jordan', source: 'tinder' });
    people.addMessages(camille, [{ id: 'm1', from: 'them', text: 'Tu grimpes ?', at: new Date().toISOString(), timeKnown: true, source: 'manual' }]);

    sendToFil(camille, 'Elle aime l’escalade', { now: true });
    await jest.advanceTimersByTimeAsync(0);
    // Two chats can wait for Fil at the same time without mixing.
    sendToFil(jordan, 'Il répond lentement', { now: true });
    await jest.advanceTimersByTimeAsync(0);
    expect(route.calls).toHaveLength(2);
    await route.answer('Pour Camille');
    await route.answer('Pour Jordan');

    sendToFil(camille, 'Je lui propose quoi ?', { now: true });
    await jest.advanceTimersByTimeAsync(0);
    const call = route.calls[2];
    expect(call?.person?.name).toBe('Camille');
    expect(call?.transcript).toEqual([{ from: 'them', text: 'Tu grimpes ?' }]);
    expect(call?.history).toEqual([
      { role: 'user', text: 'Elle aime l’escalade' },
      { role: 'fil', text: 'Pour Camille' },
    ]);
    expect(texts(jordan)).toEqual(['user: Il répond lentement', 'fil: Pour Jordan']);
    expect(texts(null)).toEqual([]);

    // The general chat knows nothing about either.
    sendToFil(null, 'Question générale', { now: true });
    await jest.advanceTimersByTimeAsync(0);
    expect(route.calls[3]).toMatchObject({ person: null, transcript: [], history: [] });

    // Deleting a person deletes their chat with Fil too.
    await deletePerson(camille);
    expect(texts(camille)).toEqual([]);
    expect(texts(jordan)).toHaveLength(2);
  });

  it('drops an answer for a chat that was cleared meanwhile', async () => {
    const route = mockRoute();
    sendToFil(null, 'Question', { now: true });
    await jest.advanceTimersByTimeAsync(0);
    stopChat(null);
    useHistoryStore.getState().clearChat(null);
    await route.answer('Trop tard');
    expect(texts()).toEqual([]);
    expect(status()).toBe('idle');
  });

  it('keeps the message after an error and answers it on retry, or with the next message', async () => {
    const route = mockRoute();
    sendToFil(null, 'Question', { now: true });
    await jest.advanceTimersByTimeAsync(0);
    await route.answer({ status: 503, body: { ok: false, error: { code: 'overloaded', message: 'busy', retryable: true } } });
    expect(status()).toBe('error');
    expect(texts()).toEqual(['user: Question']);

    answerNow(null);
    await jest.advanceTimersByTimeAsync(0);
    expect(route.calls[1]?.question).toBe('Question');
    await route.answer({ status: 503, body: { ok: false, error: { code: 'overloaded', message: 'busy', retryable: true } } });

    // Writing again sends both: nothing the user wrote is left unanswered.
    sendToFil(null, 'Tu es là ?');
    await jest.advanceTimersByTimeAsync(ASK_WAIT_MS);
    expect(route.calls[2]?.question).toBe('Question\nTu es là ?');
    await route.answer('Oui, désolé !');
    expect(texts()).toEqual(['user: Question', 'user: Tu es là ?', 'fil: Oui, désolé !']);
  });

  it('ignores a double tap but keeps a real repeat', async () => {
    mockRoute();
    sendToFil(null, 'Merci');
    sendToFil(null, 'Merci');
    expect(texts()).toEqual(['user: Merci']);
    await jest.advanceTimersByTimeAsync(2500);
    sendToFil(null, 'Merci');
    expect(texts()).toEqual(['user: Merci', 'user: Merci']);
  });

  it('answers a refused message with a word from Fil, and never sends it again', async () => {
    const route = mockRoute();
    sendToFil(null, 'Un truc interdit', { now: true });
    await jest.advanceTimersByTimeAsync(0);
    await route.answer({ status: 422, body: { ok: false, error: { code: 'refused', message: 'no', retryable: false } } });
    expect(status()).toBe('idle');
    const notice = threadOf(useHistoryStore.getState().chat, null)[1];
    expect(notice).toMatchObject({ role: 'fil', notice: true });

    sendToFil(null, 'Autre chose', { now: true });
    await jest.advanceTimersByTimeAsync(0);
    // Neither the refused message nor Fil's word goes back to the AI.
    expect(route.calls[1]).toMatchObject({ question: 'Autre chose', history: [] });
  });

  it('retries on its own when the network or the app comes back, once', async () => {
    const route = mockRoute();
    sendToFil(null, 'Question', { now: true });
    await jest.advanceTimersByTimeAsync(0);
    await route.answer({ status: 504, body: { ok: false, error: { code: 'timeout', message: 'slow', retryable: true } } });
    expect(status()).toBe('error');

    retryStalled();
    await jest.advanceTimersByTimeAsync(0);
    expect(route.calls).toHaveLength(2);
    await route.answer({ status: 504, body: { ok: false, error: { code: 'offline', message: 'offline', retryable: true } } });
    retryStalled();
    await jest.advanceTimersByTimeAsync(0);
    expect(route.calls).toHaveLength(2); // once: no retry loop

    // A quota error isn't retried on its own: it would fail the same way.
    sendToFil(null, 'Encore', { now: true });
    await jest.advanceTimersByTimeAsync(0);
    await route.answer({ status: 429, body: { ok: false, error: { code: 'quota_exceeded', message: 'quota', retryable: false } } });
    retryStalled();
    await jest.advanceTimersByTimeAsync(0);
    expect(route.calls).toHaveLength(3);
  });

  it('listens for the network and the app coming back as soon as the chat is used', () => {
    /* eslint-disable @typescript-eslint/no-require-imports -- a fresh copy of the engine, to see it subscribe */
    jest.isolateModules(() => {
      const netinfo = require('@react-native-community/netinfo');
      const net = jest.spyOn(netinfo.default ?? netinfo, 'addEventListener');
      const app = jest.spyOn(require('react-native').AppState, 'addEventListener');
      const engine = require('../askEngine') as typeof import('../askEngine');
      const before = { net: net.mock.calls.length, app: app.mock.calls.length };
      engine.sendToFil(null, 'Salut');
      engine.sendToFil(null, 'Encore');
      // Subscribed once, however many messages.
      expect(net.mock.calls.length - before.net).toBe(1);
      expect(app.mock.calls.length - before.app).toBe(1);
      engine.resetAskEngine();
    });
    /* eslint-enable @typescript-eslint/no-require-imports */
  });

  it('answers a recent message left without an answer when the chat reopens, not an old one', async () => {
    const route = mockRoute();
    useHistoryStore.getState().addChat({ role: 'user', text: 'Récent' });
    resumeChat(null);
    await jest.advanceTimersByTimeAsync(0);
    expect(route.calls).toHaveLength(1);
    await route.answer('Me voilà');

    useHistoryStore.setState({ chat: [{ id: 'old', role: 'user', text: 'Vieux', at: new Date(Date.now() - 2 * 3600_000).toISOString() }] });
    resumeChat(null);
    await jest.advanceTimersByTimeAsync(0);
    expect(route.calls).toHaveLength(1);
  });

  it('keeps each chat to its newest turns without touching the others', () => {
    const history = useHistoryStore.getState();
    history.addChat({ role: 'user', text: 'general' });
    for (let i = 0; i < MAX_THREAD + 5; i++) history.addChat({ role: 'user', text: `p${i}`, personId: 'p1' });
    expect(threadOf(useHistoryStore.getState().chat, 'p1')).toHaveLength(MAX_THREAD);
    expect(threadOf(useHistoryStore.getState().chat, 'p1')[0]?.text).toBe('p5');
    expect(threadOf(useHistoryStore.getState().chat, null)).toHaveLength(1);
  });

  it('never builds a request the server would reject: long fields clamped, empty messages left out', () => {
    const id = usePeopleStore.getState().addPerson({ name: 'N'.repeat(120), source: 'hinge' });
    usePeopleStore.getState().addMessages(id, [
      { id: 'a', from: 'them', text: '   ', at: new Date().toISOString(), timeKnown: true, source: 'manual' },
      { id: 'b', from: 'me', text: 'Salut', at: new Date().toISOString(), timeKnown: true, source: 'manual' },
    ]);
    const p = usePeopleStore.getState().people.find((x) => x.id === id)!;
    const req = { task: 'ask', question: 'x', history: [], person: personContext({ ...p, memories: [{ id: 'mem', text: 'm'.repeat(500), important: true }] } as never, 'talking'), transcript: transcriptOf(p), style: { humor: 0.5, flirt: 0.5, directness: 0.5, length: 'short', emoji: 'light', tone: 'warm', favoriteStyle: null, objective: 'relationship', language: 'fr' } };
    expect(AIRequestSchema.safeParse(req).success).toBe(true);
    expect(req.transcript).toEqual([{ from: 'me', text: 'Salut' }]);
  });

  it('adds what the user tells Fil about a person to their profile, once, and never from the general chat', async () => {
    const route = mockRoute();
    const people = usePeopleStore.getState();
    const camille = people.addPerson({ name: 'Camille', source: 'hinge' });
    people.addMemories(camille, [{ text: 'Fait de l’escalade', category: 'interests' }]);
    const reply = (remember: { text: string; category: string }[]) => ({ status: 200, body: { ok: true, data: { answer: 'Noté !', suggestions: [], remember } } });

    sendToFil(camille, 'Elle est infirmière et adore le jazz', { now: true });
    await jest.advanceTimersByTimeAsync(0);
    await route.answer(reply([
      { text: 'Infirmière', category: 'work' },
      { text: 'Adore le jazz', category: 'interests' },
      { text: 'fait de l’escalade', category: 'interests' }, // already known
    ]));
    const memories = () => usePeopleStore.getState().people.find((p) => p.id === camille)!.memories.map((m) => m.text);
    expect(memories()).toEqual(expect.arrayContaining(['Infirmière', 'Adore le jazz', 'Fait de l’escalade']));
    expect(memories()).toHaveLength(3);
    const answer = threadOf(useHistoryStore.getState().chat, camille)[1];
    expect(answer?.remembered).toEqual(['Infirmière', 'Adore le jazz']);
    // The memory counts as AI work on the profile.
    expect(usePeopleStore.getState().people.find((p) => p.id === camille)!.memories[0]?.source).toBe('ai');

    sendToFil(null, 'Mon pote est pompier', { now: true });
    await jest.advanceTimersByTimeAsync(0);
    await route.answer(reply([{ text: 'Pompier', category: 'work' }]));
    expect(memories()).toHaveLength(3);
    expect(threadOf(useHistoryStore.getState().chat, null)[1]?.remembered).toBeUndefined();
  });

  it('forgets drafts and stops answers when chats are erased: one chat, a person, or everything', async () => {
    const route = mockRoute();
    const camille = usePeopleStore.getState().addPerson({ name: 'Camille', source: 'hinge' });
    saveDraft(null, 'brouillon général');
    saveDraft(camille, 'brouillon Camille');

    useHistoryStore.getState().clearChat(null);
    expect(draftOf(null)).toBe('');
    expect(draftOf(camille)).toBe('brouillon Camille');

    sendToFil(camille, 'Question', { now: true });
    await jest.advanceTimersByTimeAsync(0);
    expect(status(camille)).toBe('loading');
    await deletePerson(camille);
    expect(status(camille)).toBe('idle');
    expect(draftOf(camille)).toBe('');
    await route.answer('Trop tard');
    expect(useHistoryStore.getState().chat).toEqual([]);

    // "Clear Fil's history" in Privacy, or deleting all data.
    saveDraft(null, 'secret');
    sendToFil(null, 'Autre', { now: true });
    await jest.advanceTimersByTimeAsync(0);
    useHistoryStore.getState().reset();
    expect(draftOf(null)).toBe('');
    expect(useAskStore.getState().threads).toEqual({});
    await route.answer('Trop tard');
    expect(useHistoryStore.getState().chat).toEqual([]);
  });

  it('spots saved people named in a message, whatever the case or accents, and only whole names', () => {
    const people = [{ name: 'Inès' }, { name: 'Jo' }, { name: 'Marie-Anne' }];
    expect(mentionedPeople('Tu sais ce que INES aime ?', people).map((p) => p.name)).toEqual(['Inès']);
    expect(mentionedPeople('Jordan et Joanna', people)).toEqual([]);
    expect(mentionedPeople('et marie-anne, elle ?', people).map((p) => p.name)).toEqual(['Marie-Anne']);
  });

  it('reads the language of the user’s message, and leaves unclear ones to the app language', async () => {
    expect(messageLanguage('What should I text after the date?')).toBe('en');
    expect(messageLanguage('Je m’habille comment pour jeudi ?')).toBe('fr');
    expect(messageLanguage('C’est quel jour mon date déjà ?')).toBe('fr');
    expect(messageLanguage('Is it okay to double text?')).toBe('en');
    expect(messageLanguage('ok')).toBeNull();
    expect(messageLanguage('😂😂')).toBeNull();
    expect(messageLanguage('fdgdfg sdfsdf')).toBeNull();

    const route = mockRoute();
    sendToFil(null, 'How do I ask her out?', { now: true });
    await jest.advanceTimersByTimeAsync(0);
    expect((route.calls[0] as unknown as { style: { language: string } }).style.language).toBe('en');
  });

  it('tells Fil how to address the user, and changes as soon as they change it', async () => {
    const base = { task: 'ask', question: 'Je stresse', history: [], person: null };
    const prompt = () => buildUserPrompt(AIRequestSchema.parse({ ...base, style: styleContext(useProfileStore.getState().profile) }));
    expect(prompt()).toContain("the user's gender is not given");
    useProfileStore.getState().update({ gender: 'woman' });
    expect(prompt()).toContain('the user is a woman');
    useProfileStore.getState().update({ gender: 'man' });
    expect(prompt()).toContain('the user is a man');
    // Requests from an older app (no gender at all) are still accepted.
    const style = { humor: 0.5, flirt: 0.5, directness: 0.5, length: 'short', emoji: 'light', tone: 'warm', favoriteStyle: null, objective: 'relationship', language: 'fr' };
    expect(AIRequestSchema.safeParse({ ...base, style }).success).toBe(true);
  });

  it('cleans markdown out of answers', () => {
    expect(plainText('## Conseil\n\n\n**Respire** et * reste toi-même\n* sois `curieux`')).toBe('Conseil\n\nRespire et * reste toi-même\n- sois curieux');
  });
});

describe('Ask Fil request', () => {
  const style = { humor: 0.5, flirt: 0.5, directness: 0.5, length: 'short', emoji: 'light', tone: 'warm', favoriteStyle: null, objective: 'relationship', language: 'fr' };

  it('still accepts a request from an older app without the conversation', () => {
    const parsed = AIRequestSchema.parse({ task: 'ask', question: 'Salut', history: [], person: null, style });
    expect(parsed).toMatchObject({ transcript: [] });
  });

  it('gives Fil the person, their conversation, the chat so far and every new message', () => {
    const req = AIRequestSchema.parse({
      task: 'ask',
      question: 'Salut\nTu penses quoi ?',
      history: [
        { role: 'user', text: 'Elle aime le jazz' },
        { role: 'fil', text: 'Noté !' },
      ],
      person: { name: 'Camille', stage: 'Talking', channel: 'Hinge', memories: ['Aime le jazz'], notes: '' },
      transcript: [{ from: 'them', text: 'On se voit jeudi ?' }],
      style,
    });
    const prompt = buildUserPrompt(req);
    expect(prompt).toContain('Name: Camille');
    expect(prompt).toContain('Camille: On se voit jeudi ?');
    expect(prompt).toContain('User: Elle aime le jazz\nFil: Noté !');
    expect(prompt).toContain('oldest first:\nSalut\nTu penses quoi ?');
    expect(prompt).toContain('several messages in a row');
    expect(prompt).not.toContain('\n\n\n\n');
  });
});
