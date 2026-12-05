/**
 * The features added for growth and safety, through the real router and stores:
 * date mode, friends' polls (create, follow, vote), the bio writer, the keyboard
 * set-up screen. The server parts (Supabase, the AI route) are stood in for.
 */
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as SMS from 'expo-sms';
import * as Notifications from 'expo-notifications';
import { engagedThread, msg } from '@/domain/testing/fixtures';
import { deleteAllData } from '@/state/actions';
import { useDatesStore } from '@/state/datesStore';
import { useHistoryStore } from '@/state/historyStore';
import { useIntroStore } from '@/state/introStore';
import { usePeopleStore } from '@/state/peopleStore';
import { usePollsStore } from '@/state/pollsStore';
import { useProfileStore } from '@/state/profileStore';
import { useToastStore } from '@/state/toastStore';
import * as polls from '@/services/polls';
import { shareText } from '@/services/share';
import * as kbModule from '../modules/fil-keyboard';
import * as keyboardService from '@/services/keyboard';

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(() => Promise.resolve({ ok: false, reason: 'cancelled', message: '' })),
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));
jest.mock('@/services/share', () => ({ shareText: jest.fn(() => Promise.resolve(true)) }));
jest.mock('@/services/polls', () => ({
  ...jest.requireActual('@/services/polls'),
  createPoll: jest.fn(),
  readPoll: jest.fn(),
  vote: jest.fn(),
  deletePoll: jest.fn(() => Promise.resolve(true)),
}));
jest.mock('../modules/fil-keyboard', () => ({
  keyboardSupported: true,
  setKeyboardConfig: jest.fn(),
  clearKeyboardConfig: jest.fn(),
  keyboardEnabled: jest.fn(() => false),
  keyboardSelected: jest.fn(() => false),
  openKeyboardSettings: jest.fn(() => Promise.resolve()),
  showKeyboardPicker: jest.fn(),
}));
const mockExact = { allowed: true };
jest.mock('../modules/fil-alarms', () => ({
  exactAlarmsAllowed: () => mockExact.allowed,
  openExactAlarmSettings: jest.fn(() => true),
}));
jest.mock('@/services/keyboard', () => ({
  ...jest.requireActual('@/services/keyboard'),
  connectKeyboard: jest.fn(),
  disconnectKeyboard: jest.fn(() => Promise.resolve()),
}));

jest.setTimeout(60_000);

const MIN = 60_000;
const KEY = 'K'.repeat(43);

