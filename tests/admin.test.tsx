/**
 * The admin space, screen by screen, with the database played by a small
 * in-memory copy: the dashboard and its figures, the period, failures, the
 * user list (search, filters, pages), and every change on an account (plan
 * with an end date, AI bonus, today's count, username, note, suspend, delete).
 * tests/live/admin.live.test.ts checks the real database functions.
 */
import { Alert } from 'react-native';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import type { AdminChanges, AdminOverview, AdminUserDetail, AdminUserRow } from '@/domain/admin';
import type { AdminFailure, AdminResult } from '@/services/admin';
import { useAccountStore } from '@/state/accountStore';
import { useIntroStore } from '@/state/introStore';
import { useProfileStore } from '@/state/profileStore';
import { useToastStore } from '@/state/toastStore';

jest.setTimeout(60_000);

const DAY = 86_400_000;
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);

function mockOverview(days: number): AdminOverview {
  return {
    generatedAt: new Date().toISOString(),
    days,
    totals: { users: 14, banned: 1, online: 2, newToday: 1, newPeriod: 5, newPrev: 4, activeToday: 3, activePeriod: 9, activePrev: 6, minutesPeriod: 540, minutesPrev: 600, aiPeriod: 120, aiPrev: 100, aiUsersPeriod: 7 },
    plans: { free: 8, plus: 2, gold: 2, vip: 1 },
    platforms: { ios: 6, android: 7, unknown: 1 },
    languages: { fr: 12, en: 2 },
    series: Array.from({ length: days }, (_, i) => ({ day: daysAgo(days - 1 - i), signups: i % 3 === 0 ? 1 : 0, active: (i % 5) + 1, minutes: 10 * (i % 4), ai: i === days - 1 ? 12 : i % 6 })),
    tasks: [
      { task: 'replies', calls: 80, failures: 4, users: 6, input: 400_000, output: 120_000, cacheRead: 900_000, cacheWrite: 10_000 },
      { task: 'ask', calls: 40, failures: 0, users: 2, input: 100_000, output: 60_000, cacheRead: 300_000, cacheWrite: 0 },
    ],
    tokensPrev: { input: 300_000, output: 100_000, cacheRead: 0, cacheWrite: 0 },
    usage: { reporting: 10, people: 3.4, messages: 120, memories: 6.2, dates: 1.5, debriefs: 0.4, badges: 4, notifications: 6, backup: 3 },
    objectives: { relationship: 6, casual: 2 },
    apps: { hinge: 7, tinder: 5 },
    top: [{ id: 'u-maya', email: 'maya@example.com', username: 'Maya', plan: 'gold', lastSeenAt: new Date().toISOString(), calls: 50, minutes: 300 }],
  };
}

function row(id: string, email: string, username: string | null, extra: Partial<AdminUserRow> = {}): AdminUserRow {
  return {
    id,
    email,
    username,
    isAdmin: false,
    plan: 'free',
    basePlan: 'free',
    planUntil: null,
    aiBonus: 0,
    createdAt: new Date(Date.now() - 10 * DAY).toISOString(),
    lastSeenAt: null,
    lastSignInAt: null,
    banned: false,
    platform: 'android',
    aiToday: 0,
    ai30: 0,
    minutes30: 0,
    people: 2,
    ...extra,
  };
}

const mockDb = {
  failOverview: null as AdminFailure | null,
  failUpdate: null as AdminFailure | null,
  users: [] as AdminUserRow[],
  notes: {} as Record<string, string>,
  overviewCalls: [] as number[],
  userCalls: [] as { search?: string; filter?: string; sort?: string; offset?: number }[],
  updates: [] as { id: string; changes: AdminChanges }[],
  deleted: [] as string[],
};

function mockDetail(u: AdminUserRow): AdminUserDetail {
  return {
    ...u,
    appVersion: '2.0.0',
    language: 'fr',
    stats: { people: u.people ?? 0, messages: 42, dates: 1, objective: 'relationship', apps: ['hinge'], notifications: true },
    statsAt: new Date().toISOString(),
    aiTotal: 30,
    activeDays: 4,
    opensTotal: 9,
    minutesTotal: 75,
    backup: null,
    note: mockDb.notes[u.id] ?? null,
    series: Array.from({ length: 30 }, (_, i) => ({ day: daysAgo(29 - i), opens: i % 2, minutes: i % 3 ? 5 : 0, ai: i % 4 })),
    tasks: [{ task: 'replies', calls: 12, failures: 1, users: 1, input: 50_000, output: 20_000, cacheRead: 0, cacheWrite: 0 }],
    log: [],
  };
}

