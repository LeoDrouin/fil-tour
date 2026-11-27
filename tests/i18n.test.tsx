/**
 * Language support: dictionary consistency, French output from the engine,
 * and switching language inside the app.
 */
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { en, fr, type Key } from '@/i18n/dictionary';
import { setLanguage, t } from '@/i18n';
import { readPerson } from '@/domain/reading';
import { relativeFuture, relativeTime } from '@/utils/time';
import { engagedThread, NOW, person } from '@/domain/testing/fixtures';
import { deleteAllData } from '@/state/actions';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(() => Promise.resolve({ ok: false, reason: 'cancelled', message: '' })),
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));

jest.setTimeout(30000);

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

afterEach(() => setLanguage('en'));

describe('dictionary', () => {
  it('uses the same placeholders in English and French', () => {
    const mismatched = (Object.keys(en) as Key[]).filter((k) => placeholders(en[k]) !== placeholders(fr[k]));
    expect(mismatched).toEqual([]);
  });

  it('has no empty translations', () => {
    expect((Object.keys(fr) as Key[]).filter((k) => !fr[k].trim())).toEqual([]);
  });
});

describe('engine in French', () => {
  it('produces French next moves and times', () => {
    setLanguage('fr');
    const r = readPerson(person(engagedThread()), [], NOW);
    expect(r.move.headline).toBe('Bon moment pour proposer un date à Emma');
    expect(r.signals.metrics.engagement.label).toBe('Engagement');
    expect(r.signals.metrics.momentum.label).toBe('Dynamique');
    expect(relativeTime(new Date(NOW.getTime() - 3 * 3600_000).toISOString(), NOW)).toBe('il y a 3 h');
    const tomorrow = new Date(NOW);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(19, 30, 0, 0);
    expect(relativeFuture(tomorrow.toISOString(), NOW)).toBe('demain à 19:30');
  });

  it('falls back to English by default', () => {
    expect(t('tab.home')).toBe('Home');
  });
});

describe('in the app', () => {
  beforeEach(async () => {
    await deleteAllData();
    useProfileStore.getState().update({ name: 'Leo' });
    useProfileStore.getState().completeOnboarding();
  });

  it('renders in French and switches back to English from the You tab', async () => {
    useProfileStore.getState().update({ language: 'fr' });
    renderRouter('./app', { initialUrl: '/(tabs)/you' });
    expect(await screen.findByTestId('screen-you')).toBeTruthy();
    expect(screen.getByText('Comment Fil écrit pour toi')).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByText('English'));
    });
    await waitFor(() => expect(useProfileStore.getState().profile.language).toBe('en'));
    expect(await screen.findByText('How Fil writes for you')).toBeTruthy();
  });

  it('puts the chosen tools first on Home', async () => {
    useProfileStore.getState().update({ helpWith: ['openers', 'profile'] });
    usePeopleStore.getState().addPerson({ name: 'Zoe', source: 'hinge' });
    renderRouter('./app', { initialUrl: '/' });
    await screen.findByTestId('tool-openers');
    const order = screen.getAllByTestId(/^tool-/).map((n) => n.props.testID);
    expect(order.slice(0, 2)).toEqual(['tool-openers', 'tool-profile']);
    expect(order).toHaveLength(6);
  });
});
