/**
 * Shared steps of the computer tour: fresh stand-in accounts, signing in,
 * onboarding, screenshots, and checks every page must pass (no crash, no
 * console error, nothing cut off or overflowing the window).
 */
import { expect, type Page, type TestInfo } from '@playwright/test';
import { execFileSync } from 'node:child_process';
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
  // Pressed on the button itself, not at a spot on the screen: a press sent late (a busy
  // machine) once it's gone would land on whatever the next page has there.
  void page.addLocatorHandler(button, (b) => b.dispatchEvent('click').catch(() => undefined), { noWaitAfter: true });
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
    // A phone browser's share menu can't be driven by a test: what it's given is recorded.
    // (Playwright's WebKit lacks navigator.share; a real iPhone's Safari has it.)
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) {
      navigator.share = (data?: ShareData) => {
        (window as unknown as { __shared?: string }).__shared = data?.text ?? '';
        return Promise.resolve();
      };
    }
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
    // (Firefox reports a request failing offline as "CORS request did not succeed".)
    if (/Failed to load resource|net::ERR_|status of 4\d\d|due to access control checks|CORS request did not succeed/.test(text)) return;
    // Chrome on a phone notes a finger landing while a scroll is still moving (it can't be cancelled then): not Fil's error.
    if (/Ignored attempt to cancel a touch\w+ event with cancelable=false/.test(text)) return;
    errors.push(`console: ${text.slice(0, 400)}`);
  });
  return errors;
}

export function expectNoErrors(errors: string[]): void {
  expect(errors, errors.join('\n')).toEqual([]);
}

/** The visible element with this testID (pages left behind stay in the page, hidden). */
export const id = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true }).first();

/**
 * Clicks the element (Playwright scrolls it into view and waits until it holds still).
 * On a real phone (android-real), a finger's tap: touch events, not a mouse.
 */
export async function tap(page: Page, testId: string): Promise<void> {
  if (!isRealPhone(page)) return id(page, testId).click();
  const el = id(page, testId);
  const field = await el.evaluate((e) => e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement, null, { timeout: 15_000 });
  // The keyboard up and a button to tap: the keyboard put away first, like a tap on an empty
  // spot (what's under the keys, or a footer that steps aside while typing, comes back; the
  // page stops moving before the tap). A real finger's tap straight on a button with the
  // keyboard up works too (checked by hand on the emulator); events sent to the page alone
  // don't while the keyboard goes down.
  if (!field && keyboardShown()) {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.waitForTimeout(400);
  }
  // A person taps what they see once it holds still (the keyboard coming up or down moves the page).
  await stillScreen(page);
  await el.tap();
  // A text field: typing starts once Chrome has put the cursor in it (a person waits for the keyboard).
  if (field) await expect.poll(() => el.evaluate((e) => e === document.activeElement, null, { timeout: 2000 }).catch(() => true), { timeout: 3000 }).toBe(true);
}

/**
 * Types into the field that has the cursor, once one has it: a phone's browser puts the
 * cursor in a tapped field a moment later (a person waits for the keyboard to come up).
 */
export async function typeHere(page: Page, text: string): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName ?? '')), { timeout: 5000 })
    .toBe(true);
  await page.keyboard.type(text);
}

/** The phone's keyboard is up (android-real). */
function keyboardShown(): boolean {
  return /mInputShown=true/.test(adb('shell', 'dumpsys', 'input_method'));
}

/** The element is in the part of the page the person sees (not scrolled away, not under the keyboard). */
async function inSight(page: Page, el: ReturnType<Page['locator']>): Promise<boolean> {
  if (!(await el.isVisible().catch(() => false))) return false;
  await el.scrollIntoViewIfNeeded().catch(() => undefined);
  const box = await el.boundingBox().catch(() => null);
  if (!box) return false;
  const h = await page.evaluate(() => visualViewport!.height);
  return box.y + box.height / 2 > 0 && box.y + box.height / 2 < h;
}

/** A real phone's browser (android-real): no window size Playwright set, the phone's own screen. */
export function isRealPhone(page: Page): boolean {
  return page.viewportSize() === null;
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
    // It comes a moment after the screen settles (600 ms): wait for it (isVisible alone doesn't wait).
    const shown = await c
      .waitFor({ state: 'visible', timeout: 1200 })
      .then(() => true)
      .catch(() => false);
    if (!shown) return;
    await c.dispatchEvent('click', undefined, { timeout: 3000 }).catch(() => undefined);
    await id(page, 'celebration').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => undefined);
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

/* ------------------------------------------------ computer or phone browser */

/** The phone layout (a phone's browser, or a narrow window): tab bar, no sidebar. */
export function isPhone(page: Page): boolean {
  if (isRealPhone(page)) return true;
  return page.viewportSize()!.width < 900;
}

