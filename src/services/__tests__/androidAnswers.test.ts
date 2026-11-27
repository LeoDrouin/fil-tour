/**
 * Android never says whether a calendar event was saved or a share went out
 * (its screens answer "done" / "shared" even when the user backs out): there
 * Fil asks instead of claiming it. iPhone answers for real and isn't asked.
 */
import { AppState, Platform, Share } from 'react-native';
import * as Calendar from 'expo-calendar';
import { addToCalendar } from '../calendar';
import { shareText } from '../share';
import { useHistoryStore } from '@/state/historyStore';

jest.mock('expo-calendar', () => ({ createEventInCalendarAsync: jest.fn() }));

const mockConfirm = jest.fn();
jest.mock('@/ui/Confirm', () => ({ confirm: (...args: unknown[]) => mockConfirm(...args) }));

const event = { title: 'Date', start: new Date(), end: new Date() };
const setOS = (os: 'ios' | 'android') => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const realOS = Platform.OS;

afterEach(() => {
  setOS(realOS as 'ios' | 'android');
  jest.restoreAllMocks();
  mockConfirm.mockReset();
});

describe('calendar', () => {
  it('Android: "done" means unknown, the screen must ask', async () => {
    setOS('android');
    (Calendar.createEventInCalendarAsync as jest.Mock).mockResolvedValue({ action: 'done' });
    await expect(addToCalendar(event)).resolves.toBe('unknown');
    // And it waits for the calendar screen to close before answering.
    expect((Calendar.createEventInCalendarAsync as jest.Mock).mock.calls[0][1]).toEqual({ startNewActivityTask: false });
  });

  it('iPhone: saved and cancelled are told apart', async () => {
    setOS('ios');
    (Calendar.createEventInCalendarAsync as jest.Mock).mockResolvedValue({ action: 'saved' });
    await expect(addToCalendar(event)).resolves.toBe('saved');
    (Calendar.createEventInCalendarAsync as jest.Mock).mockResolvedValue({ action: 'canceled' });
    await expect(addToCalendar(event)).resolves.toBe('canceled');
  });
});

describe('share', () => {
  beforeEach(() => {
    jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction } as never);
  });

  it('Android: asks once back in Fil, and believes the answer', async () => {
    setOS('android');
    jest.useFakeTimers();
    let onChange: (s: string) => void = () => undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_e, h) => {
      onChange = h as (s: string) => void;
      return { remove: jest.fn() } as never;
    });
    mockConfirm.mockResolvedValue(false);
    const sent = shareText('hello');
    await Promise.resolve();
    await Promise.resolve();
    // Still in the share menu: nothing asked yet.
    expect(mockConfirm).not.toHaveBeenCalled();
    onChange('background');
    onChange('active');
    await expect(sent).resolves.toBe(false);
    expect(mockConfirm).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('Android without anything depending on it: no question', async () => {
    setOS('android');
    await expect(shareText('home', { ask: false })).resolves.toBe(true);
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it('iPhone: shared means shared', async () => {
    setOS('ios');
    await expect(shareText('hello')).resolves.toBe(true);
    expect(mockConfirm).not.toHaveBeenCalled();
  });
});

describe('history', () => {
  it('keeps nothing when Fil wrote nothing', () => {
    useHistoryStore.getState().reset();
    useHistoryStore.getState().log({ kind: 'profile', title: 'Avis', texts: ['', '  '] });
    expect(useHistoryStore.getState().entries).toEqual([]);
    useHistoryStore.getState().log({ kind: 'profile', title: 'Avis', texts: ['', 'Une bio'] });
    expect(useHistoryStore.getState().entries[0]?.texts).toEqual(['Une bio']);
  });
});