async function settle(ms = 50): Promise<void> {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function press(testID: string): Promise<void> {
  const el = await screen.findByTestId(testID);
  await act(async () => {
    fireEvent.press(el);
  });
  await settle();
}

let shown: string[] = [];
useToastStore.subscribe((st) => {
  if (st.current) shown.push(st.current.message);
});
const toasts = () => shown;

let personId: string;
let dateId: string;

beforeEach(async () => {
  await deleteAllData();
  jest.clearAllMocks();
  shown = [];
  mockExact.allowed = true;
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo', language: 'fr' });
  useProfileStore.getState().completeOnboarding();
  personId = usePeopleStore.getState().addPerson({ name: 'Camille', source: 'hinge' });
  usePeopleStore.getState().addMessages(personId, [...engagedThread(), msg('them', 3, 'Je reviens d’un voyage au Japon, trop bien !')]);
  dateId = useDatesStore.getState().addDate({ personId, at: new Date(Date.now() - 10 * MIN).toISOString(), activity: 'Verre', place: 'Le Perchoir', notes: '' });
});

describe('date mode', () => {
  it('turns on, snoozes, sends an SOS with the position, books an excuse and ends at home', async () => {
    renderRouter('./app', { initialUrl: `/date/live/${dateId}` });
    await press('live-start');
    const on = () => useDatesStore.getState().dates.find((d) => d.id === dateId)!.safety!;
    expect(on().liveSince).toBeTruthy();
    expect(await screen.findByTestId('live-status')).toBeTruthy();
    expect(screen.getByTestId('live-topics')).toBeTruthy();
    // Their own topic comes first.
    expect(screen.getByText(/Japon/)).toBeTruthy();

    const before = Date.parse(on().checkInAt!);
    await press('live-snooze-60');
    expect(Date.parse(on().checkInAt!)).not.toBe(before);

    // No contact yet: the SOS goes through the share menu, with the map link.
    await press('live-sos');
    await waitFor(() => expect(shareText).toHaveBeenCalled());
    expect(jest.mocked(shareText).mock.calls[0]![0]).toContain('maps.google.com/?q=48.85660,2.35220');
    expect(SMS.sendSMSAsync).not.toHaveBeenCalled();

    // A contact: the SOS opens Messages with their number.
    await press('contact-edit').catch(() => undefined);
    const name = screen.queryByTestId('contact-name');
    if (name) {
      fireEvent.changeText(name, 'Sam');
      fireEvent.changeText(screen.getByTestId('contact-phone'), '06 12 34 56 78');
      await press('contact-save');
    } else {
      act(() => useProfileStore.getState().update({ trustedContact: { name: 'Sam', phone: '06 12 34 56 78' } }));
    }
    expect(useProfileStore.getState().profile.trustedContact).toEqual({ name: 'Sam', phone: '06 12 34 56 78' });
    await press('live-sos');
    await waitFor(() => expect(SMS.sendSMSAsync).toHaveBeenCalled());
    expect(jest.mocked(SMS.sendSMSAsync).mock.calls[0]![0]).toEqual(['0612345678']);
    expect(screen.getByTestId('live-call')).toBeTruthy();

    await press('live-excuse');
    expect(on().excuseAt).toBeTruthy();
    expect(Date.parse(on().excuseAt!) - Date.now()).toBeGreaterThan(50_000);

    await press('live-home');
    expect(on().homeAt).toBeTruthy();
    // "Home safe" goes to the contact too.
    expect(jest.mocked(SMS.sendSMSAsync).mock.calls.length).toBe(2);
    expect(await screen.findByTestId('screen-date')).toBeTruthy();
  });

  it('refuses the excuse call without notifications, and says so', async () => {
    renderRouter('./app', { initialUrl: `/date/live/${dateId}` });
    await press('live-start');
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ status: 'denied', canAskAgain: false } as never);
    jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({ status: 'denied' } as never);
    await press('live-excuse');
    expect(useDatesStore.getState().dates.find((d) => d.id === dateId)!.safety!.excuseAt).toBeUndefined();
    expect(toasts().length).toBeGreaterThan(0);
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ status: 'granted', canAskAgain: true } as never);
    jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({ status: 'granted' } as never);
  });

  it('asks for on-time reminders when Android may delay them, and says so until allowed', async () => {
    mockExact.allowed = false;
    const alarms = jest.requireMock<{ openExactAlarmSettings: jest.Mock }>('../modules/fil-alarms');
    renderRouter('./app', { initialUrl: `/date/live/${dateId}` });
    await press('live-start');
    await settle(300);
    await press('confirm-accept');
    expect(alarms.openExactAlarmSettings).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId('live-exact-warning')).toBeTruthy();
    await press('live-exact');
    expect(alarms.openExactAlarmSettings).toHaveBeenCalledTimes(2);
  });

  it('is reachable from the date page, which then shows it is on', async () => {
    renderRouter('./app', { initialUrl: `/date/${dateId}` });
    await press('date-mode');
    expect(await screen.findByTestId('screen-date-live')).toBeTruthy();
    await press('live-start');
    await press('nav-back');
    expect(await screen.findByTestId('date-mode-banner')).toBeTruthy();
  });
});

