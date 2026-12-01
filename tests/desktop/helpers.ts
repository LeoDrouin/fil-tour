/**
 * Shared steps of the computer tour: fresh stand-in accounts, signing in,
 * onboarding, screenshots, and checks every page must pass (no crash, no
 * console error, nothing cut off or overflowing the window).
 */
import { expect, type Page, type TestInfo } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

export const MOCK = 'http://localhost:8787';
export const ACCOUNTS = {
  member: { email: 'membre@fil.test', password: 'fil-membre-2026', name: 'Camille' },
  admin: { email: 'admin@fil.test', password: 'fil-admin-2026', name: 'Leo' },
} as const;

export async function resetMock(): Promise<void> {
  const res = await fetch(`${MOCK}/__mock/reset`, { method: 'POST' });
  expect(res.ok).toBe(true);
}

const handlers = new WeakMap<Page, ReturnType<Page['getByTestId']>>();
function autoCloseCelebrations(page: Page): void {
  const button = page.getByTestId('celebration-continue').filter({ visible: true }).first();
  handlers.set(page, button);
  void page.addLocatorHandler(button, (b) => b.click(), { noWaitAfter: true });
}
/** For a test about the celebration itself: no closing it automatically until `resume()`. */
export async function pauseAutoClose(page: Page): Promise<() => void> {
  const button = handlers.get(page);
  if (button) await page.removeLocatorHandler(button);
  return () => autoCloseCelebrations(page);
}

/** Errors the page logs; checked at the end of each test (see expectNoErrors). */
/**
 * Test browsers without clipboard permission (WebKit, Firefox) refuse what a real
 * browser allows right after a click: there, writes land in a stand-in the
 * tests can read (clipboard()).
 */
function standInClipboard(page: Page): void {
  void page.addInitScript(() => {
    const clip = navigator.clipboard;
    if (!clip) return;
    const write = clip.writeText.bind(clip);
    const read = clip.readText.bind(clip);
    const w = window as unknown as { __clip?: string };
    clip.writeText = (text: string) =>
      write(text).then(
        () => {
          w.__clip = text;
        },
        () => {
          w.__clip = text;
        },
      );
    clip.readText = () => read().catch(() => w.__clip ?? '');
  });
}

export function watchErrors(page: Page): string[] {
  standInClipboard(page);
  // "Bien joué !" can come a moment after an action: when it stands in the way of the next click, it's closed first.
  // Several can come in a row: no waiting for "none left" after each.
  autoCloseCelebrations(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    // WebKit reports a request failing offline as a page error ("… due to access control checks").
    if (/due to access control checks|Load failed/.test(e.message)) return;
    errors.push(`pageerror: ${e.message}`);
  });
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    // The browser reports failed requests the app expects (offline tests, refused sign-ins).
    if (/Failed to load resource|net::ERR_|status of 4\d\d|due to access control checks/.test(text)) return;
    errors.push(`console: ${text.slice(0, 400)}`);
  });
  return errors;
}

export function expectNoErrors(errors: string[]): void {
  expect(errors, errors.join('\n')).toEqual([]);
}

/** The visible element with this testID (pages left behind stay in the page, hidden). */
export const id = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true }).first();

/** Clicks the element (Playwright scrolls it into view and waits until it holds still). */
export async function tap(page: Page, testId: string): Promise<void> {
  await id(page, testId).click();
}

let shotIndex = 0;
/** A screenshot named after the test and the step, in tests/desktop/shots/<project>/. */
export async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  const dir = path.join('tests', 'desktop', 'shots', info.project.name);
  fs.mkdirSync(dir, { recursive: true });
  shotIndex++;
  const file = path.join(dir, `${info.title.replace(/[^\w-]+/g, '_').slice(0, 40)}-${String(shotIndex).padStart(3, '0')}-${name}.png`);
  await page.waitForTimeout(350);
  await page.screenshot({ path: file });
}

/** Nothing sticks out of the window sideways (a sign of a layout made for a phone). */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
}

export async function openApp(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
}

export async function signIn(page: Page, who: keyof typeof ACCOUNTS): Promise<void> {
  const a = ACCOUNTS[who];
  await openApp(page);
  await id(page, 'screen-welcome').or(id(page, 'screen-login')).waitFor();
  if (await id(page, 'screen-welcome').isVisible()) await tap(page, 'welcome-have-account');
  await id(page, 'screen-login').waitFor();
  // The form opens on "create an account": switch to signing in.
  if (await id(page, 'account-username').isVisible()) await tap(page, 'account-switch');
  await id(page, 'account-email').fill(a.email);
  await id(page, 'account-password').fill(a.password);
  await id(page, 'account-password').press('Enter');
}

/** Onboarding right after signing in (the name comes from the account). Lands on home. */
export async function onboard(page: Page, then: 'home' | 'example' = 'home'): Promise<void> {
  await id(page, 'screen-onboarding').waitFor({ timeout: 30_000 });
  for (let i = 0; i < 5; i++) await tap(page, 'onb-next');
  await tap(page, 'onb-notif-skip');
  await tap(page, `onb-${then}`);
  if (then === 'home') await id(page, 'screen-home').waitFor();
  else await id(page, 'screen-person').waitFor();
  await closeCelebration(page);
}

/** "Bien joué !" / "Nouveau badge !" popups that come after some steps. */
export async function closeCelebration(page: Page): Promise<void> {
  for (let i = 0; i < 3; i++) {
    const c = id(page, 'celebration-continue');
    if (await c.isVisible({ timeout: 1200 }).catch(() => false)) await c.click({ timeout: 3000 }).catch(() => undefined);
    else return;
  }
}

/** Sets an account's plan on the stand-in server, as a payment (or the admin) would. */
export async function setPlan(email: string, plan: 'free' | 'plus' | 'gold' | 'vip'): Promise<void> {
  const res = await fetch(`${MOCK}/__mock/set`, { method: 'POST', body: JSON.stringify({ email, plan }) });
  expect(res.ok).toBe(true);
}

/**
 * A visible element by its text, or by its accessible name (a button whose
 * figure and word are separate texts). Strings match exactly, RegExps freely.
 */
export function txt(page: Page, s: string | RegExp) {
  const exact = typeof s === 'string';
  return page.getByText(s, { exact }).or(page.getByLabel(s, { exact })).filter({ visible: true }).first();
}

/** The same, inside the open dialog (menus, questions). */
export function inDialog(page: Page, s: string | RegExp) {
  const exact = typeof s === 'string';
  const d = page.locator('[aria-modal="true"]').last();
  return d.getByText(s, { exact }).or(d.getByLabel(s, { exact })).filter({ visible: true }).first();
}

/** What's in the clipboard, or null where the browser won't let a page read it (WebKit, Firefox without permission). */
export async function clipboard(page: Page): Promise<string | null> {
  return page.evaluate(() => navigator.clipboard.readText().catch(() => (window as unknown as { __clip?: string }).__clip ?? null));
}