type Section = 'home' | 'people' | 'fil' | 'radar' | 'dates' | 'you';
/** To one of the five sections: the sidebar on a computer, the tab bar on a phone. */
export async function go(page: Page, section: Section): Promise<void> {
  // The dates live under the Radar: its "Tes dates" card.
  if (section === 'dates') {
    await go(page, 'radar');
    return tap(page, 'radar-dates');
  }
  if (!isPhone(page)) return tap(page, `side-${section}`);
  // A page opened on top hides the tab bar: back out first, like a person would.
  for (let i = 0; i < 6 && !(await id(page, `tab-${section}`).isVisible().catch(() => false)); i++) {
    const back = id(page, 'nav-back');
    if (!(await back.isVisible().catch(() => false))) break;
    await back.click();
    await page.waitForTimeout(300);
  }
  await tap(page, `tab-${section}`);
}

/** The account page: the sidebar's account button, or "Toi" > account on a phone. */
export async function openAccount(page: Page): Promise<void> {
  if (!isPhone(page)) return tap(page, 'sidebar-account');
  await go(page, 'you');
  await tap(page, 'settings-account');
}

/** "Analyze a conversation": the sidebar's button, or home's on a phone. */
export async function analyze(page: Page): Promise<void> {
  if (!isPhone(page)) return tap(page, 'sidebar-analyze');
  await go(page, 'home');
  await tap(page, 'capture-screenshot');
}

/** What a long press does on a phone: a right-click on a computer, a press held down on a phone. */
export async function longPress(page: Page, target: ReturnType<Page['locator']>): Promise<void> {
  if (!isPhone(page)) return target.click({ button: 'right' });
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  if (isRealPhone(page)) return realLongPress(page, target);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(800);
  await page.mouse.up();
}

/**
 * A phone hands some links to an app (Google Calendar, Maps): back to Chrome with the
 * phone's Back button, like a person would. Nothing to do elsewhere, or when Chrome is in front.
 */
export async function backToBrowser(page: Page): Promise<void> {
  if (!isRealPhone(page)) return;
  const chromeInFront = () => /topResumedActivity=.*com\.android\.chrome/.test(adb('shell', 'dumpsys', 'activity', 'activities'));
  // The app takes a moment to come up: a Back pressed before it would leave Fil's tab instead.
  await new Promise((r) => setTimeout(r, 2500));
  for (let i = 0; i < 2 && !chromeInFront(); i++) {
    adb('shell', 'input keyevent KEYCODE_BACK');
    await new Promise((r) => setTimeout(r, 2500));
  }
  // Still in the app (some take two Backs and more to leave): Chrome reopened, on its last tab.
  if (!chromeInFront()) {
    adb('shell', 'am', 'start', '-n', 'com.android.chrome/com.google.android.apps.chrome.Main');
    await new Promise((r) => setTimeout(r, 2000));
  }
  await page.bringToFront();
}

