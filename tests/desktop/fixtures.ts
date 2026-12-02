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
    async ({}, use) => {
      if (!REAL_PHONE) return use(null);
      const [device] = await _android.devices();
      if (!device) throw new Error('No Android phone or emulator found by adb (start one: see scripts/phone-browser-android.sh).');
      await use(device);
      await device.close();
    },
    { scope: 'worker' },
  ],
  // (On the phone, the usual context is made but left unused: Playwright can't skip it.)
  context: async ({ phone, context, baseURL, locale, timezoneId }, use) => {
    if (!phone) return use(context);
    const real = await phone.launchBrowser({ baseURL, locale, timezoneId, reducedMotion: 'reduce', hasTouch: true });
    await wipe(real);
    // Like a person who allows it when Chrome asks (Chrome's question would stop the test).
    await real.grantPermissions(['clipboard-read', 'clipboard-write']);
    // Tabs left by the previous test closed: one fresh tab.
    const pages = real.pages();
    for (const p of pages.slice(1)) await p.close();
    await pages[0]?.goto('about:blank');
    await use(real);
    await real.close();
  },
  page: async ({ phone, context }, use) => {
    await use(phone ? (context.pages()[0] ?? (await context.newPage())) : await context.newPage());
  },
  realPhone: async ({ phone, page }, use) => {
    await use(phone ? page : null);
  },
});

export { expect };
export type { Browser, Page } from '@playwright/test';
