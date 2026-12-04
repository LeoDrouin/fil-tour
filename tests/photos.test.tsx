/**
 * Photo ranking (VIP), through the real router and stores with the AI server
 * mocked: picking photos, at least two, the app chips, the ranking with each
 * photo's thumbnail (even after the picks change), errors, unusable photos,
 * and the ranking cleanup itself.
 */
import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import { cleanRanking, type RankedPhoto } from '@/features/photos/ranking';
import { pickImages } from '@/services/images';
import { deleteAllData } from '@/state/actions';
import { useHistoryStore } from '@/state/historyStore';
import { useIntroStore } from '@/state/introStore';
import { useProfileStore } from '@/state/profileStore';

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(),
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));

jest.setTimeout(60_000);

const photo = (n: number) => ({ uri: `file:///me-${n}.jpg`, width: 1080, height: 1350, input: { mediaType: 'image/jpeg', data: `/9j/fake-photo-${n}-data` } });
const row = (n: number, role: 'lead' | 'keep' | 'drop', score: number, fix = ''): RankedPhoto => ({ photo: n, score, role, vibe: `vibe ${n}`, good: `good ${n}`, fix });
const RANK = {
  readable: true,
  issue: '',
  ranking: [row(3, 'lead', 9.4), row(1, 'keep', 7, 'Recadre plus serré.'), row(2, 'drop', 3, 'Trop sombre.')],
  summary: 'La 3 en premier : ton visage est net.',
  missing: 'Une photo avec des amis',
};

function onboard(): void {
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo', apps: ['hinge', 'whatsapp'] });
  useProfileStore.getState().completeOnboarding();
}

function mockAI(answer: (req: Record<string, unknown>) => { status?: number; body: unknown }) {
  return jest.spyOn(global, 'fetch').mockImplementation(async (_url, init) => {
    const req = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    if (req.task !== 'photoRank') throw new Error(`unexpected AI task ${String(req.task)}`);
    const out = answer(req);
    return new Response(JSON.stringify(out.body), { status: out.status ?? 200 });
  });
}

async function pick(...ns: number[]): Promise<void> {
  jest.mocked(pickImages).mockResolvedValueOnce({ ok: true, images: ns.map(photo) } as never);
  // The first pick, then the "+" tile after the photos already there.
  const button = screen.queryByTestId('shots-add-more') ?? (await screen.findByTestId('pick-screenshots', {}, { timeout: 8000 }));
  await act(async () => {
    fireEvent.press(button);
  });
}

beforeEach(async () => {
  await deleteAllData();
  jest.mocked(pickImages).mockReset();
});
afterEach(() => jest.restoreAllMocks());

describe('ranking cleanup', () => {
  it('keeps each photo once, in Fil’s order, and only numbers that were sent', () => {
    const out = cleanRanking([row(2, 'lead', 9), row(2, 'keep', 8), row(0, 'keep', 7), row(5, 'keep', 6), row(1.2, 'drop', 2), row(Number.NaN, 'keep', 5)], 3);
    expect(out.map((r) => r.photo)).toEqual([2, 1.2]);
  });
});

