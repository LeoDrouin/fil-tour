/**
 * The tour's `test`: the usual Playwright browsers, or, with REAL_PHONE=android
 * (project "android-real"), the real Chrome of an Android phone or emulator
 * plugged in with adb: the phone's own screen size, touch, keyboard and
 * address bar, nothing imitated. See scripts/phone-browser-android.sh.
 *
 * On the phone, every test starts from a Chrome without Fil's data (the site's
 * storage, service worker and permissions are wiped before each test).
 */
import { _android, expect, test as base, type AndroidDevice, type BrowserContext, type Page } from '@playwright/test';

export const REAL_PHONE = process.env.REAL_PHONE === 'android';

interface Fixtures {
  /** The real phone's page in the android-real run, null otherwise. */
  realPhone: Page | null;
}
interface WorkerFixtures {
  phone: AndroidDevice | null;
}

const ORIGINS = ['http://localhost:8098', 'http://localhost:8099'];

async function wipe(context: BrowserContext): Promise<void> {
  const page = context.pages()[0] ?? (await context.newPage());
  const cdp = await context.newCDPSession(page);
  for (const origin of ORIGINS) await cdp.send('Storage.clearDataForOrigin', { origin, storageTypes: 'all' });
  await cdp.detach();
  await context.clearPermissions();
  await context.clearCookies();
}

export const test = base.extend<Fixtures, WorkerFixtures>({
  phone: [
    async ({}, provide) => {
      if (!REAL_PHONE) return provide(null);
      const [device] = await _android.devices();
      if (!device) throw new Error('No Android phone or emulator found by adb (start one: see scripts/phone-browser-android.sh).');
      await provide(device);
      await device.close();
    },
    { scope: 'worker' },
  ],
  // (On the phone, the usual context is made but left unused: Playwright can't skip it.)
  context: async ({ phone, context, baseURL, locale, timezoneId }, provide) => {
    if (!phone) return provide(context);
    // A fresh Chrome for each test (the test can't close a phone's tabs: they'd pile up), in
    // French like the person's phone (no "translate this page?" offer over Fil), notifications
    // allowed for Chrome itself (each site still asks).
    await phone.shell('pm clear com.android.chrome');
    await phone.shell('pm grant com.android.chrome android.permission.POST_NOTIFICATIONS');
    await phone.shell('cmd locale set-app-locales com.android.chrome --locales fr-FR');
    const real = await phone.launchBrowser({ baseURL, locale, timezoneId, reducedMotion: 'reduce', hasTouch: true });
    await wipe(real);
    // Like a person who allows it when Chrome asks (Chrome's question would stop the test).
    await real.grantPermissions(['clipboard-read', 'clipboard-write']);
    const pages = real.pages();
    await pages[0]?.goto('about:blank');
    await pages[0]?.bringToFront();
    await provide(real);
    await real.close();
  },
  page: async ({ phone, context }, provide) => {
    await provide(phone ? (context.pages()[0] ?? (await context.newPage())) : await context.newPage());
  },
  realPhone: async ({ phone, page }, provide) => {
    await provide(phone ? page : null);
  },
});

export { expect };
export type { Browser, Page } from '@playwright/test';