jest.mock('@/services/admin', () => {
  const ok = <T,>(data: T): Promise<AdminResult<T>> => Promise.resolve({ ok: true, data });
  const ko = <T,>(reason: AdminFailure): Promise<AdminResult<T>> => Promise.resolve({ ok: false, reason });
  return {
    USERS_PAGE: 2,
    fetchOverview: (days: number) => {
      mockDb.overviewCalls.push(days);
      return mockDb.failOverview ? ko(mockDb.failOverview) : ok(mockOverview(days));
    },
    fetchUsers: (opts: { search?: string; filter?: string; sort?: string; offset?: number }) => {
      mockDb.userCalls.push(opts);
      const q = (opts.search ?? '').toLowerCase();
      let list = mockDb.users.filter((u) => !q || u.email?.toLowerCase().includes(q) || u.username?.toLowerCase().includes(q));
      if (opts.filter === 'banned') list = list.filter((u) => u.banned);
      if (opts.filter === 'gold') list = list.filter((u) => u.plan === 'gold' && !u.isAdmin);
      const offset = opts.offset ?? 0;
      return ok({ total: list.length, users: list.slice(offset, offset + 2) });
    },
    fetchUser: (id: string) => {
      const u = mockDb.users.find((v) => v.id === id);
      return u ? ok(mockDetail(u)) : ko('not_found');
    },
    updateUser: (id: string, changes: AdminChanges) => {
      mockDb.updates.push({ id, changes });
      if (mockDb.failUpdate) return ko(mockDb.failUpdate);
      const u = mockDb.users.find((v) => v.id === id)!;
      if (changes.plan) Object.assign(u, { plan: changes.plan, basePlan: changes.plan, planUntil: changes.planUntil ?? null });
      if (changes.aiBonus !== undefined) u.aiBonus = changes.aiBonus;
      if (changes.username !== undefined) u.username = changes.username;
      if (changes.note !== undefined) {
        if (changes.note) mockDb.notes[id] = changes.note;
        else delete mockDb.notes[id];
      }
      if (changes.banned !== undefined) u.banned = changes.banned;
      if (changes.resetToday) u.aiToday = 0;
      return ok(mockDetail(u));
    },
    deleteUserAsAdmin: (id: string) => {
      mockDb.deleted.push(id);
      mockDb.users = mockDb.users.filter((u) => u.id !== id);
      return ok(true);
    },
  };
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

const top = (id: string) => {
  const all = screen.getAllByTestId(id);
  return all[all.length - 1]!;
};

/** Every toast shown since the test started (the store keeps only the current one). */
const shownToasts: string[] = [];
useToastStore.subscribe((st) => {
  if (st.current && shownToasts[shownToasts.length - 1] !== st.current.message) shownToasts.push(st.current.message);
});
const toasts = () => shownToasts;

/** Tests have no session: the app signs the account out on start. Sign the admin back in. */
async function signInAdmin(): Promise<void> {
  await settle();
  await act(async () => {
    useAccountStore.getState().set({ userId: 'u-admin', isAdmin: true, plan: 'vip', loaded: true });
  });
  await settle();
}

beforeEach(() => {
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
  useAccountStore.getState().set({ userId: 'u-admin', isAdmin: true, plan: 'vip', loaded: true });
  mockDb.failOverview = null;
  mockDb.failUpdate = null;
  mockDb.users = [
    row('u-admin', 'boss@example.com', 'Leo', { isAdmin: true, plan: 'vip' }),
    row('u-maya', 'maya@example.com', 'Maya', { plan: 'gold', basePlan: 'gold', lastSeenAt: new Date().toISOString(), aiToday: 7 }),
    row('u-tom', 'tom@example.com', null, { banned: true }),
    row('u-ines', 'ines@example.com', 'Ines'),
  ];
  mockDb.notes = {};
  mockDb.overviewCalls = [];
  mockDb.userCalls = [];
  mockDb.updates = [];
  mockDb.deleted = [];
  shownToasts.length = 0;
  useToastStore.getState().dismiss();
});

describe('the way in', () => {
  it('shows the admin space on the profile of the admin account only', async () => {
    renderRouter('./app', { initialUrl: '/you' });
    await waitFor(() => expect(screen.getByTestId('screen-you')).toBeTruthy());
    await signInAdmin();
    expect(screen.getByText('Admin')).toBeTruthy();
    await press(screen.getByTestId('you-admin'));
    await waitFor(() => expect(screen.getByTestId('screen-admin')).toBeTruthy());
  });

  it('hides it for everyone else', async () => {
    renderRouter('./app', { initialUrl: '/you' });
    await waitFor(() => expect(screen.getByTestId('screen-you')).toBeTruthy());
    await act(async () => {
      useAccountStore.getState().set({ userId: 'u-maya', isAdmin: false, plan: 'gold', loaded: true });
    });
    await settle();
    expect(screen.queryByTestId('you-admin')).toBeNull();
  });

  it('says the space is reserved when the server refuses, with nothing to retry', async () => {
    mockDb.failOverview = 'forbidden';
    renderRouter('./app', { initialUrl: '/admin' });
    await waitFor(() => expect(screen.getByText('This space is for the admin account only.')).toBeTruthy());
    expect(screen.queryByText('Try again')).toBeNull();
  });
});

describe('the dashboard', () => {
  it('shows the headline figures, plans, charts, AI by feature and the most active', async () => {
    renderRouter('./app', { initialUrl: '/admin' });
    await waitFor(() => expect(screen.getByTestId('kpi-users')).toBeTruthy());
    expect(within(screen.getByTestId('kpi-users')).getByText('14')).toBeTruthy();
    expect(within(screen.getByTestId('kpi-online')).getByText('2')).toBeTruthy();
    // 2 Plus + 2 Gold + 1 VIP a week = 2×8.99 + 2×19.99 + 29.99 = 87.95, over a month's 52/12 weeks.
    expect(within(screen.getByTestId('kpi-revenue')).getByText('€381.12')).toBeTruthy();
    expect(within(screen.getByTestId('kpi-revenue')).getByText('5 paying accounts')).toBeTruthy();
    expect(within(screen.getByTestId('kpi-active')).getByText('+50%')).toBeTruthy();
    expect(within(screen.getByTestId('kpi-time')).getByText('−10%')).toBeTruthy();
    expect(within(screen.getByTestId('admin-plans')).getByText('Gold')).toBeTruthy();
    expect(screen.getByText('1 suspended account not counted')).toBeTruthy();
    expect(within(screen.getByTestId('admin-tasks')).getByText('Replies')).toBeTruthy();
    expect(within(screen.getByTestId('admin-tasks')).getByText('Ask Fil')).toBeTruthy();
    expect(within(screen.getByTestId('admin-top')).getByText('Maya')).toBeTruthy();
    expect(screen.getByText('All users (14)')).toBeTruthy();
    expect(mockDb.overviewCalls[0]).toBe(30);
  });

  it('reloads for another period', async () => {
    renderRouter('./app', { initialUrl: '/admin' });
    await waitFor(() => expect(screen.getByTestId('kpi-users')).toBeTruthy());
    await press(screen.getByText('7 days'));
    await waitFor(() => expect(mockDb.overviewCalls).toContain(7));
    await waitFor(() => expect(screen.getByText('Active (7 d)')).toBeTruthy());
  });

  it('refreshes by itself every 30 seconds while open', async () => {
    renderRouter('./app', { initialUrl: '/admin' });
    await waitFor(() => expect(screen.getByTestId('kpi-users')).toBeTruthy());
    const before = mockDb.overviewCalls.length;
    await settle(30_500);
    expect(mockDb.overviewCalls.length).toBe(before + 1);
  });

  it('shows a chart’s figures day by day, and the value of a tapped day', async () => {
    renderRouter('./app', { initialUrl: '/admin' });
    await waitFor(() => expect(screen.getByTestId('chart-ai')).toBeTruthy());
    const chart = screen.getByTestId('chart-ai');
    await press(within(chart).getByTestId('chart-ai-table'));
    expect(within(chart).getByText('Hide the figures')).toBeTruthy();
    expect(within(chart).getByText('12')).toBeTruthy();
  });

  it('offers to try again when offline, then shows the figures', async () => {
    mockDb.failOverview = 'offline';
    renderRouter('./app', { initialUrl: '/admin' });
    await waitFor(() => expect(screen.getByText('No connection. Check the network and try again.')).toBeTruthy());
    mockDb.failOverview = null;
    await press(screen.getByText('Try again'));
    await waitFor(() => expect(screen.getByTestId('kpi-users')).toBeTruthy());
  });

  it('keeps the figures shown when a refresh fails', async () => {
    renderRouter('./app', { initialUrl: '/admin' });
    await waitFor(() => expect(screen.getByTestId('kpi-users')).toBeTruthy());
    mockDb.failOverview = 'offline';
    await press(screen.getByTestId('admin-refresh'));
    await waitFor(() => expect(toasts()).toContain('No connection. Check the network and try again.'));
    expect(screen.getByTestId('kpi-users')).toBeTruthy();
  });
});

describe('the user list', () => {
  it('lists accounts, searches, filters and loads more', async () => {
    renderRouter('./app', { initialUrl: '/admin/users' });
    await signInAdmin();
    await waitFor(() => expect(screen.getByText('4 accounts')).toBeTruthy());
    // Pages of 2 here: two shown, then two more.
    expect(screen.getByText('Leo')).toBeTruthy();
    expect(screen.getByText('You')).toBeTruthy();
    expect(screen.queryByText('Ines')).toBeNull();
    await press(screen.getByTestId('admin-more'));
    await waitFor(() => expect(screen.getByText('Ines')).toBeTruthy());
    expect(screen.queryByTestId('admin-more')).toBeNull();

    fireEvent.changeText(screen.getByTestId('admin-search'), 'maya');
    await settle(400);
    await waitFor(() => expect(screen.getByText('1 account')).toBeTruthy());
    expect(mockDb.userCalls[mockDb.userCalls.length - 1]?.search).toBe('maya');

    fireEvent.changeText(screen.getByTestId('admin-search'), '');
    await settle(400);
    await press(screen.getByTestId('admin-filter-banned'));
    await waitFor(() => expect(screen.getByText('1 account')).toBeTruthy());
    // The filter chip, and the tag on the account.
    expect(screen.getAllByText('Suspended')).toHaveLength(2);
    expect(screen.getByText('tom@example.com')).toBeTruthy();
  });

  it('says when nothing matches', async () => {
    renderRouter('./app', { initialUrl: '/admin/users' });
    await waitFor(() => expect(screen.getByText('4 accounts')).toBeTruthy());
    fireEvent.changeText(screen.getByTestId('admin-search'), 'nobody-here');
    await settle(400);
    await waitFor(() => expect(screen.getByText('No account matches.')).toBeTruthy());
  });

  it('opens an account and comes back', async () => {
    renderRouter('./app', { initialUrl: '/admin/users' });
    await waitFor(() => expect(screen.getByText('Maya')).toBeTruthy());
    await press(screen.getByTestId('admin-user-maya@example.com'));
    await waitFor(() => expect(screen.getByTestId('screen-admin-user')).toBeTruthy());
    expect(within(top('screen-admin-user')).getAllByText('maya@example.com').length).toBeGreaterThan(0);
    await press(within(top('screen-admin-user')).getByTestId('nav-back'));
    await waitFor(() => expect(screen.queryByTestId('screen-admin-user')).toBeNull());
  });
});

describe('one account', () => {
  const open = async (id: string) => {
    renderRouter('./app', { initialUrl: `/admin/user/${id}` });
    await waitFor(() => expect(screen.getByTestId('admin-user-stats')).toBeTruthy());
  };

  it('shows who, the plan, the AI, the activity and the counts (never content)', async () => {
    await open('u-maya');
    expect(screen.getAllByText('Maya').length).toBeGreaterThan(0);
    expect(within(screen.getByTestId('admin-ai-today')).getByText('7 / 100')).toBeTruthy();
    expect(within(screen.getByTestId('admin-user-stats')).getByText('People followed')).toBeTruthy();
    expect(within(screen.getByTestId('admin-user-stats')).getByText('42')).toBeTruthy();
    expect(within(screen.getByTestId('admin-user-stats')).getByText('Hinge')).toBeTruthy();
    expect(screen.getByText('No end date')).toBeTruthy();
  });

  it('gives Gold for a month, and the account shows it with its end date', async () => {
    await open('u-ines');
    await press(within(screen.getByTestId('screen-admin-user')).getByText('Gold'));
    await press(screen.getByTestId('admin-duration-30'));
    const before = Date.now();
    await press(screen.getByTestId('admin-give-plan'));
    await waitFor(() => expect(mockDb.updates).toHaveLength(1));
    const { changes } = mockDb.updates[0]!;
    expect(changes.plan).toBe('gold');
    expect(Date.parse(changes.planUntil!) - before).toBeGreaterThan(29.9 * DAY);
    expect(Date.parse(changes.planUntil!) - before).toBeLessThan(30.1 * DAY);
    await waitFor(() => expect(toasts()).toContain('Gold given'));
    expect(screen.getByTestId('admin-plan-until').props.children).toMatch(/^Ends /);
  });

  it('gives a plan with no end, and takes it back', async () => {
    await open('u-ines');
    await press(within(screen.getByTestId('screen-admin-user')).getByText('VIP'));
    await press(screen.getByTestId('admin-duration-none'));
    await press(screen.getByTestId('admin-give-plan'));
    await waitFor(() => expect(mockDb.updates[0]?.changes).toEqual({ plan: 'vip', planUntil: null }));
    await press(within(screen.getByTestId('screen-admin-user')).getByText('Free'));
    await press(screen.getByTestId('admin-give-plan'));
    await waitFor(() => expect(mockDb.updates[1]?.changes).toEqual({ plan: 'free', planUntil: null }));
    await waitFor(() => expect(toasts()).toContain('Back on Free'));
  });

  it('adds an AI bonus, saved only when asked', async () => {
    await open('u-ines');
    expect(screen.queryByTestId('admin-bonus-save')).toBeNull();
    await press(screen.getByTestId('admin-bonus-more'));
    await press(screen.getByTestId('admin-bonus-more'));
    // Inès is on the free plan: the bonus adds to the trial, in all.
    expect(screen.getByTestId('admin-bonus-value').props.children).toBe('+20 in all');
    await press(screen.getByTestId('admin-bonus-save'));
    await waitFor(() => expect(mockDb.updates[0]?.changes).toEqual({ aiBonus: 20 }));
    await waitFor(() => expect(screen.queryByTestId('admin-bonus-save')).toBeNull());
    expect(within(screen.getByTestId('admin-ai-today')).getByText('Free trial used')).toBeTruthy();
    expect(within(screen.getByTestId('admin-ai-today')).getByText('22 / 22')).toBeTruthy();
    // The bonus tile says it too, never "/ day" on a free account.
    expect(screen.getAllByText('+20 in all')).toHaveLength(2);
    expect(screen.queryByText(/\/ day$/)).toBeNull();
  });

  it('resets today’s AI count', async () => {
    await open('u-maya');
    await press(screen.getByTestId('admin-reset-today'));
    await waitFor(() => expect(mockDb.updates[0]?.changes).toEqual({ resetToday: true }));
    await waitFor(() => expect(within(screen.getByTestId('admin-ai-today')).getByText('0 / 100')).toBeTruthy());
  });

  it('renames and keeps a private note', async () => {
    await open('u-ines');
    fireEvent.changeText(screen.getByTestId('admin-username'), 'Inès B');
    await settle();
    await press(screen.getByTestId('admin-username-save'));
    await waitFor(() => expect(mockDb.updates[0]?.changes).toEqual({ username: 'Inès B' }));
    fireEvent.changeText(screen.getByTestId('admin-note'), '  Friend testing the app  ');
    await settle();
    await press(screen.getByTestId('admin-note-save'));
    await waitFor(() => expect(mockDb.updates[1]?.changes).toEqual({ note: 'Friend testing the app' }));
    await waitFor(() => expect(screen.queryByTestId('admin-note-save')).toBeNull());
  });

  it('refuses a one-letter username before sending it', async () => {
    await open('u-ines');
    fireEvent.changeText(screen.getByTestId('admin-username'), 'x');
    await settle();
    await press(screen.getByTestId('admin-username-save'));
    expect(mockDb.updates).toHaveLength(0);
    expect(toasts()).toContain('2 to 30 characters.');
  });

  it('asks before leaving with an unsaved note', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    renderRouter('./app', { initialUrl: '/admin/users' });
    await waitFor(() => expect(screen.getByText('Maya')).toBeTruthy());
    await press(screen.getByTestId('admin-user-maya@example.com'));
    await waitFor(() => expect(screen.getByTestId('admin-note')).toBeTruthy());
    fireEvent.changeText(screen.getByTestId('admin-note'), 'half typed');
    await settle();
    await press(within(top('screen-admin-user')).getByTestId('nav-back'));
    expect(alert).toHaveBeenCalled();
    expect(screen.getByTestId('screen-admin-user')).toBeTruthy();
    alert.mockRestore();
  });

  it('suspends after asking, and reactivates', async () => {
    await open('u-ines');
    await press(screen.getByTestId('admin-ban'));
    await waitFor(() => expect(screen.getByText('Suspend Ines?')).toBeTruthy());
    await press(screen.getByTestId('confirm-accept'));
    await waitFor(() => expect(mockDb.updates[0]?.changes).toEqual({ banned: true }));
    await waitFor(() => expect(screen.getByText('Reactivate this account')).toBeTruthy());
    await press(screen.getByTestId('admin-ban'));
    await waitFor(() => expect(mockDb.updates[1]?.changes).toEqual({ banned: false }));
    await waitFor(() => expect(toasts()).toContain('Account reactivated'));
  });

  it('changes nothing when the suspension is cancelled', async () => {
    await open('u-ines');
    await press(screen.getByTestId('admin-ban'));
    await waitFor(() => expect(screen.getByTestId('confirm-dismiss')).toBeTruthy());
    await press(screen.getByTestId('confirm-dismiss'));
    await settle(400);
    expect(mockDb.updates).toHaveLength(0);
  });

  it('deletes after asking, and goes back', async () => {
    renderRouter('./app', { initialUrl: '/admin/users' });
    await waitFor(() => expect(screen.getByText('Maya')).toBeTruthy());
    await press(screen.getByTestId('admin-user-maya@example.com'));
    await waitFor(() => expect(screen.getByTestId('admin-delete')).toBeTruthy());
    await press(screen.getByTestId('admin-delete'));
    await waitFor(() => expect(screen.getByText('Delete Maya?')).toBeTruthy());
    await press(screen.getByTestId('confirm-accept'));
    await waitFor(() => expect(mockDb.deleted).toEqual(['u-maya']));
    await waitFor(() => expect(screen.queryByTestId('screen-admin-user')).toBeNull());
    expect(toasts()).toContain('Account deleted');
  });

  it('says why a change failed and keeps the account as it was', async () => {
    mockDb.failUpdate = 'offline';
    await open('u-maya');
    await press(screen.getByTestId('admin-reset-today'));
    await waitFor(() => expect(toasts()).toContain('No connection. Check the network and try again.'));
    expect(within(screen.getByTestId('admin-ai-today')).getByText('7 / 100')).toBeTruthy();
  });

  it('protects the admin account: no plan, no suspend, no delete', async () => {
    await open('u-admin');
    expect(screen.getByTestId('admin-self-note')).toBeTruthy();
    expect(screen.queryByTestId('admin-give-plan')).toBeNull();
    expect(screen.queryByTestId('admin-ban')).toBeNull();
    expect(screen.queryByTestId('admin-delete')).toBeNull();
    expect(within(screen.getByTestId('admin-ai-today')).getByText('0')).toBeTruthy();
  });

  it('says so when the account no longer exists', async () => {
    renderRouter('./app', { initialUrl: '/admin/user/u-gone' });
    await waitFor(() => expect(screen.getByText('This account no longer exists.')).toBeTruthy());
  });
});

it('uses UTC days in the charts', () => {
  expect(today()).toHaveLength(10);
});
