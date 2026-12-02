/**
 * @jest-environment jsdom
 */
/**
 * Offline or not (src/services/online.ts): in a browser, the browser's own
 * answer, even while NetInfo still says otherwise (it lagged seconds behind a
 * connection coming back); NetInfo refreshed on the browser's online/offline
 * events. The apps keep asking NetInfo.
 */
import { Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';

type Mod = typeof import('../online');
function load(): Mod {
  let mod!: Mod;
  jest.isolateModules(() => {
    mod = require('../online') as Mod;
  });
  return mod;
}
function setOS(os: string): void {
  Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
}
function setOnline(on: boolean): void {
  Object.defineProperty(window.navigator, 'onLine', { value: on, configurable: true });
}

const realOS = Platform.OS;
afterEach(() => setOS(realOS));

it('a browser: what the browser says, whatever NetInfo still holds', async () => {
  setOS('web');
  (NetInfo.fetch as jest.Mock).mockResolvedValue({ isConnected: false });
  setOnline(true);
  expect(await load().deviceOffline()).toBe(false);
  setOnline(false);
  expect(await load().deviceOffline()).toBe(true);
});

it('a browser: NetInfo refreshed the moment the connection goes or comes back', () => {
  setOS('web');
  const refresh = NetInfo.refresh as jest.Mock;
  refresh.mockClear();
  refresh.mockResolvedValue({ isConnected: true });
  load().startWebOnlineEvents();
  window.dispatchEvent(new Event('online'));
  window.dispatchEvent(new Event('offline'));
  expect(refresh).toHaveBeenCalledTimes(2);
});

it('the apps: NetInfo', async () => {
  setOS('ios');
  (NetInfo.fetch as jest.Mock).mockResolvedValueOnce({ isConnected: false });
  expect(await load().deviceOffline()).toBe(true);
  (NetInfo.fetch as jest.Mock).mockResolvedValueOnce({ isConnected: true });
  expect(await load().deviceOffline()).toBe(false);
});