/** A command on the plugged-in phone / emulator (android-real). */
export function adb(...args: string[]): string {
  return execFileSync('adb', args, { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
}

/** Waits until the visible part of the page keeps the same size for a moment (keyboard done moving). */
async function stillScreen(page: Page): Promise<void> {
  let last = '';
  for (let i = 0; i < 20; i++) {
    const now = await page.evaluate(() => `${Math.round(visualViewport!.height)}/${Math.round(visualViewport!.offsetTop)}/${innerHeight}`);
    if (now === last) return;
    last = now;
    await page.waitForTimeout(200);
  }
}

/** Where the page sits on the screen, from a finger put down in the middle of it and taken back (cancelled). */
async function pageOffset(page: Page, dpr: number): Promise<{ x: number; y: number }> {
  const size = adb('shell', 'wm', 'size').match(/(\d+)x(\d+)/);
  const mid = { x: Math.round(Number(size?.[1] ?? 1080) / 2), y: Math.round(Number(size?.[2] ?? 2400) / 2) };
  await page.evaluate(() => {
    const w = window as unknown as { __mid?: { x: number; y: number } };
    w.__mid = undefined;
    document.addEventListener('touchstart', (e) => (w.__mid = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY }), { capture: true, once: true, passive: true });
  });
  adb('shell', 'input', 'motionevent', 'DOWN', `${mid.x}`, `${mid.y}`);
  adb('shell', 'input', 'motionevent', 'CANCEL', `${mid.x}`, `${mid.y}`);
  const seen = (await page.waitForFunction(() => (window as unknown as { __mid?: { x: number; y: number } }).__mid, null, { timeout: 5000 }).then((h) => h.jsonValue()))!;
  return { x: mid.x - seen.x * dpr, y: mid.y - seen.y * dpr };
}

/** Where the page sits on the phone's screen: screen px = offset + page px * dpr (learnt at each long press). */
const offsets = new WeakMap<Page, { x: number; y: number }>();

/**
 * A real finger held down, through Android itself (Chrome's own long-press gesture, its
 * menu and text selection included: events sent to the page alone don't make one).
 * The finger goes down where the element should be; if it lands elsewhere (the page
 * moved), it's taken back without pressing anything (cancelled) and put down again.
 */
async function realLongPress(page: Page, target: ReturnType<Page['locator']>): Promise<void> {
  await realPress(page, target, 900);
  // Fil's menu, not the phone's text selection (and its "Copy / Search" bubble) as well.
  const selected = await page.evaluate(() => String(getSelection() ?? ''));
  if (selected) throw new Error(`a long press selected text on the phone: "${selected}"`);
}

/** The mark put on the element pressed, taken off (from the page: the element may be gone, a card closed by the press). */
async function unmark(page: Page): Promise<void> {
  await page.evaluate(() => document.querySelectorAll('[data-press-here]').forEach((e) => e.removeAttribute('data-press-here'))).catch(() => undefined);
}

/** A real finger on the element, held `holdMs` (0: a tap). See realLongPress. */
async function realPress(page: Page, target: ReturnType<Page['locator']>, holdMs: number): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    await stillScreen(page);
    // And the element itself in place (a message moving to the other side, a list settling).
    let box = (await target.boundingBox())!;
    for (let i = 0; i < 15; i++) {
      await page.waitForTimeout(150);
      const now = (await target.boundingBox())!;
      if (Math.abs(now.x - box.x) < 1 && Math.abs(now.y - box.y) < 1) break;
      box = now;
    }
    await target.evaluate((e) => e.setAttribute('data-press-here', ''));
    const dpr = await page.evaluate(() => devicePixelRatio);
    const off = offsets.get(page) ?? (await pageOffset(page, dpr));
    const p = { x: Math.round(off.x + (box.x + box.width / 2) * dpr), y: Math.round(off.y + (box.y + box.height / 2) * dpr) };
    await page.evaluate(() => {
      const w = window as unknown as { __press?: { x: number; y: number; hit: boolean } };
      w.__press = undefined;
      document.addEventListener(
        'touchstart',
        (e) => (w.__press = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY, hit: !!(e.target as Element).closest?.('[data-press-here]') }),
        { capture: true, once: true, passive: true },
      );
    });
    adb('shell', 'input', 'motionevent', 'DOWN', `${p.x}`, `${p.y}`);
    const seen = await page
      .waitForFunction(() => (window as unknown as { __press?: { x: number; y: number; hit: boolean } }).__press, null, { timeout: 3000 })
      .then((h) => h.jsonValue())
      .catch(() => null);
    if (!seen) {
      // Landed outside the page (Chrome's bar): taken back, and the page found again from
      // the middle of the screen, which is always the page.
      adb('shell', 'input', 'motionevent', 'CANCEL', `${p.x}`, `${p.y}`);
      offsets.set(page, await pageOffset(page, dpr));
      continue;
    }
    offsets.set(page, { x: p.x - seen.x * dpr, y: p.y - seen.y * dpr });
    if (seen.hit) {
      if (holdMs) await page.waitForTimeout(holdMs);
      adb('shell', 'input', 'motionevent', 'UP', `${p.x}`, `${p.y}`);
      await unmark(page);
      await page.waitForTimeout(400);
      return;
    }
    adb('shell', 'input', 'motionevent', 'CANCEL', `${p.x}`, `${p.y}`);
    await unmark(page);
  }
  throw new Error('real finger: it never landed on the element');
}

/**
 * Closes the open menu or question without choosing: Escape on a computer,
 * a tap on the dimmed screen above the sheet on a phone.
 */
export async function dismiss(page: Page): Promise<void> {
  if (!isPhone(page)) return page.keyboard.press('Escape');
  if (isRealPhone(page)) return page.touchscreen.tap(await page.evaluate(() => innerWidth / 2), 12);
  await page.mouse.click(page.viewportSize()!.width / 2, 12);
}

/** Leaves the page: Escape on a computer, the back / x button on a phone (no Escape key there). */
export async function leave(page: Page): Promise<void> {
  if (!isPhone(page)) return page.keyboard.press('Escape');
  await tap(page, 'nav-back');
}

/** A touch screen without a mouse (phone, tablet): Fil uses the device's own share menu there. */
export async function touchOnly(page: Page): Promise<boolean> {
  return page.evaluate(() => !matchMedia('(hover: hover) and (pointer: fine)').matches);
}
