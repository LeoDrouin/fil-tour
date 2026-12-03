/**
 * A crowded app: dozens of people (namesakes, very long names, archived ones,
 * dates, chats with Fil), every page opened, then someone deleted, from the
 * outside and while their own pages are open. Nothing crashes, nothing logs an
 * error, nothing of the deleted person is left anywhere, and nobody else loses
 * anything. Each chat with Fil only ever shows its own messages.
 */
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { Message } from '@/domain/types';
import { resetAskEngine, saveDraft } from '@/features/ask/askEngine';
import { deleteAllData, deletePerson } from '@/state/actions';
import { useDatesStore } from '@/state/datesStore';
import { threadOf, useHistoryStore } from '@/state/historyStore';
import { useIntroStore } from '@/state/introStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { useToastStore } from '@/state/toastStore';
import { makeId } from '@/utils/id';
import { t } from '@/i18n';

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(() => Promise.resolve({ ok: false, reason: 'cancelled', message: '' })),
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));
jest.mock('@/services/calendar', () => ({ addToCalendar: jest.fn(() => Promise.resolve('canceled')) }));

jest.setTimeout(120_000);

const MIN = 60_000;
const DAY = 86_400_000;
const LONG = 'Maximilienne-Alexandrine de la Fontaine-Beauregard';

const logged: string[] = [];
const IGNORED = [/not wrapped in act/, /configured linking in multiple places/];

const m = (from: 'me' | 'them', minutesAgo: number, text: string): Message => ({
  id: makeId('m'),
  from,
  text,
  at: new Date(Date.now() - minutesAgo * MIN).toISOString(),
  timeKnown: true,
  source: 'manual',
});

/** Varied threads: their turn, my turn, warm, fading, silent, empty. */
const thread = (i: number): Message[] => {
  switch (i % 5) {
    case 0:
      return [m('me', 300, 'Salut, ça va ?'), m('them', 200, 'Super et toi ? Tu fais quoi ce weekend ?')];
    case 1:
      return [m('them', 600, 'Hello !'), m('me', 500, 'Hey, bien et toi ?')];
    case 2:
      return Array.from({ length: 12 }, (_, k) => m(k % 2 ? 'them' : 'me', 2000 - k * 60, k % 2 ? 'Haha trop bien, raconte-moi tout ! 😄' : 'Et toi, ta semaine ?'));
    case 3:
      return [m('me', 9 * 1440, 'On se voit quand ?'), m('them', 8 * 1440, 'bof'), m('me', 3 * 1440, 'Hey ?')];
    default:
      return [];
  }
};

const ids: Record<string, string> = {};

function seed(): void {
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
  const people = usePeopleStore.getState();
  const dates = useDatesStore.getState();
  const history = useHistoryStore.getState();

  for (let i = 0; i < 36; i++) {
    const id = people.addPerson({ name: `Personne ${i + 1}`, source: i % 2 ? 'tinder' : 'hinge' });
    people.addMessages(id, thread(i));
    if (i % 7 === 0) people.setArchived(id, true);
    if (i % 4 === 0) dates.addDate({ personId: id, at: new Date(Date.now() + (i + 2) * DAY).toISOString(), activity: 'Verre', place: 'Bar', notes: '' });
  }
  // Namesakes and a very long name.
  ids.camilleA = people.addPerson({ name: 'Camille', source: 'hinge' });
  ids.camilleB = people.addPerson({ name: 'Camille', source: 'bumble' });
  people.addMessages(ids.camilleA, thread(0));
  people.addMessages(ids.camilleB, thread(2));
  ids.long = people.addPerson({ name: LONG, source: 'hinge' });
  people.addMessages(ids.long, thread(0));
  dates.addDate({ personId: ids.long, at: new Date(Date.now() + DAY / 2).toISOString(), activity: 'Restaurant au bord du canal Saint-Martin', place: 'Le Comptoir Général, 80 Quai de Jemmapes', notes: '' });

  // The person who will be deleted: a bit of everything.
  ids.zoe = people.addPerson({ name: 'Zoé', source: 'hinge' });
  people.addMessages(ids.zoe, thread(0));
  people.addMemories(ids.zoe, [{ text: 'Adore le jazz', category: 'interests' }]);
  ids.zoeDate = dates.addDate({ personId: ids.zoe, at: new Date(Date.now() + DAY).toISOString(), activity: 'Concert Zoé', place: 'Sunset', notes: '' });
  ids.zoeDone = dates.addDate({ personId: ids.zoe, at: new Date(Date.now() - 2 * DAY).toISOString(), activity: 'Ciné Zoé', place: 'MK2', notes: '' });
  dates.completeDate(ids.zoeDone, { vibe: 5, again: 'yes', notes: 'Top' });
  history.log({ kind: 'reply', title: 'Répondre · Zoé', personId: ids.zoe, texts: ['Texte pour Zoé'] });
  history.toggleFavorite('Favori pour Zoé', ids.zoe);
  history.addChat({ role: 'user', text: 'Question sur Zoé', personId: ids.zoe });
  history.addChat({ role: 'fil', text: 'Réponse sur Zoé', personId: ids.zoe });
  saveDraft(ids.zoe, 'Brouillon pour Zoé');

  // Someone else's things, which must survive.
  history.log({ kind: 'reply', title: 'Répondre · Camille', personId: ids.camilleA, texts: ['Texte pour Camille'] });
  history.addChat({ role: 'user', text: 'Question sur Camille A', personId: ids.camilleA });
  history.addChat({ role: 'fil', text: 'Réponse sur Camille A', personId: ids.camilleA });
  history.addChat({ role: 'user', text: 'Question sur Camille B', personId: ids.camilleB });
  history.addChat({ role: 'user', text: 'Question générale', personId: undefined });
  history.addChat({ role: 'fil', text: 'Réponse générale', personId: undefined });
}

