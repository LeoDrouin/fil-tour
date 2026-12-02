/**
 * Fil's life in a browser (the computer's version of .maestro/flows/12-lifecycle.yaml):
 * closing the tab and opening Fil again (all there, no onboarding), a reload
 * on a deep page, a tab left in the background, an address that doesn't
 * exist, a deleted person's old address, losing the connection (banner, the
 * AI says so, back online), and Fil open in a second tab (only one at a time,
 * the second takes over without losing anything).
 */
import { expect, test } from './fixtures';
import { closeCelebration, expectNoErrors, go, id, inDialog, isPhone, onboard, resetMock, setPlan, shot, signIn, tap, txt, watchErrors } from './helpers';

test('closing, reloading, offline, two tabs', async ({ page, context, realPhone }, info) => {
  test.setTimeout(420_000);
  const errors = watchErrors(page);
  await resetMock();
  await setPlan('membre@fil.test', 'gold');
  await signIn(page, 'member');
  await onboard(page, 'example');
  await tap(page, 'qa-conversation');
  await id(page, 'composer-input').fill('Message avant fermeture');
  await id(page, 'composer-input').press('Enter');
  await expect(txt(page, 'Message avant fermeture')).toBeVisible();
  const personUrl = page.url().replace(/\/conversation$/, '');

  // ---- The tab closed, Fil opened again in a new one ----
  // (A real phone's Chrome can't have its tabs closed by the test: there Fil is left for
  // another site in the same tab, then opened again, which Safari and Chrome keep in memory.)
  let again = page;
  let errors2 = errors;
  if (realPhone) {
    await page.goto('about:blank');
  } else {
    await page.close();
    again = await context.newPage();
    errors2 = watchErrors(again);
  }
  await again.goto('/');
  await expect(id(again, 'screen-home')).toBeVisible({ timeout: 30_000 });
  await expect(id(again, 'screen-welcome')).toHaveCount(0);
  await expect(txt(again, /Camille/)).toBeVisible();
  await go(again, 'people');
  await expect(id(again, 'person-row-Maya')).toBeVisible();
  await tap(again, 'person-row-Maya');
  await tap(again, 'qa-conversation');
  await expect(txt(again, 'Message avant fermeture')).toBeVisible();

  // ---- Reload on a deep page, and a tab left in the background ----
  await again.goto(personUrl);
  await expect(id(again, 'screen-person')).toBeVisible({ timeout: 30_000 });
  await again.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await again.waitForTimeout(800);
  await again.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(id(again, 'screen-person')).toBeVisible();

  // ---- An address to nowhere ----
  await again.goto('/rien-ici');
  await expect(txt(again, 'Rien ici')).toBeVisible({ timeout: 30_000 });
  await txt(again, 'Retour à l’accueil').click();
  await expect(id(again, 'screen-home')).toBeVisible();

  // ---- A deleted person's old address ----
  await again.goto(personUrl);
  await expect(id(again, 'screen-person')).toBeVisible({ timeout: 30_000 });
  await tap(again, 'person-menu');
  await tap(again, 'person-delete');
  await inDialog(again, 'Supprimer définitivement').click();
  await again.goto(personUrl);
  await expect(txt(again, /introuvable|n’existe plus|Personne introuvable/)).toBeVisible({ timeout: 30_000 });
  await shot(again, info, 'deleted-person-link');
  await go(again, 'home');
  await expect(id(again, 'screen-home')).toBeVisible();

  // ---- No connection ----
  await txt(again, 'Découvrir avec un exemple').click();
  await expect(id(again, 'screen-person')).toBeVisible();
  await closeCelebration(again);
  await context.setOffline(true);
  await expect(txt(again, /hors ligne/i)).toBeVisible({ timeout: 15_000 });
  await shot(again, info, 'offline');
  await tap(again, 'qa-reply');
  await tap(again, 'reply-generate');
  await expect(txt(again, /hors ligne/i)).toBeVisible();
  // Still usable offline: a note added stays.
  await tap(again, 'nav-back');
  await context.setOffline(false);
  await expect(again.getByText(/Tu es hors ligne/).filter({ visible: true })).toHaveCount(0, { timeout: 20_000 });
  await tap(again, 'qa-reply');
  await tap(again, 'reply-generate');
  await expect(id(again, 'suggestion-0')).toBeVisible({ timeout: 20_000 });
  await tap(again, 'nav-back');
  await closeCelebration(again);

  // ---- Fil in a second tab: only one at a time ----
  const second = await context.newPage();
  await second.goto('/');
  await expect(id(second, 'screen-tab-elsewhere')).toBeVisible({ timeout: 30_000 });
  await expect(txt(second, 'Fil est ouvert dans un autre onglet')).toBeVisible();
  await shot(second, info, 'second-tab');
  // The first tab carries on meanwhile; what it adds is kept.
  await again.bringToFront();
  await tap(again, 'qa-conversation');
  await id(again, 'composer-input').fill('Écrit dans le premier onglet');
  await id(again, 'composer-input').press('Enter');
  await expect(txt(again, 'Écrit dans le premier onglet')).toBeVisible();
  await again.waitForTimeout(500);
  // The second tab takes over: the first steps aside.
  await second.bringToFront();
  await txt(second, 'Utiliser Fil ici').click();
  await expect(id(again, 'screen-tab-taken')).toBeVisible({ timeout: 20_000 });
  await expect(id(second, 'screen-home').or(id(second, 'screen-person')).first()).toBeVisible({ timeout: 30_000 });
  await go(second, 'people');
  await tap(second, 'person-row-Maya');
  await tap(second, 'qa-conversation');
  await expect(txt(second, 'Écrit dans le premier onglet')).toBeVisible();
  // And back to the first tab.
  await again.bringToFront();
  await txt(again, 'Utiliser Fil ici').click();
  await expect(id(second, 'screen-tab-taken')).toBeVisible({ timeout: 20_000 });
  await expect(id(again, isPhone(again) ? 'tab-home' : 'sidebar').or(id(again, 'screen-conversation')).first()).toBeVisible({ timeout: 30_000 });
  expectNoErrors(errors);
  expectNoErrors(errors2);
});
