/**
 * The Ask Fil chat as the user sees it, with the AI route mocked: times and
 * days on messages, leaving mid-answer, one chat per person, messages that
 * never got an answer, refused messages, and answers landing elsewhere.
 */
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { resetAskEngine, sendToFil } from '@/features/ask/askEngine';
import { deleteAllData } from '@/state/actions';
import { threadOf, useHistoryStore } from '@/state/historyStore';
import { useIntroStore } from '@/state/introStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { useToastStore } from '@/state/toastStore';
import { clock, longDate } from '@/utils/time';

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(),
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));

jest.setTimeout(30000);

type Reply = string | { status: number; error: { code: string; message: string; retryable: boolean } };

/** The AI route; each call waits until the test answers it. */
function mockRoute() {
  const questions: string[] = [];
  const open: ((reply: Reply) => void)[] = [];
  jest.spyOn(global, 'fetch').mockImplementation(
    (_url, init) =>
      new Promise((resolve) => {
        questions.push((JSON.parse(String(init?.body)) as { question: string }).question);
        open.push((reply) =>
          resolve(
            typeof reply === 'string'
              ? new Response(JSON.stringify({ ok: true, data: { answer: reply, suggestions: ['Et si elle dit non ?', 'Et si elle dit non ?'] } }), { status: 200 })
              : new Response(JSON.stringify({ ok: false, error: reply.error }), { status: reply.status }),
          ),
        );
      }),
  );
  return {
    questions,
    /** Lets Fil's wait run out (the router's test clock is simulated), then answers the oldest call. */
    answer: async (reply: Reply) => {
      for (let i = 0; i < 100 && open.length === 0; i++) {
        await act(async () => {
          await jest.advanceTimersByTimeAsync(100);
        });
      }
      expect(open.length).toBeGreaterThan(0);
      await act(async () => {
        open.shift()?.(reply);
        await jest.advanceTimersByTimeAsync(0);
      });
    },
  };
}

const general = () => threadOf(useHistoryStore.getState().chat, null).map((turn) => turn.text);

beforeEach(async () => {
  // renderRouter switches to a simulated clock; every test starts on it, so timers behave the same in all.
  jest.useFakeTimers();
  resetAskEngine();
  await deleteAllData();
  useToastStore.getState().dismiss();
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
});
afterEach(() => {
  resetAskEngine();
  jest.restoreAllMocks();
});

it('asks from the Fil tab: question with its time, Fil thinking, then the answer and follow-ups', async () => {
  const route = mockRoute();
  renderRouter('./app', { initialUrl: '/fil' });
  fireEvent.changeText(await screen.findByTestId('hub-ask'), 'Comment proposer un date ?');
  fireEvent(screen.getByTestId('hub-ask'), 'submitEditing');

  expect(await screen.findByTestId('screen-ask')).toBeTruthy();
  expect(await screen.findByText('Comment proposer un date ?')).toBeTruthy();
  const asked = threadOf(useHistoryStore.getState().chat, null)[0];
  expect(screen.getByText(clock(asked?.at ?? ''))).toBeTruthy();
  expect(screen.getByText('Today')).toBeTruthy();

  // The user can keep writing while Fil thinks.
  fireEvent.changeText(screen.getByTestId('ask-input'), 'Elle aime le jazz');
  expect(screen.getByTestId('ask-send').props.accessibilityState?.disabled).toBeFalsy();

  await route.answer('Propose un concert jazz jeudi.');
  expect(await screen.findByText('Propose un concert jazz jeudi.')).toBeTruthy();
  // Follow-ups, without duplicates.
  expect(screen.getAllByText('Et si elle dit non ?')).toHaveLength(1);
  expect(route.questions).toEqual(['Comment proposer un date ?']);
  // On screen: no toast for its own answer.
  expect(useToastStore.getState().current).toBeNull();
});

