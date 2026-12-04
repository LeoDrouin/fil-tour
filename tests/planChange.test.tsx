/**
 * Plans changing while the app is open, as the user sees it: upgrades,
 * downgrades, cancellation, signing out and in, offline. The server's plan
 * (the database) changes behind the app's back, as it would after a payment,
 * and the app must follow without a restart.
 */
import { AppState } from 'react-native';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { PLAN_INFO, PLANS, type Plan } from '@/domain/plans';
import { resetAskEngine } from '@/features/ask/askEngine';
import { deleteAllData } from '@/state/actions';
import { useAccountStore } from '@/state/accountStore';
import { threadOf, useHistoryStore } from '@/state/historyStore';
import { useIntroStore } from '@/state/introStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { useToastStore } from '@/state/toastStore';

type Session = { user: { id: string; email: string } };

/** The server side: each account's plan, today's use, and whether it can be reached. */
const mockServer = {
  plans: {} as Record<string, Plan>,
  usage: 0,
  /** Every request ever (what the free trial counts); null: the same as today's. */
  total: null as number | null,
  online: true,
  session: null as Session | null,
  aiReply: null as null | { status: number; code: string },
};

jest.mock('@/services/supabase', () => ({
  ...jest.requireActual('@/services/supabase'),
  supabase: {},
  useSession: () => mockServer.session,
  accessToken: () => Promise.resolve(mockServer.session ? 'token' : null),
  fetchAccount: (id: string) => Promise.resolve(mockServer.online ? { plan: mockServer.plans[id] ?? 'free', username: 'Leo' } : null),
  aiUsageCounts: () => Promise.resolve(mockServer.online ? { today: mockServer.usage, total: mockServer.total ?? mockServer.usage } : null),
}));

jest.mock('@/services/backup', () => ({
  ...jest.requireActual('@/services/backup'),
  savedCode: () => Promise.resolve(null),
  forgetCode: () => Promise.resolve(),
}));
jest.mock('@/services/sync/sync', () => ({
  ...jest.requireActual('@/services/sync/sync'),
  cloudInfo: () => Promise.resolve(null),
  syncNow: () => Promise.resolve({ ok: false, reason: 'no_code' }),
  deleteCloudCopy: () => Promise.resolve(),
}));

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(),
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));

jest.setTimeout(60000);

const sessions: Record<string, Session> = {
  u1: { user: { id: 'u1', email: 'leo@example.com' } },
  u2: { user: { id: 'u2', email: 'sam@example.com' } },
};
const NAMES: Record<Plan, string> = { free: 'Free', plus: 'Plus', gold: 'Gold', vip: 'VIP' };

/**
 * One walk through every change of plan: each of the 12 ordered pairs
 * (Gold → VIP, VIP → Gold, Free → VIP, VIP → Free…) exactly once.
 */
const WALK: Plan[] = ['free', 'plus', 'free', 'gold', 'free', 'vip', 'plus', 'gold', 'plus', 'vip', 'gold', 'vip', 'free'];
const EVERY_CHANGE = WALK.slice(1).map((to, i) => [WALK[i]!, to] as const);

let fetchSpy: jest.SpyInstance;
let listenersBefore = 0;

/** The AI route: the status check answers "connected"; AI calls answer what the test set. */
function mockRoute() {
  fetchSpy = jest.spyOn(global, 'fetch').mockImplementation((_url, init) => {
    if (init?.method !== 'POST') return Promise.resolve(new Response(JSON.stringify({ ok: true, configured: true, accounts: true, model: 'test' }), { status: 200 }));
    const reply = mockServer.aiReply;
    if (reply) return Promise.resolve(new Response(JSON.stringify({ ok: false, error: { code: reply.code, message: reply.code, retryable: false } }), { status: reply.status }));
    return Promise.resolve(new Response(JSON.stringify({ ok: true, data: { answer: 'Vas-y, écris-lui.', suggestions: ['Et après ?', 'Et si elle dit non ?'], remember: [] } }), { status: 200 }));
  });
}

/** The app comes back to the foreground (from the payment page, another app…). */
async function backToApp() {
  const calls = (AppState.addEventListener as jest.Mock).mock.calls.slice(listenersBefore);
  await act(async () => {
    for (const [event, handler] of calls) if (event === 'change') (handler as (s: string) => void)('active');
    await jest.advanceTimersByTimeAsync(0);
  });
}

async function settle() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0);
  });
}

function signIn(id: 'u1' | 'u2', plan: Plan) {
  mockServer.plans[id] = plan;
  mockServer.session = sessions[id]!;
}