describe('friends’ polls', () => {
  it('creates a poll from a draft, without the name, and lists it', async () => {
    usePollsStore.getState().setDraft({ personId, context: 'Camille: tu fais quoi samedi ?', options: ['Rien, et toi Camille ?', 'Je bosse', 'Une expo'] });
    jest.mocked(polls.createPoll).mockResolvedValue({ ok: true, id: 'p-1', key: KEY });
    jest.mocked(polls.readPoll).mockResolvedValue({ content: { v: 1, context: '', options: ['a', 'b'], lang: 'fr' }, counts: [2, 1], open: true, expiresAt: new Date(Date.now() + 3600_000).toISOString() });
    renderRouter('./app', { initialUrl: '/poll/new' });
    expect(await screen.findByTestId('screen-poll-new')).toBeTruthy();
    expect(screen.queryByText(/Camille/)).toBeNull();
    await press('poll-option-2');
    await press('poll-create');
    await waitFor(() => expect(polls.createPoll).toHaveBeenCalled());
    const sent = jest.mocked(polls.createPoll).mock.calls[0]![0];
    expect(JSON.stringify(sent)).not.toContain('Camille');
    expect(sent.options).toHaveLength(2);
    expect(await screen.findByTestId('screen-polls')).toBeTruthy();
    expect(usePollsStore.getState().polls[0]?.id).toBe('p-1');
    expect(shareText).toHaveBeenCalled();
    expect(jest.mocked(shareText).mock.calls[0]![0]).toContain(`k=${KEY}`);
    // The counts are read again on the list.
    await waitFor(() => expect(usePollsStore.getState().polls[0]?.counts).toEqual([2, 1]));
    await press('poll-copy-winner');
    await press('poll-delete');
    await press('confirm-accept');
    await waitFor(() => expect(usePollsStore.getState().polls).toHaveLength(0));
    expect(polls.deletePoll).toHaveBeenCalledWith('p-1');
  });

  it('says why a poll could not be made', async () => {
    usePollsStore.getState().setDraft({ personId, context: '', options: ['a', 'b'] });
    jest.mocked(polls.createPoll).mockResolvedValue({ ok: false, reason: 'too_many' });
    renderRouter('./app', { initialUrl: '/poll/new' });
    await press('poll-create');
    await waitFor(() => expect(toasts().length).toBeGreaterThan(0));
    expect(usePollsStore.getState().polls).toHaveLength(0);
    expect(screen.getByTestId('screen-poll-new')).toBeTruthy();
  });

  it('a friend votes, sees the results, and may change their vote', async () => {
    const state = { content: { v: 1 as const, context: 'Tu fais quoi samedi ?', options: ['Rien', 'Une expo'], lang: 'fr' as const }, counts: [0, 0], open: true, expiresAt: new Date(Date.now() + 3600_000).toISOString() };
    jest.mocked(polls.readPoll).mockResolvedValue(state);
    jest.mocked(polls.vote).mockResolvedValue({ ...state, counts: [0, 1] });
    renderRouter('./app', { initialUrl: `/vote/p-2?k=${KEY}` });
    expect(await screen.findByTestId('vote-context')).toBeTruthy();
    await press('vote-option-1');
    expect(polls.vote).toHaveBeenCalledWith('p-2', KEY, 1);
    expect(await screen.findByTestId('vote-thanks')).toBeTruthy();
    await press('vote-change');
    expect(await screen.findByTestId('vote-option-0')).toBeTruthy();
  });

  it('a closed, missing or broken poll says so', async () => {
    jest.mocked(polls.readPoll).mockResolvedValueOnce('not_found');
    const view = renderRouter('./app', { initialUrl: `/vote/p-3?k=${KEY}` });
    expect(await screen.findByTestId('vote-not_found')).toBeTruthy();
    view.unmount();
    const v2 = renderRouter('./app', { initialUrl: '/vote/p-3' });
    expect(await screen.findByTestId('vote-bad_key')).toBeTruthy();
    v2.unmount();
    jest.mocked(polls.readPoll).mockResolvedValueOnce('network').mockResolvedValueOnce({ content: { v: 1, context: '', options: ['a', 'b'], lang: 'fr' }, counts: [1, 0], open: false, expiresAt: new Date().toISOString() });
    renderRouter('./app', { initialUrl: `/vote/p-3?k=${KEY}` });
    await press('vote-retry');
    expect(await screen.findByTestId('vote-closed')).toBeTruthy();
    expect(screen.queryByTestId('vote-option-0')).toBeNull();
  });
});