it('keeps the answer when the user leaves the chat while Fil is thinking, and says it arrived', async () => {
  const route = mockRoute();
  // (renderRouter resets the test clock, so the message is sent once the screen is up.)
  const view = renderRouter('./app', { initialUrl: '/ask' });
  await screen.findByTestId('ask-input');
  await act(async () => sendToFil(null, 'Salut', { now: true }));
  await screen.findByText('Salut');
  view.unmount();

  await route.answer('Salut toi !');
  expect(general()).toEqual(['Salut', 'Salut toi !']);
  expect(useToastStore.getState().current?.message).toBe('Fil answered you');

  renderRouter('./app', { initialUrl: '/ask' });
  expect(await screen.findByText('Salut toi !')).toBeTruthy();
  // Reopening doesn't ask again, and nothing is shown twice.
  expect(screen.getAllByText('Salut')).toHaveLength(1);
  expect(route.questions).toHaveLength(1);
  expect(screen.queryByTestId('ask-unanswered')).toBeNull();
});

it('keeps a separate chat for each person, and announces an answer from the other chat', async () => {
  const route = mockRoute();
  const camille = usePeopleStore.getState().addPerson({ name: 'Camille', source: 'hinge' });
  const history = useHistoryStore.getState();
  history.addChat({ role: 'user', text: 'Question générale' });
  history.addChat({ role: 'fil', text: 'Réponse générale' });

  const view = renderRouter('./app', { initialUrl: '/ask' });
  expect(await screen.findByText('Réponse générale')).toBeTruthy();

  fireEvent.press(screen.getByTestId(`ask-thread-${camille}`));
  fireEvent.changeText(screen.getByTestId('ask-input'), 'Elle aime le jazz');
  fireEvent.press(screen.getByTestId('ask-send'));
  expect(await screen.findByText('Elle aime le jazz')).toBeTruthy();
  expect(screen.queryByText('Réponse générale')).toBeNull();

  // Back to the general chat while Fil answers about Camille.
  fireEvent.press(screen.getByTestId('ask-thread-general'));
  expect(await screen.findByText('Réponse générale')).toBeTruthy();
  await route.answer('Noté pour Camille');
  expect(screen.queryByText('Noté pour Camille')).toBeNull();
  const shown = useToastStore.getState().current;
  expect(shown?.message).toBe('Fil answered you about Camille');

  // "See" switches to Camille's chat, right there.
  await act(async () => shown?.action?.onPress());
  expect(await screen.findByText('Noté pour Camille')).toBeTruthy();
  expect(screen.queryByText('Réponse générale')).toBeNull();

  // Opening the chat from a link to a person lands in their chat.
  view.unmount();
  renderRouter('./app', { initialUrl: `/ask?personId=${camille}` });
  expect(await screen.findByText('Noté pour Camille')).toBeTruthy();
});

it('offers to ask again for an old message Fil never answered, and dates older days', async () => {
  const route = mockRoute();
  const yesterday = new Date(Date.now() - 26 * 3600_000).toISOString();
  useHistoryStore.setState({ chat: [{ id: 'c1', role: 'user', text: 'Tu es là ?', at: yesterday }] });

  renderRouter('./app', { initialUrl: '/ask' });
  expect(await screen.findByText(longDate(yesterday))).toBeTruthy();
  const retry = await screen.findByText('Ask again');
  expect(route.questions).toHaveLength(0);

  fireEvent.press(retry);
  await route.answer('Oui, je suis là.');
  expect(await screen.findByText('Oui, je suis là.')).toBeTruthy();
  expect(screen.queryByTestId('ask-unanswered')).toBeNull();
});

it('shows an error with a retry, and never loses the message', async () => {
  const route = mockRoute();
  renderRouter('./app', { initialUrl: '/ask' });
  fireEvent.changeText(await screen.findByTestId('ask-input'), 'Question');
  fireEvent.press(screen.getByTestId('ask-send'));
  await route.answer({ status: 503, error: { code: 'overloaded', message: 'busy', retryable: true } });
  expect(await screen.findByText('Try again')).toBeTruthy();
  expect(screen.getByText('Question')).toBeTruthy();

  fireEvent.press(screen.getByText('Try again'));
  await route.answer('Me revoilà');
  expect(await screen.findByText('Me revoilà')).toBeTruthy();
  expect(general()).toEqual(['Question', 'Me revoilà']);
});