beforeEach(async () => {
  jest.useFakeTimers();
  resetAskEngine();
  await deleteAllData();
  useAccountStore.getState().clear();
  useToastStore.getState().dismiss();
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
  mockServer.plans = {};
  mockServer.usage = 0;
  mockServer.total = null;
  mockServer.online = true;
  mockServer.session = null;
  mockServer.aiReply = null;
  listenersBefore = (AppState.addEventListener as jest.Mock).mock.calls.length;
  mockRoute();
});
afterEach(() => {
  resetAskEngine();
  jest.restoreAllMocks();
});

describe('what each plan sees', () => {
  for (const plan of PLANS) {
    it(`${plan}: its badge, its quota, its card marked as current`, async () => {
      signIn('u1', plan);
      // The trial counts every request ever (1 here); a paid plan counts today's (3).
      mockServer.usage = 3;
      mockServer.total = 1;
      renderRouter('./app', { initialUrl: '/you' });
      expect(await screen.findByTestId('screen-you')).toBeTruthy();
      await settle();
      expect(screen.getAllByText(NAMES[plan]).length).toBeGreaterThan(0);
      expect(screen.getByText(plan === 'free' ? '1/2' : `3/${PLAN_INFO[plan].ai}`)).toBeTruthy();
      expect(screen.getByText(plan === 'free' ? 'AI trial' : 'AI today')).toBeTruthy();
      expect(screen.getByText(plan === 'free' ? 'Upgrade to Gold' : 'My plan')).toBeTruthy();

      fireEvent.press(screen.getByTestId('you-plan'));
      expect(await screen.findByTestId('screen-plans')).toBeTruthy();
      await settle();
      // Only the user's own plan says "Your plan"; the free plan has its own line.
      for (const paid of ['plus', 'gold', 'vip'] as const) {
        expect(within(screen.getByTestId(`plan-${paid}`)).queryByText('Your plan') !== null).toBe(paid === plan);
      }
      expect(screen.queryByTestId('plan-free') !== null).toBe(plan === 'free');
    });

    it(`${plan}: Gold features ${plan === 'gold' || plan === 'vip' ? 'open' : 'show what unlocks them'}`, async () => {
      signIn('u1', plan);
      const open = plan === 'gold' || plan === 'vip';
      renderRouter('./app', { initialUrl: '/ask' });
      expect(await screen.findByTestId('screen-ask')).toBeTruthy();
      await settle();
      expect(screen.queryByTestId('ask-input') !== null).toBe(open);
      expect(screen.queryByTestId('plan-gate-ask') !== null).toBe(!open);
      screen.unmount();

      renderRouter('./app', { initialUrl: '/profile-review' });
      expect(await screen.findByTestId('screen-profile-review')).toBeTruthy();
      await settle();
      expect(screen.queryByTestId('review-run') !== null).toBe(open);
      expect(screen.queryByTestId('plan-gate-profileReview') !== null).toBe(!open);
      screen.unmount();

      // The practice chat is Gold; the message decoder is for every plan.
      renderRouter('./app', { initialUrl: '/practice' });
      expect(await screen.findByTestId('screen-practice-setup')).toBeTruthy();
      await settle();
      expect(screen.queryByTestId('practice-start') !== null).toBe(open);
      expect(screen.queryByTestId('plan-gate-practice') !== null).toBe(!open);
      // A gate names the feature it locks first (it was past the 5 shown, so never listed).
      if (!open) expect(within(screen.getByTestId('plan-gate-this')).getByText('Practice chats with a fictional match')).toBeTruthy();
      screen.unmount();

      renderRouter('./app', { initialUrl: '/decode' });
      expect(await screen.findByTestId('screen-decode')).toBeTruthy();
      await settle();
      expect(screen.getByTestId('decode-run')).toBeTruthy();
      screen.unmount();

      // The compatibility report is Gold.
      const lou = usePeopleStore.getState().addPerson({ name: 'Lou', source: 'hinge' });
      usePeopleStore.getState().addMessages(lou, [{ from: 'them', text: 'Salut !', at: '2026-11-20T10:00:00.000Z' }] as never);
      renderRouter('./app', { initialUrl: `/person/${lou}/compatibility` });
      expect(await screen.findByTestId('screen-compatibility')).toBeTruthy();
      await settle();
      expect(screen.queryByTestId('compat-run') !== null).toBe(open);
      expect(screen.queryByTestId('plan-gate-compatibility') !== null).toBe(!open);
      if (!open) expect(within(screen.getByTestId('plan-gate-this')).getByText('A compatibility report for each match')).toBeTruthy();
      screen.unmount();

      // Ranking photos is VIP only: its gate says VIP, not Gold.
      renderRouter('./app', { initialUrl: '/photos' });
      expect(await screen.findByTestId('screen-photos')).toBeTruthy();
      await settle();
      expect(screen.queryByTestId('photos-run') !== null).toBe(plan === 'vip');
      expect(screen.queryByTestId('plan-gate-photoRank') !== null).toBe(plan !== 'vip');
      if (plan !== 'vip') {
        expect(screen.getByText('Part of VIP')).toBeTruthy();
        expect(screen.queryByText('Part of Gold and VIP')).toBeNull();
        expect(within(screen.getByTestId('plan-gate-this')).getByText('Your profile photos ranked, best first')).toBeTruthy();
      }
      screen.unmount();

      renderRouter('./app', { initialUrl: '/reply' });
      expect(await screen.findByTestId('screen-reply')).toBeTruthy();
      await settle();
      // Suggestions are for every plan; improving a draft is Gold.
      expect(screen.getByTestId('reply-generate')).toBeTruthy();
      fireEvent.press(screen.getByText('Improve my draft'));
      expect(screen.queryByTestId('plan-gate-transform') !== null).toBe(!open);
    });
  }
});

