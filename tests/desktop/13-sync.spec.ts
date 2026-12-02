/**
 * The same account on two devices, kept in sync, end-to-end encrypted.
 * Two separate browsers play "the phone" and "the computer":
 * - sync turned on with a recovery code on one; the other, signed in,
 *   offered "your data is waiting", gets everything with the code;
 * - changes made on either side show up on the other (a message, a
 *   person, a memory deleted), changes made on both sides while one is
 *   offline are all kept;
 * - a wrong code is refused; a new code made on one device makes the other
 *   ask for it; deleting everything on one device empties the other.
 * The stand-in server only ever holds sealed data (checked).
 */
import { expect, test, type Browser, type Page } from './fixtures';
import { ACCOUNTS, closeCelebration, expectNoErrors, go, id, inDialog, MOCK, onboard, openAccount, resetMock, setPlan, shot, signIn, tap, txt, watchErrors, typeHere } from './helpers';

type DeviceOptions = Parameters<Browser['newContext']>[0];
async function device(browser: Browser, width: number, height: number, extra: DeviceOptions = {}): Promise<Page> {
  // Clipboard permissions exist only in Chromium browsers.
  const chromium = browser.browserType().name() === 'chromium';
  const context = await browser.newContext({ viewport: { width, height }, locale: 'fr-FR', timezoneId: 'Europe/Paris', reducedMotion: 'reduce', permissions: chromium ? ['clipboard-read', 'clipboard-write'] : [], ...extra });
  return context.newPage();
}

/** Opens the account page and syncs now (instead of waiting for the next automatic check). */
async function syncNow(page: Page): Promise<void> {
  await openAccount(page);
  await expect(id(page, 'screen-account')).toBeVisible();
  // An automatic sync may be running: the button waits for it (a sync is never stuck for good, see SYNC_TIMEOUT_MS).
  const started = Date.now();
  await expect(id(page, 'backup-now')).toBeEnabled({ timeout: 60_000 });
  const waited = Date.now() - started;
  if (waited > 5000) console.log(`sync button busy for ${waited} ms`);
  await tap(page, 'backup-now');
  await expect(txt(page, /Synchronisé/)).toBeVisible({ timeout: 20_000 });
  await tap(page, 'nav-back');
}

/** What the stand-in server holds for the member: never readable. */
async function cloudCopy(): Promise<string> {
  const login = await fetch(`${MOCK}/auth/v1/token?grant_type=password`, { method: 'POST', body: JSON.stringify({ email: ACCOUNTS.member.email, password: ACCOUNTS.member.password }) });
  const { access_token } = (await login.json()) as { access_token: string };
  const res = await fetch(`${MOCK}/rest/v1/backups?select=*`, { headers: { Authorization: `Bearer ${access_token}` } });
  return JSON.stringify(await res.json());
}