it('answers a message Fil refuses with a short word, and the chat goes on', async () => {
  const route = mockRoute();
  renderRouter('./app', { initialUrl: '/ask' });
  fireEvent.changeText(await screen.findByTestId('ask-input'), 'Un truc interdit');
  fireEvent.press(screen.getByTestId('ask-send'));
  await route.answer({ status: 422, error: { code: 'refused', message: 'no', retryable: false } });
  expect(await screen.findByText('I can’t help with that one. Ask me something else, or put it another way.')).toBeTruthy();
  expect(screen.queryByTestId('ask-unanswered')).toBeNull();

  fireEvent.changeText(screen.getByTestId('ask-input'), 'Autre chose');
  fireEvent.press(screen.getByTestId('ask-send'));
  await route.answer('Avec plaisir');
  // The refused message is not sent again.
  expect(route.questions).toEqual(['Un truc interdit', 'Autre chose']);
  expect(await screen.findByText('Avec plaisir')).toBeTruthy();
});

it('brings the user back to the latest message after scrolling up', async () => {
  mockRoute();
  useHistoryStore.setState({ chat: Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, role: i % 2 ? 'fil' : 'user', text: `Message ${i}`, at: new Date().toISOString() })) });
  renderRouter('./app', { initialUrl: '/ask' });
  const list = await screen.findByTestId('ask-list');
  expect(screen.queryByTestId('ask-latest')).toBeNull();
  fireEvent.scroll(list, { nativeEvent: { contentOffset: { y: 900 }, contentSize: { height: 3000, width: 400 }, layoutMeasurement: { height: 700, width: 400 } } });
  fireEvent.press(await screen.findByTestId('ask-latest'));
  fireEvent.scroll(list, { nativeEvent: { contentOffset: { y: 0 }, contentSize: { height: 3000, width: 400 }, layoutMeasurement: { height: 700, width: 400 } } });
  await waitFor(() => expect(screen.queryByTestId('ask-latest')).toBeNull());
});

it('keeps what the user was typing in each chat, also after leaving the screen', async () => {
  mockRoute();
  const camille = usePeopleStore.getState().addPerson({ name: 'Camille', source: 'hinge' });
  const view = renderRouter('./app', { initialUrl: '/ask' });
  fireEvent.changeText(await screen.findByTestId('ask-input'), 'Brouillon général');
  fireEvent.press(screen.getByTestId(`ask-thread-${camille}`));
  expect(screen.getByTestId('ask-input').props.value).toBe('');
  fireEvent.changeText(screen.getByTestId('ask-input'), 'Brouillon Camille');
  fireEvent.press(screen.getByTestId('ask-thread-general'));
  expect(screen.getByTestId('ask-input').props.value).toBe('Brouillon général');
  view.unmount();

  renderRouter('./app', { initialUrl: '/ask' });
  expect((await screen.findByTestId('ask-input')).props.value).toBe('Brouillon général');
  // Sending empties it for good.
  fireEvent.press(screen.getByTestId('ask-send'));
  expect(screen.getByTestId('ask-input').props.value).toBe('');
});

it('shows no leftover error once the chat was emptied', async () => {
  const route = mockRoute();
  renderRouter('./app', { initialUrl: '/ask' });
  fireEvent.changeText(await screen.findByTestId('ask-input'), 'Question');
  fireEvent.press(screen.getByTestId('ask-send'));
  await route.answer({ status: 429, error: { code: 'quota_exceeded', message: 'quota', retryable: false } });
  expect(await screen.findByText('Question')).toBeTruthy();
  await act(async () => useHistoryStore.getState().clearChat(null));
  expect(screen.queryByText('Question')).toBeNull();
  expect(screen.queryByText('Try again')).toBeNull();
  expect(screen.queryByTestId('ask-unanswered')).toBeNull();
});