const PAGES = ['/', '/people', '/fil', '/radar', '/dates', '/you', '/history', '/insights', '/brief', '/ask', '/badges', '/goals', '/decode', '/wrapped'];
const SCREEN_ID: Record<string, string> = { '/': 'screen-home', '/people': 'screen-people', '/fil': 'screen-fil', '/radar': 'screen-radar', '/dates': 'screen-dates', '/decode': 'screen-decode', '/wrapped': 'screen-wrapped', '/you': 'screen-you', '/history': 'screen-history', '/insights': 'screen-insights', '/ask': 'screen-ask' };

async function open(url: string) {
  const view = renderRouter('./app', { initialUrl: url });
  const id = SCREEN_ID[url];
  if (id) expect(await screen.findByTestId(id)).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });
  return view;
}

beforeEach(async () => {
  logged.length = 0;
  resetAskEngine();
  await deleteAllData();
  useToastStore.getState().dismiss();
  seed();
  for (const level of ['error', 'warn'] as const) {
    jest.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      const line = args.map(String).join(' ');
      if (!IGNORED.some((re) => re.test(line))) logged.push(`${level}: ${line.slice(0, 300)}`);
    });
  }
});
afterEach(() => {
  resetAskEngine();
  jest.restoreAllMocks();
});

it('opens every page with 40 people without an error, and the home page stays short', async () => {
  for (const url of PAGES) {
    const view = await open(url);
    if (url === '/') {
      // The home list is a short to-do, never the whole address book.
      expect(screen.queryAllByTestId(/^needs-/).length).toBeLessThanOrEqual(6);
      expect(screen.getByTestId('next-date-card')).toBeTruthy();
    }
    if (url === '/people') {
      // Every active person has a row (archived ones folded away), namesakes both shown.
      expect(screen.getAllByTestId('person-row-Camille')).toHaveLength(2);
      expect(screen.getByTestId(`person-row-${LONG}`)).toBeTruthy();
      expect(screen.queryByTestId('person-row-Personne 1')).toBeNull(); // archived
    }
    if (url === '/ask') {
      // One chip per active person, namesakes apart.
      expect(screen.getByTestId(`ask-thread-${ids.camilleA}`)).toBeTruthy();
      expect(screen.getByTestId(`ask-thread-${ids.camilleB}`)).toBeTruthy();
    }
    view.unmount();
  }
  expect(logged).toEqual([]);
});

it('deleting someone removes them from every page, and leaves everyone else untouched', async () => {
  const before = {
    people: usePeopleStore.getState().people.length,
    dates: useDatesStore.getState().dates.filter((d) => d.personId !== ids.zoe).length,
    camilleChat: threadOf(useHistoryStore.getState().chat, ids.camilleA).length,
    general: threadOf(useHistoryStore.getState().chat, null).length,
  };

  deletePerson(ids.zoe!);

  expect(usePeopleStore.getState().people).toHaveLength(before.people - 1);
  expect(useDatesStore.getState().dates.some((d) => d.personId === ids.zoe)).toBe(false);
  expect(useDatesStore.getState().dates).toHaveLength(before.dates);
  expect(useHistoryStore.getState().entries.some((e) => e.personId === ids.zoe)).toBe(false);
  expect(useHistoryStore.getState().favorites.some((f) => f.personId === ids.zoe)).toBe(false);
  expect(threadOf(useHistoryStore.getState().chat, ids.zoe)).toHaveLength(0);
  expect(threadOf(useHistoryStore.getState().chat, ids.camilleA)).toHaveLength(before.camilleChat);
  expect(threadOf(useHistoryStore.getState().chat, null)).toHaveLength(before.general);
  expect(useHistoryStore.getState().entries.some((e) => e.personId === ids.camilleA)).toBe(true);

  for (const url of PAGES) {
    const view = await open(url);
    expect(screen.queryAllByText(/Zoé/)).toHaveLength(0);
    view.unmount();
  }
  // Past dates folded on the Dates tab: unfolded, still nothing of her.
  const view = await open('/dates');
  const toggle = screen.queryByTestId('dates-past-toggle');
  if (toggle) fireEvent.press(toggle);
  expect(screen.queryAllByText(/Zoé/)).toHaveLength(0);
  view.unmount();

  // Her pages, opened from an old link or notification, say she's gone instead of crashing.
  for (const url of [`/person/${ids.zoe}`, `/person/${ids.zoe}/conversation`, `/person/${ids.zoe}/signals`, `/person/${ids.zoe}/timeline`, `/person/${ids.zoe}/memories`, `/person/${ids.zoe}/edit`]) {
    const v = renderRouter('./app', { initialUrl: url });
    expect(await screen.findByText(t('common.personNotFound'))).toBeTruthy();
    v.unmount();
  }
  for (const url of [`/date/${ids.zoeDate}`, `/date/confirm?id=${ids.zoeDate}`]) {
    const v = renderRouter('./app', { initialUrl: url });
    expect(await screen.findByText(t('date.notFound'))).toBeTruthy();
    v.unmount();
  }
  // Her chat link falls back to the general chat; her draft is gone.
  const ask = await open(`/ask?personId=${ids.zoe}`);
  expect(screen.getByText('Question générale')).toBeTruthy();
  expect(screen.getByTestId('ask-input').props.value).toBe('');
  ask.unmount();

  expect(logged).toEqual([]);
});

