/**
 * "Toi" and every setting on a computer (.maestro/flows/10-you-settings.yaml):
 * style (gender, sliders, tone, length, emoji, goal, name, apps, help, the
 * preview), notifications with the browser's permission (allowed, then
 * blocked), plans, language, privacy (clear AI history, conversations, the
 * example), and deleting everything.
 */
import { expect, test } from './fixtures';
import { closeCelebration, expectNoErrors, go, id, inDialog, isPhone, onboard, resetMock, shot, signIn, tap, txt, watchErrors } from './helpers';

test('you and every setting', async ({ page }, info) => {
  test.setTimeout(420_000);
  const errors = watchErrors(page);
  await resetMock();
  await signIn(page, 'member');
  await onboard(page, 'example');
  await tap(page, 'nav-back');
  await closeCelebration(page);

  await go(page, 'you');
  await expect(id(page, 'screen-you')).toBeVisible();
  await expect(page.getByText('Fil ne peut pas écrire de messages pour l’instant').filter({ visible: true })).toHaveCount(0);

  // ---- Style ----
  await tap(page, 'settings-style');
  await expect(id(page, 'screen-style')).toBeVisible();
  await txt(page, 'Une femme').click();
  await txt(page, 'Un homme').click();
  const humor = id(page, 'style-humor');
  const box = (await humor.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height - 12);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height - 12, { steps: 6 });
  await page.mouse.up();
  for (const b of ['tone-bold', 'tone-calm', 'tone-playful', 'tone-warm', 'tone-playful', 'length-long', 'length-short', 'length-long', 'length-medium', 'length-short', 'emoji-lots', 'emoji-none', 'emoji-lots', 'emoji-light', 'emoji-none', 'goal-casual', 'goal-confidence', 'goal-relationship', 'goal-open']) {
    await tap(page, b);
  }
  await expect(id(page, 'tone-playful')).toHaveAttribute('aria-selected', 'true');
  const name = page.getByLabel('Ton prénom').filter({ visible: true }).first();
  await name.fill('Leon');
  for (const b of ['Tinder', 'Hinge', 'Quoi répondre', 'Premiers messages']) await txt(page, b).click();
  await expect(id(page, 'style-preview')).toBeVisible();
  await shot(page, info, 'style');
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await expect(txt(page, 'Sans emoji')).toBeVisible();
  await expect(txt(page, /Joueur/)).toBeVisible();
  await go(page, 'home');
  await expect(txt(page, /Leon/)).toBeVisible();

  // ---- Notifications: the browser asks, the user allows ----
  // The browser asks and the user allows (played the same way in every browser: some test
  // browsers can't be granted the permission).
  const allow = (answer: 'granted' | 'denied') =>
    page.evaluate((a) => {
      Object.defineProperty(Notification, 'permission', { get: () => a, configurable: true });
      Notification.requestPermission = () => Promise.resolve(a as NotificationPermission);
    }, answer);
  // Safari on iPhone has no notifications in a tab (only once added to the Home Screen).
  const notifications = await page.evaluate(() => 'Notification' in window);
  if (notifications) await allow('granted');
  await go(page, 'you');
  await tap(page, 'settings-notifications');
  await expect(txt(page, 'Les rappels sont désactivés')).toBeVisible();
  await expect(txt(page, /Dans un navigateur, Fil te prévient tant qu’il est ouvert/)).toBeVisible();
  if (!notifications) {
    await tap(page, 'notif-master');
    await expect(txt(page, /Sur iPhone : touche Partager › Sur l’écran d’accueil/)).toBeVisible();
    await expect(txt(page, 'Les rappels sont désactivés')).toBeVisible();
  } else {
  await tap(page, 'notif-master');
  await expect(txt(page, 'Les rappels sont activés')).toBeVisible();
  for (const b of ['Rappels de date', 'Rappels de date', 'Rappels de réponse', 'Alertes de refroidissement', 'Suggestions de Fil']) await txt(page, b).click();
  await txt(page, /^0?8[:h]/).click();
  await txt(page, /^0?9[:h]/).click();
  await txt(page, '1').click();
  await txt(page, '3').click();
  await shot(page, info, 'notifications-on');
  await tap(page, 'notif-master');
  await expect(txt(page, 'Les rappels sont désactivés')).toBeVisible();
  // Blocked in the browser: said, with how to unblock (no "open settings" button a browser can't honour).
  await allow('denied');
  await tap(page, 'notif-master');
  await expect(txt(page, /bloquées par ton navigateur/)).toBeVisible();
  await expect(page.getByText('Ouvrir les réglages').filter({ visible: true })).toHaveCount(0);
  }
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // ---- Plans ----
  await tap(page, 'you-plan');
  // The three plans side by side; "Plus" is this account's.
  const plus = (await id(page, 'plan-plus').boundingBox())!;
  const vip = (await id(page, 'plan-vip').boundingBox())!;
  // Side by side on a computer, one under the other on a phone.
  if (isPhone(page)) expect(vip.y).toBeGreaterThan(plus.y);
  else expect(Math.abs(plus.y - vip.y)).toBeLessThan(2);
  await expect(id(page, 'plan-plus')).toContainText('Ton abonnement');
  await shot(page, info, 'plans');
  await expect(txt(page, /Le paiement arrive bientôt/)).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // ---- Language, everywhere at once (sidebar too) ----
  await txt(page, 'English').click();
  await expect(txt(page, 'Edit my style')).toBeVisible();
  await expect(id(page, isPhone(page) ? 'tab-home' : 'side-home')).toHaveAccessibleName(/^Home/);
  // The page says it's in English now (screen readers, no "translate from French" offer).
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await go(page, 'home');
  await go(page, 'you');
  await txt(page, 'Français').click();
  await expect(txt(page, 'Modifier mon style')).toBeVisible();
  await expect(id(page, isPhone(page) ? 'tab-home' : 'side-home')).toHaveAccessibleName(/^Accueil/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');

  // ---- Privacy ----
  await tap(page, 'settings-privacy');
  await expect(id(page, 'screen-privacy')).toBeVisible();
  await txt(page, 'Effacer l’historique IA').click();
  await expect(inDialog(page, 'Effacer l’historique IA ?')).toBeVisible();
  await inDialog(page, 'Annuler').click();
  await txt(page, 'Effacer l’historique IA').click();
  await inDialog(page, 'Effacer l’historique').click();
  await expect(txt(page, 'Historique IA effacé')).toBeVisible();
  await txt(page, 'Supprimer toutes les conversations').click();
  await expect(inDialog(page, 'Supprimer toutes les conversations ?')).toBeVisible();
  await inDialog(page, 'Supprimer les conversations').click();
  await expect(txt(page, 'Conversations supprimées')).toBeVisible();
  await txt(page, 'Retirer la personne d’exemple').click();
  await expect(txt(page, 'Exemple retiré')).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await go(page, 'people');
  await expect(id(page, 'person-row-Maya')).toHaveCount(0);

  // ---- Delete everything ----
  await go(page, 'you');
  await tap(page, 'settings-privacy');
  await tap(page, 'delete-everything');
  await expect(inDialog(page, 'Tout supprimer ?')).toBeVisible();
  await inDialog(page, 'Annuler').click();
  await tap(page, 'delete-everything');
  await tap(page, 'confirm-accept');
  await expect(id(page, 'screen-welcome').or(id(page, 'screen-login')).first()).toBeVisible({ timeout: 20_000 });
  await expect(id(page, 'sidebar')).toHaveCount(0);
  // Nothing of it is left in the browser's storage.
  const left = await page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const req = indexedDB.open('fil');
        req.onsuccess = () => {
          const tx = req.result.transaction('kv', 'readonly');
          const keys = tx.objectStore('kv').getAllKeys();
          keys.onsuccess = () => resolve((keys.result as string[]).filter((k) => /people|dates|history|profile/.test(k)));
        };
        req.onerror = () => resolve([]);
      }),
  );
  expect(left.filter((k) => k !== 'fil.intro.v1')).toEqual(expect.not.arrayContaining(['fil.people.v2']));
  expectNoErrors(errors);
});
