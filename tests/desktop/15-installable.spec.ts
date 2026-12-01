/**
 * The production build as people will get it (DESKTOP_BUILD=1): installable
 * (a valid manifest with its icons, a service worker in control), opening
 * without a connection once visited, and no development tools on screen.
 */
import { expect, test } from '@playwright/test';
import { expectNoErrors, id, onboard, resetMock, shot, signIn, watchErrors } from './helpers';

test.skip(!process.env.DESKTOP_BUILD, 'production build only: DESKTOP_BUILD=1');

test('installable, opens offline', async ({ page, context, baseURL }, info) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);
  await resetMock();

  // The manifest and every icon it names.
  const manifest = (await (await page.request.get('/manifest.webmanifest')).json()) as { name: string; start_url: string; display: string; icons: { src: string; sizes: string; purpose: string }[] };
  expect(manifest.name).toBe('Fil');
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).status()).toBe(200);

  await signIn(page, 'member');
  await onboard(page, 'example');
  // No development tools (the floating button, error overlays) in the real thing.
  await expect(page.locator('text=/Log \\d+ of/')).toHaveCount(0);
  const controlled = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return !!reg.active;
  });
  expect(controlled).toBe(true);
  await page.reload();
  await expect(id(page, 'screen-person')).toBeVisible({ timeout: 30_000 });
  await shot(page, info, 'online');

  // Offline: Fil still opens, with everything on this computer.
  await context.setOffline(true);
  await page.goto(`${baseURL}/`);
  await expect(id(page, 'screen-home')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/hors ligne/i).filter({ visible: true }).first()).toBeVisible();
  await page.getByTestId('side-people').filter({ visible: true }).first().click();
  await expect(id(page, 'person-row-Maya')).toBeVisible();
  await shot(page, info, 'offline');
  await context.setOffline(false);
  expectNoErrors(errors);
});