it('deletes only the chat on screen, after confirmation', async () => {
  mockRoute();
  const camille = usePeopleStore.getState().addPerson({ name: 'Camille', source: 'hinge' });
  const history = useHistoryStore.getState();
  history.addChat({ role: 'user', text: 'Question générale' });
  history.addChat({ role: 'fil', text: 'Réponse générale' });
  history.addChat({ role: 'user', text: 'Sur Camille', personId: camille });
  history.addChat({ role: 'fil', text: 'Réponse Camille', personId: camille });

  renderRouter('./app', { initialUrl: '/ask' });
  await screen.findByText('Réponse générale');
  // Cancelling keeps everything.
  fireEvent.press(screen.getByTestId('ask-clear'));
  fireEvent.press(await screen.findByText('Cancel'));
  expect(screen.getByText('Réponse générale')).toBeTruthy();

  fireEvent.press(screen.getByTestId('ask-clear'));
  fireEvent.press(await screen.findByTestId('confirm-accept'));
  await waitFor(() => expect(screen.queryByText('Réponse générale')).toBeNull());
  expect(screen.queryByTestId('ask-clear')).toBeNull();
  // Back to the empty chat: starters again.
  expect(screen.getByText('How do I ask someone out without it being awkward?')).toBeTruthy();

  fireEvent.press(screen.getByTestId(`ask-thread-${camille}`));
  expect(await screen.findByText('Réponse Camille')).toBeTruthy();
});

it('opens the chat about someone from their page, and shows what Fil added to their profile', async () => {
  const route = mockRoute();
  const camille = usePeopleStore.getState().addPerson({ name: 'Camille', source: 'hinge' });
  renderRouter('./app', { initialUrl: `/person/${camille}` });
  fireEvent.press(await screen.findByTestId('qa-ask'));
  expect(await screen.findByTestId('screen-ask')).toBeTruthy();
  expect(screen.getByText('Fil knows your messages with Camille and what you noted about them. Ask anything.')).toBeTruthy();

  fireEvent.changeText(screen.getByTestId('ask-input'), 'Elle adore le jazz');
  fireEvent.press(screen.getByTestId('ask-send'));
  await route.answer('Super, note ça.');
  expect(await screen.findByText('Super, note ça.')).toBeTruthy();
  expect(threadOf(useHistoryStore.getState().chat, camille)).toHaveLength(2);
  expect(threadOf(useHistoryStore.getState().chat, null)).toHaveLength(0);
});

it('offers the chat about someone saved when the general chat names them', async () => {
  const route = mockRoute();
  const camille = usePeopleStore.getState().addPerson({ name: 'Camille', source: 'hinge' });
  usePeopleStore.getState().addPerson({ name: 'Jordan', source: 'tinder' });
  renderRouter('./app', { initialUrl: '/ask' });
  fireEvent.changeText(await screen.findByTestId('ask-input'), 'Tu sais ce que camille aime ?');
  fireEvent.press(screen.getByTestId('ask-send'));
  await route.answer('Je ne sais pas ici.');
  // Only the person named, once Fil has answered.
  fireEvent.press(await screen.findByTestId(`ask-open-${camille}`));
  expect(screen.queryByText('Je ne sais pas ici.')).toBeNull();
  expect(screen.getByText('Fil knows your messages with Camille and what you noted about them. Ask anything.')).toBeTruthy();
});

it('lets someone already signed up say how Fil should address them, in Your voice', async () => {
  renderRouter('./app', { initialUrl: '/settings/style' });
  fireEvent.press(await screen.findByTestId('gender-man'));
  expect(useProfileStore.getState().profile.gender).toBe('man');
  fireEvent.press(screen.getByTestId('gender-woman'));
  expect(useProfileStore.getState().profile.gender).toBe('woman');
  // Tapping the current choice again clears it.
  fireEvent.press(screen.getByTestId('gender-woman'));
  expect(useProfileStore.getState().profile.gender).toBeUndefined();
});