it('deleting someone while their pages are open: each page says so, nothing crashes', async () => {
  const pages = [() => `/person/${ids.zoe}`, () => `/person/${ids.zoe}/conversation`, () => `/person/${ids.zoe}/signals`, () => `/date/${ids.zoeDate}`];
  for (const page of pages) {
    resetAskEngine();
    await deleteAllData();
    seed();
    const url = page();
    const v = renderRouter('./app', { initialUrl: url });
    await screen.findAllByText(/Zoé/);
    await act(async () => deletePerson(ids.zoe!));
    expect(await screen.findByText(url.startsWith('/date') ? t('date.notFound') : t('common.personNotFound'))).toBeTruthy();
    v.unmount();
  }
  expect(logged).toEqual([]);
});

it('deleting someone while their chat with Fil is open switches to the general chat', async () => {
  await open(`/ask?personId=${ids.zoe}`);
  expect(screen.getByText('Question sur Zoé')).toBeTruthy();
  await act(async () => deletePerson(ids.zoe!));
  await waitFor(() => expect(screen.queryByText('Question sur Zoé')).toBeNull());
  expect(screen.getByText('Question générale')).toBeTruthy();
  expect(screen.queryByTestId(`ask-thread-${ids.zoe}`)).toBeNull();
  expect(logged).toEqual([]);
});

it('planning a date for someone deleted meanwhile does not create an invisible date', async () => {
  await open(`/date/plan?personId=${ids.zoe}`);
  const before = useDatesStore.getState().dates.length;
  await act(async () => deletePerson(ids.zoe!));
  const after = useDatesStore.getState().dates.length;
  const save = screen.queryByTestId('date-save');
  if (save) {
    await act(async () => {
      fireEvent.press(save);
      await jest.advanceTimersByTimeAsync(100);
    });
  }
  expect(useDatesStore.getState().dates.some((d) => d.personId === ids.zoe)).toBe(false);
  expect(useDatesStore.getState().dates.length).toBeLessThanOrEqual(after);
  expect(before).toBeGreaterThan(after);
  // Says who to choose, and offers the people left to choose from.
  expect(useToastStore.getState().current?.message).toBe(t('plan.chooseWho'));
  expect(screen.getByText(t('plan.step.with'))).toBeTruthy();
  expect(logged).toEqual([]);
});

it('a pasted conversation for someone deleted meanwhile is not lost: it goes to someone new', async () => {
  await open(`/import?personId=${ids.zoe}&mode=paste`);
  expect(screen.queryByTestId('target-name')).toBeNull();
  await act(async () => deletePerson(ids.zoe!));
  expect(await screen.findByTestId('target-name')).toBeTruthy();
  expect(logged).toEqual([]);
});

it('each chat with Fil shows only its own messages, namesakes included', async () => {
  await open(`/ask?personId=${ids.camilleA}`);
  expect(screen.getByText('Question sur Camille A')).toBeTruthy();
  expect(screen.queryByText('Question sur Camille B')).toBeNull();
  expect(screen.queryByText('Question générale')).toBeNull();
  expect(screen.queryByText('Question sur Zoé')).toBeNull();

  await act(async () => {
    fireEvent.press(screen.getByTestId(`ask-thread-${ids.camilleB}`));
  });
  expect(await screen.findByText('Question sur Camille B')).toBeTruthy();
  expect(screen.queryByText('Question sur Camille A')).toBeNull();

  await act(async () => {
    fireEvent.press(screen.getByTestId('ask-thread-general'));
  });
  expect(await screen.findByText('Question générale')).toBeTruthy();
  expect(screen.queryByText('Question sur Camille B')).toBeNull();
  expect(screen.queryByText('Question sur Zoé')).toBeNull();

  await act(async () => {
    fireEvent.press(screen.getByTestId(`ask-thread-${ids.zoe}`));
  });
  // Each chat keeps its own unsent draft.
  expect(screen.getByTestId('ask-input').props.value).toBe('Brouillon pour Zoé');
  expect(logged).toEqual([]);
});
