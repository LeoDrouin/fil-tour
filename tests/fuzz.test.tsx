/**
 * Random but reproducible situations, many of them: odd names (emoji, empty
 * after trimming, very long, namesakes), messages from years ago, from the
 * future (phone clock or time zone), all at the same second, empty, huge;
 * dates in every state; people archived, renamed, moved, deleted. After each
 * round every page is opened. Nothing may crash, log an error, or show a
 * broken text (NaN, undefined, Invalid Date, an untranslated {placeholder}).
 */
import { act, renderRouter, screen } from 'expo-router/testing-library';
import type { AppSource, Message, Person } from '@/domain/types';
import { readAll } from '@/domain/reading';
import { buildBrief } from '@/domain/brief';
import { deriveFilPresence } from '@/domain/filMood';
import { buildInsights } from '@/domain/insights';
import { buildWeekGoals } from '@/domain/goals';
import { planNotifications } from '@/domain/notifyPlan';
import { buildTimeline } from '@/domain/timeline';
import { initials } from '@/domain/text';
import { resetAskEngine } from '@/features/ask/askEngine';
import { deleteAllData, deletePerson } from '@/state/actions';
import { useDatesStore } from '@/state/datesStore';
import { useHistoryStore } from '@/state/historyStore';
import { useIntroStore } from '@/state/introStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { useToastStore } from '@/state/toastStore';
import { setLanguage } from '@/i18n';

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(() => Promise.resolve({ ok: false, reason: 'cancelled', message: '' })),
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));
jest.mock('@/services/calendar', () => ({ addToCalendar: jest.fn(() => Promise.resolve('canceled')) }));

jest.setTimeout(600_000);

/* ------------------------------ random, seeded ------------------------------ */

let state = 1;
const rand = () => {
  state = (state * 1103515245 + 12345) % 2147483648;
  return state / 2147483648;
};
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));

const MIN = 60_000;
const DAY = 86_400_000;

const NAMES = ['Camille', 'Camille', 'Inès', '🌸 Lily', '😀', 'Zoé', 'Jean-Baptiste', 'Maximilienne-Alexandrine de la Fontaine-Beauregard', 'Al', 'O\'Brien', 'Ana María', 'Lou', 'X', '李娜', 'Rose', 'Sam (Bumble)', 'Léa 2'];
const TEXTS = ['Salut', 'ça va ?', '', '   ', 'Haha 😂😂', 'On se voit samedi ?', 'ok', '🔥', 'x'.repeat(3000), 'Tu fais quoi ce soir ? 😏', 'Bonne nuit !', 'https://example.com', 'Je pense à toi', '?', '!!!', 'Ah et le resto de vendredi, c’était trop bien'];
const SOURCES: AppSource[] = ['hinge', 'tinder', 'bumble', 'whatsapp', 'imessage', 'instagram', 'other'];

function randomAt(base: number): string {
  switch (int(0, 9)) {
    case 0:
      return new Date(base - int(200, 900) * DAY).toISOString(); // years ago
    case 1:
      return new Date(base + int(1, 3000) * MIN).toISOString(); // in the future
    case 2:
      return new Date(base).toISOString(); // right now
    default:
      return new Date(base - int(1, 30 * 24 * 60) * MIN).toISOString();
  }
}

let mid = 0;
function randomMessages(base: number): Message[] {
  const n = pick([0, 1, 2, 5, 12, 40, 400]);
  const sameSecond = rand() < 0.15 ? randomAt(base) : null;
  return Array.from({ length: n }, () => ({
    id: `fm${++mid}`,
    from: rand() < 0.5 ? 'me' : 'them',
    text: pick(TEXTS),
    at: sameSecond ?? randomAt(base),
    timeKnown: rand() < 0.8,
    source: 'manual' as const,
  }));
}

/* ------------------------------ broken text scan ------------------------------ */

const BROKEN = /NaN|undefined|Invalid Date|\bnull\b|\{\{?\w+\}?\}|�|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

function brokenStrings(value: unknown, path = '', out: string[] = []): string[] {
  if (typeof value === 'string') {
    // Message texts are the user's own; the long one is just long.
    if (BROKEN.test(value)) out.push(`${path}: ${value.slice(0, 120)}`);
  } else if (typeof value === 'number') {
    if (!Number.isFinite(value)) out.push(`${path}: ${value}`);
  } else if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) out.push(`${path}: Invalid Date`);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => brokenStrings(v, `${path}[${i}]`, out));
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (k === 'person' || k === 'messages') continue; // input data, not output
      brokenStrings(v, `${path}.${k}`, out);
    }
  }
  return out;
}