describe('changing plan while the app is open', () => {
  it('upgrade: Ask Fil opens when the user comes back to the app, no restart', async () => {
    signIn('u1', 'free');
    renderRouter('./app', { initialUrl: '/ask' });
    expect(await screen.findByTestId('plan-gate-ask')).toBeTruthy();

    mockServer.plans.u1 = 'gold'; // paid meanwhile
    await backToApp();
    expect(await screen.findByTestId('ask-input')).toBeTruthy();
    expect(screen.queryByTestId('plan-gate-ask')).toBeNull();
    expect(useProfileStore.getState().profile.lastPlan).toBe('gold');
  });

  it('upgrade: the Plans page and the You tab show the new plan as soon as they’re opened', async () => {
    signIn('u1', 'free');
    mockServer.usage = 20;
    renderRouter('./app', { initialUrl: '/you' });
    expect(await screen.findByText('2/2')).toBeTruthy();

    mockServer.plans.u1 = 'vip';
    fireEvent.press(screen.getByTestId('you-plan'));
    expect(await screen.findByTestId('screen-plans')).toBeTruthy();
    await settle();
    expect(within(screen.getByTestId('plan-vip')).getByText('Your plan')).toBeTruthy();
    expect(screen.queryByTestId('plan-free')).toBeNull();

    fireEvent.press(screen.getByLabelText('Back'));
    // Same day: the 20 already used count against VIP's 400.
    expect(await screen.findByText('20/400')).toBeTruthy();
    expect(screen.getByText('My plan')).toBeTruthy();
  });

  it('Free → Plus → Gold → VIP → Free in one session: gates and quotas follow each step', async () => {
    signIn('u1', 'free');
    mockServer.usage = 30;
    renderRouter('./app', { initialUrl: '/account' });
    expect(await screen.findByTestId('screen-account')).toBeTruthy();
    await settle();
    const expected: [Plan, string][] = [
      ['free', '2 / 2'],
      ['plus', '30 / 50'],
      ['gold', '30 / 100'],
      ['vip', '30 / 400'],
      ['free', '2 / 2'],
    ];
    for (const [plan, usage] of expected) {
      mockServer.plans.u1 = plan;
      await backToApp();
      await waitFor(() => expect(useAccountStore.getState().plan).toBe(plan));
      expect(screen.getByText(NAMES[plan])).toBeTruthy();
      expect(screen.getByText(usage)).toBeTruthy();
    }
  });

  it('every change of plan, in every direction (all 12): name, quota and today’s use follow', async () => {
    signIn('u1', 'free');
    mockServer.usage = 30;
    renderRouter('./app', { initialUrl: '/account' });
    expect(await screen.findByTestId('screen-account')).toBeTruthy();
    await settle();
    for (const [from, to] of EVERY_CHANGE) {
      expect([from, useAccountStore.getState().plan]).toEqual([from, from]);
      mockServer.plans.u1 = to;
      await backToApp();
      await waitFor(() => expect(useAccountStore.getState().plan).toBe(to));
      const quota = PLAN_INFO[to].ai;
      expect([`${from} → ${to}`, screen.queryByText(NAMES[to]) !== null, screen.queryByText(`${Math.min(30, quota)} / ${quota}`) !== null]).toEqual([`${from} → ${to}`, true, true]);
    }
  });

  it('every change of plan, in every direction (all 12): Ask Fil opens or locks, the conversation always stays', async () => {
    signIn('u1', 'free');
    useHistoryStore.getState().addChat({ role: 'user', text: 'Je lui écris ?' });
    useHistoryStore.getState().addChat({ role: 'fil', text: 'Oui, ce soir.' });
    renderRouter('./app', { initialUrl: '/ask' });
    expect(await screen.findByTestId('ask-locked')).toBeTruthy();
    for (const [from, to] of EVERY_CHANGE) {
      mockServer.plans.u1 = to;
      await backToApp();
      await waitFor(() => expect(useAccountStore.getState().plan).toBe(to));
      const open = to === 'gold' || to === 'vip';
      await waitFor(() => expect(screen.queryByTestId(open ? 'ask-input' : 'ask-locked')).toBeTruthy());
      expect([`${from} → ${to}`, screen.queryByTestId('ask-input') !== null, screen.queryByTestId('ask-locked') !== null]).toEqual([`${from} → ${to}`, open, !open]);
      expect(screen.getByText('Oui, ce soir.')).toBeTruthy();
    }
    expect(threadOf(useHistoryStore.getState().chat, null).map((t) => t.text)).toEqual(['Je lui écris ?', 'Oui, ce soir.']);
  });

  it('cancellation while chatting with Fil: the server’s refusal locks asking at once, the conversation stays readable', async () => {
    signIn('u1', 'gold');
    useHistoryStore.getState().addChat({ role: 'user', text: 'Je lui écris ?' });
    useHistoryStore.getState().addChat({ role: 'fil', text: 'Oui, ce soir.' });
    renderRouter('./app', { initialUrl: '/ask' });
    expect(await screen.findByTestId('ask-input')).toBeTruthy();
    expect(screen.getByText('Oui, ce soir.')).toBeTruthy();

    // Cancelled on the server; the app hasn't seen it yet and still shows the chat.
    mockServer.plans.u1 = 'free';
    mockServer.aiReply = { status: 403, code: 'plan_required' };
    fireEvent.changeText(screen.getByTestId('ask-input'), 'Et demain ?');
    fireEvent.press(screen.getByTestId('ask-send'));
    for (let i = 0; i < 100 && fetchSpy.mock.calls.every(([, init]) => init?.method !== 'POST'); i++) {
      await act(async () => {
        await jest.advanceTimersByTimeAsync(100);
      });
    }
    expect(await screen.findByTestId('ask-locked')).toBeTruthy();
    expect(useAccountStore.getState().plan).toBe('free');
    // No way to ask, but the whole conversation is still there to read, the unanswered question included.
    expect(screen.queryByTestId('ask-input')).toBeNull();
    expect(screen.getByText('Oui, ce soir.')).toBeTruthy();
    expect(screen.getByText('Et demain ?')).toBeTruthy();
    expect(screen.queryByText('Ask again')).toBeNull();
    expect(threadOf(useHistoryStore.getState().chat, null).map((t) => t.text)).toEqual(['Je lui écris ?', 'Oui, ce soir.', 'Et demain ?']);
    // The way back to a plan is right there.
    fireEvent.press(screen.getByTestId('ask-locked-plans'));
    expect(await screen.findByTestId('screen-plans')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Back'));
    expect(await screen.findByTestId('ask-locked')).toBeTruthy();

    // Subscribes again: the chat is back as it was.
    mockServer.plans.u1 = 'gold';
    mockServer.aiReply = null;
    await backToApp();
    expect(await screen.findByTestId('ask-input')).toBeTruthy();
    expect(screen.getByText('Oui, ce soir.')).toBeTruthy();
    expect(screen.getByText('Et demain ?')).toBeTruthy();
  });

  it('a quota refusal also re-reads the plan (it may have changed)', async () => {
    signIn('u1', 'vip');
    mockServer.usage = 50;
    renderRouter('./app', { initialUrl: '/ask' });
    expect(await screen.findByTestId('ask-input')).toBeTruthy();

    mockServer.plans.u1 = 'plus'; // moved down: 50 used, Plus allows 50
    mockServer.aiReply = { status: 429, code: 'quota_exceeded' };
    fireEvent.changeText(screen.getByTestId('ask-input'), 'Salut');
    fireEvent.press(screen.getByTestId('ask-send'));
    for (let i = 0; i < 100 && useAccountStore.getState().plan !== 'plus'; i++) {
      await act(async () => {
        await jest.advanceTimersByTimeAsync(100);
      });
    }
    expect(useAccountStore.getState().plan).toBe('plus');
    expect(await screen.findByTestId('ask-locked')).toBeTruthy();
  });

  it('offline when coming back: the plan already known stays, a paying user is never locked out', async () => {
    signIn('u1', 'gold');
    renderRouter('./app', { initialUrl: '/ask' });
    expect(await screen.findByTestId('ask-input')).toBeTruthy();
    mockServer.online = false;
    await backToApp();
    await settle();
    expect(screen.getByTestId('ask-input')).toBeTruthy();
    expect(useAccountStore.getState().plan).toBe('gold');
  });

  it('offline at launch: the plan last seen for this account opens its features', async () => {
    signIn('u1', 'vip');
    renderRouter('./app', { initialUrl: '/ask' });
    expect(await screen.findByTestId('ask-input')).toBeTruthy();
    screen.unmount();

    mockServer.online = false;
    useAccountStore.getState().clear();
    renderRouter('./app', { initialUrl: '/ask' });
    expect(await screen.findByTestId('ask-input')).toBeTruthy();
    expect(useAccountStore.getState().plan).toBe('vip');
  });
});

describe('Ask Fil without the plan', () => {
  it('with no conversation yet: the full card of what Gold brings', async () => {
    signIn('u1', 'plus');
    renderRouter('./app', { initialUrl: '/ask' });
    expect(await screen.findByTestId('plan-gate-ask')).toBeTruthy();
    expect(screen.queryByTestId('ask-locked')).toBeNull();
  });

  it('with past conversations: they stay readable and can still be cleared', async () => {
    signIn('u1', 'free');
    useHistoryStore.getState().addChat({ role: 'user', text: 'Question générale' });
    useHistoryStore.getState().addChat({ role: 'fil', text: 'Réponse générale' });
    renderRouter('./app', { initialUrl: '/ask' });
    expect(await screen.findByTestId('ask-locked')).toBeTruthy();
    expect(screen.getByText('Réponse générale')).toBeTruthy();
    // Suggested questions would send something: not offered.
    expect(screen.queryByTestId('ask-input')).toBeNull();
    fireEvent.press(screen.getByTestId('ask-clear'));
    expect(await screen.findByText('Clear')).toBeTruthy();
  });

  it('from the Fil tab, without the plan the question field is locked up front and opens the explanation', async () => {
    signIn('u1', 'free');
    renderRouter('./app', { initialUrl: '/fil' });
    expect(await screen.findByTestId('screen-fil')).toBeTruthy();
    await settle();
    // Nothing to type into: the user learns it's Gold before writing anything.
    expect(screen.queryByTestId('hub-ask')).toBeNull();
    fireEvent.press(screen.getByTestId('hub-ask-locked'));
    expect(await screen.findByTestId('screen-ask')).toBeTruthy();
    expect(await screen.findByTestId('plan-gate-ask')).toBeTruthy();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000);
    });
    expect(fetchSpy.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
    expect(useHistoryStore.getState().chat).toEqual([]);
  });
});