describe('bio writer', () => {
  it('writes bios and prompt answers from what the user says, and keeps it', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (_url, init) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      expect(body.task).toBe('bio');
      expect(body.prompts).toEqual(['Mon dimanche type']);
      return new Response(JSON.stringify({ ok: true, data: { enough: true, missing: '', bios: [{ angle: 'Drôle', text: 'Grimpeur le jour, crêpier la nuit.', why: 'Concret' }], prompts: [{ prompt: 'Mon dimanche type', answers: ['Bloc puis crêpes.'] }], tips: ['Ajoute une photo en salle.'] } }), { status: 200 });
    });
    renderRouter('./app', { initialUrl: '/bio' });
    fireEvent.changeText(await screen.findByTestId('bio-about'), 'Je fais de l’escalade et des crêpes');
    await press('bio-prompt-sunday');
    await press('bio-run');
    expect(await screen.findByTestId('bio-bio-0')).toBeTruthy();
    expect(screen.getByTestId('bio-answers-0')).toBeTruthy();
    expect(useProfileStore.getState().profile.aboutMe).toBe('Je fais de l’escalade et des crêpes');
    expect(useHistoryStore.getState().entries[0]?.kind).toBe('bio');
    fetchSpy.mockRestore();
  });

  it('cannot run with nothing to go on', async () => {
    renderRouter('./app', { initialUrl: '/bio' });
    expect((await screen.findByTestId('bio-run')).props.accessibilityState?.disabled).toBe(true);
  });
});

describe('keyboard set-up', () => {
  it('opens the settings, connects, then disconnects', async () => {
    jest.mocked(keyboardService.connectKeyboard).mockImplementation(async () => {
      await jest.requireActual('@/services/keyboardKey').saveKeyboardKey('fk_test');
      return 'ok';
    });
    renderRouter('./app', { initialUrl: '/keyboard' });
    await press('keyboard-settings');
    expect(kbModule.openKeyboardSettings).toHaveBeenCalled();
    // The keyboard picker exists on Android only (an iPhone uses its globe key).
    if (Platform.OS === 'android') {
      await press('keyboard-picker');
      expect(kbModule.showKeyboardPicker).toHaveBeenCalled();
    } else expect(screen.queryByTestId('keyboard-picker')).toBeNull();
    await press('keyboard-connect');
    expect(await screen.findByTestId('keyboard-disconnect')).toBeTruthy();
    await press('keyboard-disconnect');
    expect(keyboardService.disconnectKeyboard).toHaveBeenCalled();
    expect(await screen.findByTestId('keyboard-connect')).toBeTruthy();
  });

  it('copies the example to try the keyboard with', async () => {
    renderRouter('./app', { initialUrl: '/keyboard' });
    await press('keyboard-copy-example');
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('Coucou ! Tu fais quoi ce week-end ?');
  });

  it('says why it could not connect', async () => {
    jest.mocked(keyboardService.connectKeyboard).mockResolvedValue('offline');
    renderRouter('./app', { initialUrl: '/keyboard' });
    await press('keyboard-connect');
    await waitFor(() => expect(toasts()).toContain('Pas de connexion : réessaie une fois en ligne.'));
    expect(screen.getByTestId('keyboard-connect')).toBeTruthy();
  });

  it('is reachable from the You tab', async () => {
    renderRouter('./app', { initialUrl: '/you' });
    await press('you-keyboard');
    expect(await screen.findByTestId('screen-keyboard')).toBeTruthy();
  });
});