describe('photo ranking', () => {
  it('needs two photos, sends them with the app, and shows the ranking with each photo', async () => {
    onboard();
    const spy = mockAI(() => ({ body: { ok: true, data: RANK } }));
    renderRouter('./app', { initialUrl: '/photos' });
    await screen.findByTestId('screen-photos');
    expect(screen.getByTestId('photos-run').props.accessibilityState?.disabled).toBe(true);
    await pick(1);
    expect(screen.getByTestId('photos-need-two')).toBeTruthy();
    expect(screen.getByTestId('photos-run').props.accessibilityState?.disabled).toBe(true);
    await pick(2, 3);
    expect(screen.queryByTestId('photos-need-two')).toBeNull();
    // The user's dating app is offered (not WhatsApp), and picked when it's the only one.
    expect(screen.getByTestId('photos-app-hinge').props.accessibilityState?.selected).toBe(true);
    expect(screen.queryByTestId('photos-app-whatsapp')).toBeNull();
    await act(async () => {
      fireEvent.press(screen.getByTestId('photos-run'));
    });
    const result = await screen.findByTestId('photos-result');
    const first = within(result).getByTestId('photos-rank-1');
    expect(within(first).getByLabelText('Number 1: photo 3, 9 out of 10, Put first')).toBeTruthy();
    expect(within(first).getByLabelText('Photo 3').props.source).toEqual({ uri: 'file:///me-3.jpg' });
    expect(within(within(result).getByTestId('photos-rank-3')).getByText('Leave out')).toBeTruthy();
    expect(within(result).getByText('Trop sombre.')).toBeTruthy();
    expect(within(result).getByTestId('photos-missing')).toBeTruthy();

    const sent = jest.mocked(spy).mock.calls.map(([, init]) => JSON.parse(String((init as RequestInit).body)))[0];
    expect(sent.app).toBe('Hinge');
    expect(sent.images.map((i: { data: string }) => i.data)).toEqual(['/9j/fake-photo-1-data', '/9j/fake-photo-2-data', '/9j/fake-photo-3-data']);
    expect(useHistoryStore.getState().entries[0]).toMatchObject({ kind: 'photos', texts: [RANK.summary, RANK.missing] });

    // Removing a photo afterwards doesn't move the ranking onto another picture.
    fireEvent.press(screen.getAllByLabelText(/^Remove/)[0]!);
    expect(within(within(screen.getByTestId('photos-result')).getByTestId('photos-rank-1')).getByLabelText('Photo 3').props.source).toEqual({ uri: 'file:///me-3.jpg' });
  });

  it('any app: sends no app name', async () => {
    onboard();
    useProfileStore.getState().update({ apps: [] });
    const spy = mockAI(() => ({ body: { ok: true, data: RANK } }));
    renderRouter('./app', { initialUrl: '/photos' });
    await pick(1, 2, 3);
    expect(screen.getByTestId('photos-app-any').props.accessibilityState?.selected).toBe(true);
    // Without a dating app in the profile, the common ones are offered.
    expect(screen.getByTestId('photos-app-tinder')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('photos-run'));
    });
    await screen.findByTestId('photos-result');
    expect(JSON.parse(String((jest.mocked(spy).mock.calls[0]![1] as RequestInit).body)).app).toBe('');
  });

  it('says so when no photo is usable', async () => {
    onboard();
    mockAI(() => ({ body: { ok: true, data: { readable: false, issue: 'Ce sont des captures d’écran, pas des photos de toi.', ranking: [], summary: '', missing: '' } } }));
    renderRouter('./app', { initialUrl: '/photos' });
    await pick(1, 2);
    await act(async () => {
      fireEvent.press(screen.getByTestId('photos-run'));
    });
    expect(await screen.findByText('Ce sont des captures d’écran, pas des photos de toi.')).toBeTruthy();
    expect(screen.queryByTestId('photos-result')).toBeNull();
  });

  it('shows the error and retries', async () => {
    onboard();
    let calls = 0;
    mockAI(() => (++calls === 1 ? { status: 503, body: { ok: false, error: { code: 'overloaded', message: 'Busy', retryable: true } } } : { body: { ok: true, data: RANK } }));
    renderRouter('./app', { initialUrl: '/photos' });
    await pick(1, 2, 3);
    await act(async () => {
      fireEvent.press(screen.getByTestId('photos-run'));
    });
    await act(async () => {
      fireEvent.press(await screen.findByText('Try again'));
    });
    expect(await screen.findByTestId('photos-result')).toBeTruthy();
    expect(calls).toBe(2);
  });

  it('opens from the Fil tab, with its VIP badge', async () => {
    onboard();
    renderRouter('./app', { initialUrl: '/fil' });
    const tile = await screen.findByTestId('tool-photos');
    expect(within(tile).getByText('VIP')).toBeTruthy();
    fireEvent.press(tile);
    expect(await screen.findByTestId('screen-photos')).toBeTruthy();
  });
});