function renderedText(node: unknown, out: string[] = []): string[] {
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => renderedText(n, out));
  else if (node && typeof node === 'object' && 'children' in node) renderedText((node as { children: unknown }).children, out);
  return out;
}

/* ------------------------------------ setup ----------------------------------- */

const logged: string[] = [];
const IGNORED = [/not wrapped in act/, /configured linking in multiple places/];

beforeEach(async () => {
  logged.length = 0;
  resetAskEngine();
  await deleteAllData();
  useToastStore.getState().dismiss();
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
  for (const level of ['error', 'warn'] as const) {
    jest.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      const line = args.map(String).join(' ');
      if (!IGNORED.some((re) => re.test(line))) logged.push(`${level}: ${line.slice(0, 400)}`);
    });
  }
});
afterEach(() => {
  resetAskEngine();
  jest.restoreAllMocks();
  setLanguage('en');
});

function randomWorld(base: number): void {
  const people = usePeopleStore.getState();
  const dates = useDatesStore.getState();
  const history = useHistoryStore.getState();
  const count = pick([1, 3, 8, 25]);
  for (let i = 0; i < count; i++) {
    const id = people.addPerson({ name: pick(NAMES), source: pick(SOURCES), createdAt: randomAt(base) });
    people.addMessages(id, randomMessages(base));
    if (rand() < 0.3) people.addMemories(id, [{ text: pick(['Aime le jazz', 'Chat: Mochi', 'x'.repeat(290)]), category: pick(['interests', 'people', 'other'] as const), important: rand() < 0.5 }]);
    if (rand() < 0.15) people.setArchived(id, true);
    if (rand() < 0.2) people.setChannel(id, pick(SOURCES));
    if (rand() < 0.4) {
      const d = dates.addDate({ personId: id, at: randomAt(base), activity: pick(['', 'Verre', 'Ciné']), place: pick(['', 'Bar']), notes: '' });
      const fate = int(0, 3);
      if (fate === 1) dates.cancelDate(d);
      if (fate === 2) dates.completeDate(d, { vibe: int(1, 5) as 1 | 2 | 3 | 4 | 5, again: pick(['yes', 'maybe', 'no'] as const), notes: '' });
    }
    if (rand() < 0.3) history.log({ kind: 'reply', title: `Répondre · ${pick(NAMES)}`, personId: id, texts: [pick(TEXTS)] });
    if (rand() < 0.3) history.addChat({ role: 'user', text: pick(TEXTS) || 'Salut', personId: id });
  }
}

function randomChanges(): void {
  const all = usePeopleStore.getState().people;
  for (const p of all) {
    const r = rand();
    if (r < 0.15) deletePerson(p.id);
    else if (r < 0.25) usePeopleStore.getState().setArchived(p.id, !p.archived);
    else if (r < 0.32) usePeopleStore.getState().updatePerson(p.id, { name: pick(NAMES), source: pick(SOURCES) });
    else if (r < 0.38) usePeopleStore.getState().clearMessages(p.id);
    else if (r < 0.42 && p.messages[0]) usePeopleStore.getState().removeMessage(p.id, p.messages[0].id);
  }
}

/* ------------------------------------ tests ----------------------------------- */

it('initials never cut an emoji or a letter in half', () => {
  for (const name of NAMES.concat(['', '   ', '👩‍❤️‍👨 Couple', '🇫🇷 Paris', '👍🏽 Max', 'Lily 🌸'])) {
    expect(brokenStrings(initials(name), name)).toEqual([]);
  }
  expect(initials('🌸 Lily')).toBe('🌸');
  expect(initials('🇫🇷 Paris')).toBe('🇫🇷');
  expect(initials('👩‍❤️‍👨 Couple')).toBe('👩‍❤️‍👨');
  expect(initials('👍🏽 Max')).toBe('👍🏽');
  expect(initials('Lily 🌸')).toBe('L');
  expect(initials('Ana María')).toBe('AM');
  expect(initials('Émilie')).toBe('É');
  expect(initials('')).toBe('?');
});