test('two devices, one account, in sync', async ({ browser, realPhone }, info) => {
  test.setTimeout(480_000);
  await resetMock();
  await setPlan('membre@fil.test', 'gold');

  // ---- The phone: data, then sync turned on ----
  // In the phone-browser runs, "the phone" is that phone's browser; otherwise a laptop.
  const use = info.project.use;
  const phone = realPhone
    ? realPhone
    : use.isMobile
    ? await device(browser, use.viewport!.width, use.viewport!.height, { isMobile: true, hasTouch: true, userAgent: use.userAgent, deviceScaleFactor: use.deviceScaleFactor })
    : await device(browser, 1280, 860);
  const phoneErrors = watchErrors(phone);
  await signIn(phone, 'member');
  await onboard(phone, 'example');
  await openAccount(phone);
  await expect(txt(phone, 'Synchro désactivée')).toBeVisible();
  await tap(phone, 'backup-create');
  await expect(txt(phone, 'Ton code de récupération')).toBeVisible();
  const code = (await phone.locator('text=/^[0-9A-Z]{5}(-[0-9A-Z]{5}){4}$/').first().textContent())!.trim();
  expect(code).toMatch(/^[0-9A-Z]{5}(-[0-9A-Z]{5}){4}$/);
  await txt(phone, 'Copier le code').click();
  if (browser.browserType().name() === 'chromium') expect(await phone.evaluate(() => navigator.clipboard.readText())).toBe(code);
  await tap(phone, 'backup-code-saved');
  await expect(txt(phone, /^Synchronisé/)).toBeVisible({ timeout: 20_000 });
  await shot(phone, info, 'phone-sync-on');
  const sealed = await cloudCopy();
  // Phrases with spaces and accents can't appear by chance in sealed (base64) data.
  expect(sealed).not.toMatch(/littéralement|Rencontre sur|Maya |Exemple/);

  // ---- The computer: signs in, finds its data waiting ----
  const computer = await device(browser, 1440, 900);
  const computerErrors = watchErrors(computer);
  await signIn(computer, 'member');
  await expect(id(computer, 'onb-restore')).toBeVisible({ timeout: 30_000 });
  await shot(computer, info, 'computer-data-waiting');
  await tap(computer, 'onb-restore-go');
  await expect(id(computer, 'backup-join')).toBeVisible();
  // A wrong code is refused, nothing changes.
  await id(computer, 'backup-code-input').fill('AAAAA-BBBBB-CCCCC-DDDDD-EEEEE');
  await tap(computer, 'backup-join-go');
  await expect(txt(computer, 'Ce code n’ouvre pas tes données.')).toBeVisible();
  // The right one, typed in lower case with spaces: accepted.
  await id(computer, 'backup-code-input').fill(code.toLowerCase().replace(/-/g, ' '));
  await id(computer, 'backup-code-input').press('Enter');
  await expect(txt(computer, 'Cet appareil est synchronisé')).toBeVisible({ timeout: 20_000 });
  // Straight into the app (the onboarding was done on the phone), with Maya.
  await expect(id(computer, 'screen-home')).toBeVisible({ timeout: 20_000 });
  await go(computer, 'people');
  await expect(id(computer, 'person-row-Maya')).toBeVisible();
  await shot(computer, info, 'computer-joined');

  // ---- A change on the computer reaches the phone ----
  await tap(computer, 'person-row-Maya');
  await tap(computer, 'qa-conversation');
  await id(computer, 'composer-input').fill('Écrit sur l’ordinateur');
  await id(computer, 'composer-input').press('Enter');
  await expect(txt(computer, 'Écrit sur l’ordinateur')).toBeVisible();
  await tap(computer, 'nav-back');
  await syncNow(computer);
  await syncNow(phone);
  await go(phone, 'people');
  await tap(phone, 'person-row-Maya');
  await tap(phone, 'qa-conversation');
  await expect(txt(phone, 'Écrit sur l’ordinateur')).toBeVisible();
  await tap(phone, 'nav-back');
  await tap(phone, 'nav-back');

  // ---- On its own, without pressing anything (automatic check while in front) ----
  await tap(phone, 'people-add');
  await id(phone, 'person-name').fill('Inès');
  await tap(phone, 'person-submit');
  await expect(txt(phone, 'Inès est dans ta liste')).toBeVisible();
  await closeCelebration(phone);
  await go(computer, 'people');
  await expect(id(computer, 'person-row-Inès')).toBeVisible({ timeout: 45_000 });

  // ---- Both change while the computer is offline: everything is kept ----
  await computer.context().setOffline(true);
  await tap(computer, 'person-row-Inès');
  await tap(computer, 'person-edit');
  await txt(computer, 'Notes (facultatif)').click();
  await typeHere(computer, 'Vue au concert');
  await tap(computer, 'person-submit');
  await tap(computer, 'nav-back');
  await go(phone, 'people');
  await tap(phone, 'people-add');
  await id(phone, 'person-name').fill('Tom');
  await tap(phone, 'person-submit');
  await closeCelebration(phone);
  await syncNow(phone);
  await computer.context().setOffline(false);
  // Back online: it syncs on its own.
  await go(computer, 'people');
  await expect(id(computer, 'person-row-Tom')).toBeVisible({ timeout: 45_000 });
  await syncNow(computer);
  await syncNow(phone);
  await go(phone, 'people');
  await tap(phone, 'person-row-Inès');
  await tap(phone, 'person-edit');
  await expect(id(phone, 'screen-edit-person')).toBeVisible();
  expect(await phone.locator('textarea:visible, input:visible').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toContain('Vue au concert');
  await tap(phone, 'nav-back');
  await tap(phone, 'nav-back');

  // ---- A deletion travels too ----
  await tap(computer, 'person-row-Tom');
  await tap(computer, 'person-menu');
  await tap(computer, 'person-delete');
  await inDialog(computer, 'Supprimer définitivement').click();
  await syncNow(computer);
  await syncNow(phone);
  await go(phone, 'people');
  await expect(id(phone, 'person-row-Tom')).toHaveCount(0);
  await expect(id(phone, 'person-row-Inès')).toBeVisible();
  expect(await cloudCopy()).not.toMatch(/Inès|Vue au concert|Écrit sur/);

  // ---- A new code made on the phone: the computer asks for it ----
  await openAccount(phone);
  await tap(phone, 'backup-show-code');
  await expect(txt(phone, code)).toBeVisible();
  await tap(phone, 'nav-back');
  await phone.evaluate(() => undefined);
  // From the phone's "create a new code" (offered where a code is entered): forget it here first.
  await phone.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const req = indexedDB.open('fil');
        req.onsuccess = () => {
          const tx = req.result.transaction('kv', 'readwrite');
          tx.objectStore('kv').delete('fil.backup.code');
          tx.oncomplete = () => resolve();
        };
      }),
  );
  await phone.reload();
  await openAccount(phone);
  await expect(id(phone, 'backup-join')).toBeVisible({ timeout: 20_000 });
  await tap(phone, 'backup-new-code');
  await expect(inDialog(phone, 'Créer un nouveau code ?')).toBeVisible();
  await inDialog(phone, 'Créer un nouveau code').click();
  const code2 = (await phone.locator('text=/^[0-9A-Z]{5}(-[0-9A-Z]{5}){4}$/').first().textContent())!.trim();
  expect(code2).not.toBe(code);
  await tap(phone, 'backup-code-saved');
  await expect(txt(phone, /^Synchronisé/)).toBeVisible({ timeout: 20_000 });
  await openAccount(computer);
  // Its automatic check may notice first; otherwise "sync now" does.
  if (!(await txt(computer, 'Ton code a changé').isVisible().catch(() => false)) && (await id(computer, 'backup-now').isEnabled().catch(() => false))) {
    await tap(computer, 'backup-now').catch(() => undefined);
  }
  await expect(txt(computer, 'Ton code a changé')).toBeVisible({ timeout: 30_000 });
  await shot(computer, info, 'code-changed');
  await id(computer, 'backup-code-input').fill(code2);
  await tap(computer, 'backup-join-go');
  await expect(txt(computer, 'Cet appareil est synchronisé')).toBeVisible({ timeout: 20_000 });

  // ---- Everything deleted on the phone: the computer empties too ----
  await tap(phone, 'nav-back');
  await go(phone, 'you');
  await tap(phone, 'settings-privacy');
  await tap(phone, 'delete-everything');
  await tap(phone, 'confirm-accept');
  await expect(id(phone, 'screen-welcome').or(id(phone, 'screen-login')).first()).toBeVisible({ timeout: 20_000 });
  // It notices on its own while open (the automatic check), wherever it is.
  await expect(id(computer, 'screen-onboarding')).toBeVisible({ timeout: 45_000 });
  await shot(computer, info, 'computer-wiped');
  const left = await computer.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const req = indexedDB.open('fil');
        req.onsuccess = () => {
          const get = req.result.transaction('kv', 'readonly').objectStore('kv').get('fil.people.v2');
          get.onsuccess = () => resolve(String(get.result ?? ''));
        };
      }),
  );
  expect(left).not.toMatch(/Maya|Inès/);
  // Starting over there, it's still this account's device; sync is off until turned on again.
  await onboard(computer, 'example');
  await openAccount(computer);
  await expect(txt(computer, 'Synchro désactivée')).toBeVisible();
  await tap(computer, 'backup-create');
  await tap(computer, 'backup-code-saved');
  await expect(txt(computer, /^Synchronisé/)).toBeVisible({ timeout: 20_000 });

  expectNoErrors(phoneErrors);
  expectNoErrors(computerErrors);
});
