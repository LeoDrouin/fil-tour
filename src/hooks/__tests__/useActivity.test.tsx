/**
 * The activity signal: once on opening, once a minute in the foreground,
 * nothing in the background or signed out; and what it carries is counts,
 * never a name, a message or a note.
 */
import { AppState, type AppStateStatus } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import { ACTIVITY_INTERVAL_MS, useActivity } from '@/hooks/useActivity';
import { collectStats } from '@/services/activity';
import { addSamplePerson } from '@/state/actions';
import { useAccountStore } from '@/state/accountStore';
import { useDatesStore } from '@/state/datesStore';
import { usePeopleStore } from '@/state/peopleStore';

const mockTouch = jest.fn((_open: boolean) => Promise.resolve());
let mockAvailable = true;
jest.mock('@/services/activity', () => ({
  ...jest.requireActual('@/services/activity'),
  activityAvailable: () => mockAvailable,
  touchActivity: (open: boolean) => mockTouch(open),
}));

let appStateListener: ((s: AppStateStatus) => void) | null = null;

beforeEach(() => {
  jest.useFakeTimers();
  mockTouch.mockClear();
  mockAvailable = true;
  useAccountStore.getState().clear();
  appStateListener = null;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, fn) => {
    appStateListener = fn as (s: AppStateStatus) => void;
    return { remove: () => (appStateListener = null) } as ReturnType<typeof AppState.addEventListener>;
  });
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('sends nothing while signed out', () => {
  renderHook(() => useActivity());
  act(() => {
    jest.advanceTimersByTime(5 * ACTIVITY_INTERVAL_MS);
  });
  expect(mockTouch).not.toHaveBeenCalled();
});

it('sends nothing when accounts are not set up in this build', () => {
  mockAvailable = false;
  useAccountStore.getState().set({ userId: 'u1' });
  renderHook(() => useActivity());
  act(() => {
    jest.advanceTimersByTime(5 * ACTIVITY_INTERVAL_MS);
  });
  expect(mockTouch).not.toHaveBeenCalled();
});

it('signals the opening, then once a minute', () => {
  useAccountStore.getState().set({ userId: 'u1' });
  renderHook(() => useActivity());
  expect(mockTouch.mock.calls).toEqual([[true]]);
  act(() => {
    jest.advanceTimersByTime(3 * ACTIVITY_INTERVAL_MS);
  });
  expect(mockTouch.mock.calls).toEqual([[true], [false], [false], [false]]);
});

it('stops in the background and counts a new opening on return, without doubling the timer', () => {
  useAccountStore.getState().set({ userId: 'u1' });
  renderHook(() => useActivity());
  act(() => appStateListener?.('background'));
  act(() => {
    jest.advanceTimersByTime(10 * ACTIVITY_INTERVAL_MS);
  });
  expect(mockTouch.mock.calls).toEqual([[true]]);
  act(() => appStateListener?.('active'));
  act(() => appStateListener?.('active'));
  act(() => {
    jest.advanceTimersByTime(ACTIVITY_INTERVAL_MS);
  });
  expect(mockTouch.mock.calls).toEqual([[true], [true], [false]]);
});

it('stops when signing out', () => {
  useAccountStore.getState().set({ userId: 'u1' });
  renderHook(() => useActivity());
  act(() => useAccountStore.getState().clear());
  act(() => {
    jest.advanceTimersByTime(5 * ACTIVITY_INTERVAL_MS);
  });
  expect(mockTouch.mock.calls).toEqual([[true]]);
});

describe('what the signal carries', () => {
  it('is counts only: no name, message, note or place', () => {
    jest.useRealTimers();
    usePeopleStore.getState().reset();
    useDatesStore.getState().reset();
    addSamplePerson();
    const camille = usePeopleStore.getState().addPerson({ name: 'Camille Secret', source: 'hinge' });
    usePeopleStore.getState().addMessages(camille, [
      { id: 'm1', from: 'them', text: 'Mon secret intime', at: new Date().toISOString(), timeKnown: true, source: 'manual' },
      { id: 'm2', from: 'me', text: 'Réponse privée', at: new Date().toISOString(), timeKnown: true, source: 'manual' },
    ]);
    usePeopleStore.getState().updatePerson(camille, { notes: 'Note privée' });
    useDatesStore.getState().addDate({ personId: camille, at: new Date(Date.now() + 86_400_000).toISOString(), activity: 'Verre', place: 'Bar Caché', notes: '' });

    const stats = collectStats();
    expect(stats.people).toBe(1); // the example person doesn't count
    expect(stats.messages).toBe(2);
    expect(stats.dates).toBe(1);
    expect(stats.upcoming).toBe(1);
    const sent = JSON.stringify(stats);
    for (const secret of ['Camille', 'secret', 'privée', 'Bar Caché', 'Verre']) expect(sent).not.toContain(secret);
    for (const value of Object.values(stats)) {
      const ok = typeof value === 'number' || typeof value === 'boolean' || value === null || (Array.isArray(value) && value.every((v) => typeof v === 'string' && v.length <= 12)) || (typeof value === 'string' && value.length <= 20);
      expect(ok).toBe(true);
    }
  });
});