describe('accounts and plans', () => {
  it('signing out drops the paid plan; another account gets its own plan, never the previous one’s', async () => {
    signIn('u1', 'vip');
    useHistoryStore.getState().addChat({ role: 'user', text: 'Secret de Leo' });
    renderRouter('./app', { initialUrl: '/ask' });
    expect(await screen.findByTestId('ask-input')).toBeTruthy();
    screen.unmount();

    // Signed out: back to free, sign-in screen.
    mockServer.session = null;
    renderRouter('./app', { initialUrl: '/' });
    expect(await screen.findByTestId('screen-login')).toBeTruthy();
    expect(useAccountStore.getState().plan).toBe('free');
    screen.unmount();

    // Someone else signs in on the same phone, on the free plan.
    signIn('u2', 'free');
    renderRouter('./app', { initialUrl: '/ask' });
    expect(await screen.findByTestId('plan-gate-ask')).toBeTruthy();
    expect(screen.queryByTestId('ask-input')).toBeNull();
    expect(useProfileStore.getState().profile).toMatchObject({ accountId: 'u2', lastPlan: 'free' });
    // The previous account's conversations are gone from this phone.
    expect(useHistoryStore.getState().chat).toEqual([]);
  });

  it('the same account signing back in keeps its plan', async () => {
    signIn('u1', 'gold');
    renderRouter('./app', { initialUrl: '/ask' });
    expect(await screen.findByTestId('ask-input')).toBeTruthy();
    screen.unmount();
    mockServer.session = null;
    renderRouter('./app', { initialUrl: '/' });
    expect(await screen.findByTestId('screen-login')).toBeTruthy();
    screen.unmount();
    signIn('u1', 'gold');
    renderRouter('./app', { initialUrl: '/ask' });
    expect(await screen.findByTestId('ask-input')).toBeTruthy();
  });
});
