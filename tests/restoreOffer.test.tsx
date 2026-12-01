/**
 * Signing in on a new phone with a cloud backup: the onboarding offers to
 * restore it first, instead of quietly starting from scratch.
 */
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useIntroStore } from '@/state/introStore';
import { useProfileStore } from '@/state/profileStore';

const mockBackup = { info: null as null | { at: string; sizeBytes: number }, code: null as string | null };

jest.mock('@/services/backup', () => ({
  ...jest.requireActual('@/services/backup'),
  savedCode: () => Promise.resolve(mockBackup.code),
}));
jest.mock('@/services/sync/sync', () => ({
  ...jest.requireActual('@/services/sync/sync'),
  cloudInfo: () => Promise.resolve(mockBackup.info),
}));

jest.setTimeout(30000);

beforeEach(() => {
  useProfileStore.getState().reset();
  useIntroStore.getState().finish(null);
});

it('offers the backup when this phone has none of its code', async () => {
  mockBackup.info = { at: '2026-11-20T10:00:00.000Z', sizeBytes: 1200 };
  mockBackup.code = null;
  renderRouter('./app', { initialUrl: '/onboarding' });
  expect(await screen.findByTestId('onb-restore')).toBeTruthy();
  fireEvent.press(screen.getByTestId('onb-restore-go'));
  expect(await screen.findByTestId('screen-account')).toBeTruthy();
});

it('says nothing without a backup, or when this phone already has it', async () => {
  mockBackup.info = null;
  renderRouter('./app', { initialUrl: '/onboarding' });
  expect(await screen.findByTestId('screen-onboarding')).toBeTruthy();
  expect(screen.queryByTestId('onb-restore')).toBeNull();
  screen.unmount();

  mockBackup.info = { at: '2026-11-20T10:00:00.000Z', sizeBytes: 1200 };
  mockBackup.code = 'AAAAA-BBBBB-CCCCC-DDDDD-EEEEE';
  renderRouter('./app', { initialUrl: '/onboarding' });
  expect(await screen.findByTestId('screen-onboarding')).toBeTruthy();
  expect(screen.queryByTestId('onb-restore')).toBeNull();
});