it('every reading, brief, mood, insight, goal, timeline and notification stays readable, in 300 random worlds', () => {
  const now = new Date();
  const base = now.getTime();
  const style = useProfileStore.getState().profile.style;
  const prefs = { ...useProfileStore.getState().profile.notifications, enabled: true, dateReminders: true, replyNudges: true, coolingAlerts: true, filTips: true, dailyBrief: true };
  const problems: string[] = [];
  for (let round = 0; round < 300; round++) {
    state = round + 1;
    jest.clearAllMocks(); // the storage mock keeps every saved state otherwise
    usePeopleStore.getState().reset();
    useDatesStore.getState().reset();
    useHistoryStore.getState().reset();
    setLanguage(round % 2 ? 'fr' : 'en');
    randomWorld(base);
    if (round % 3 === 0) randomChanges();
    const people: Person[] = usePeopleStore.getState().people;
    const dates = useDatesStore.getState().dates;
    try {
      if (process.env.FUZZ_TRACE) process.stdout.write(`round ${round} people=${people.length}
`);
      const step = (label: string) => process.env.FUZZ_TRACE && process.stdout.write(`  ${label}
`);
      step('readAll');
      const readings = readAll(people, dates, now);
      step('brief');
      const brief = buildBrief(readings, dates, now);
      step('rest');
      const out = {
        readings: readings.map((r) => ({ signals: r.signals, ghost: r.ghost, stage: r.stage, move: r.move })),
        brief,
        presence: deriveFilPresence(readings, brief, dates, now),
        insights: buildInsights(readings, dates, style, now),
        goals: buildWeekGoals({ people, dates, aiEntries: useHistoryStore.getState().entries }, now),
        timelines: readings.map((r) => buildTimeline(r.person, dates, r.ghost, now)),
        notifications: planNotifications(readings, dates, prefs, now),
      };
      problems.push(...brokenStrings(out, `round ${round}`));
    } catch (e) {
      problems.push(`round ${round}: threw ${(e as Error).stack?.slice(0, 400)}`);
    }
  }
  expect([...new Set(problems)].slice(0, 20)).toEqual([]);
});

const PAGES = ['/', '/people', '/fil', '/radar', '/dates', '/decode', '/practice', '/wrapped', '/photos', '/you', '/history', '/insights', '/brief', '/ask', '/badges', '/goals', '/date/plan', '/reply', '/import'];

it('opens every page, and the pages of random people and dates, in random worlds, in both languages', async () => {
  const problems: string[] = [];
  for (let round = 0; round < 20; round++) {
    state = 1000 + round;
    jest.clearAllMocks();
    resetAskEngine();
    await deleteAllData();
    useIntroStore.getState().finish(null);
    useProfileStore.getState().update({ name: 'Leo' });
    useProfileStore.getState().completeOnboarding();
    const lang = round % 2 ? 'fr' : 'en';
    useProfileStore.getState().update({ language: lang } as never);
    setLanguage(lang);
    randomWorld(Date.now());
    if (round % 2) randomChanges();
    const people = usePeopleStore.getState().people;
    const dates = useDatesStore.getState().dates;
    const urls = [...PAGES];
    for (const p of people.slice(0, 4)) urls.push(`/person/${p.id}`, `/person/${p.id}/conversation`, `/person/${p.id}/signals`, `/person/${p.id}/timeline`, `/person/${p.id}/memories`, `/person/${p.id}/radar`, `/person/${p.id}/friendzone`, `/person/${p.id}/compatibility`, `/decode?personId=${p.id}`, `/ask?personId=${p.id}`, `/reply?personId=${p.id}`);
    for (const d of dates.slice(0, 4)) urls.push(`/date/${d.id}`, `/date/confirm?id=${d.id}`);
    for (const url of urls) {
      const before = logged.length;
      let view: ReturnType<typeof renderRouter> | null = null;
      if (process.env.FUZZ_TRACE) process.stdout.write(`round ${round} ${url} people=${people.length} mem=${Math.round(process.memoryUsage().heapUsed / 1e6)}MB
`);
      try {
        view = renderRouter('./app', { initialUrl: url });
        await act(async () => {
          await jest.advanceTimersByTimeAsync(500);
        });
        const text = renderedText(screen.toJSON()).join(' | ');
        const bad = text.split(' | ').filter((s) => BROKEN.test(s) && !TEXTS.includes(s) && !s.startsWith('x'.repeat(50)));
        if (bad.length) problems.push(`round ${round} ${url}: ${bad.slice(0, 3).join(' / ')}`);
      } catch (e) {
        problems.push(`round ${round} ${url}: threw ${(e as Error).message.slice(0, 300)}`);
      }
      if (logged.length > before) problems.push(`round ${round} ${url}: ${logged.slice(before).join(' // ').slice(0, 400)}`);
      view?.unmount();
    }
  }
  expect([...new Set(problems)].slice(0, 25)).toEqual([]);
});
