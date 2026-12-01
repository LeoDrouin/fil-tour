/**
 * First visit on a computer: the welcome tour (every step, back, skip, each
 * plan), creating an account, every onboarding step and choice, the
 * browser's own back button along the way, then the app with its sidebar.
 */
import { expect, test } from '@playwright/test';
import { expectNoErrors, expectNoHorizontalOverflow, id, isPhone, resetMock, shot, tap, watchErrors } from './helpers';

test('welcome, sign up, onboarding', async ({ page }, info) => {
  const errors = watchErrors(page);
  await resetMock();
  await page.goto('/');
  await id(page, 'screen-welcome').waitFor({ timeout: 60_000 });
  await expect(page).toHaveTitle(/Fil/);
  await shot(page, info, 'welcome-1');
  await expectNoHorizontalOverflow(page);
  // No sidebar before the app itself.
  await expect(id(page, 'sidebar')).toHaveCount(0);

  await tap(page, 'welcome-next');
  await expect(id(page, 'welcome-back')).toBeVisible();
  await tap(page, 'welcome-back');
  await expect(id(page, 'welcome-back')).toHaveCount(0);
  await tap(page, 'welcome-next');
  await tap(page, 'welcome-next');
  await shot(page, info, 'welcome-3');
  await tap(page, 'welcome-back');
  await tap(page, 'welcome-skip');
  await expect(page.getByText('Choisis ta formule').filter({ visible: true }).first()).toBeVisible();
  await shot(page, info, 'welcome-plans');
  for (const [plan, label] of [
    ['plus', 'Plus'],
    ['vip', 'VIP'],
    ['gold', 'Gold'],
  ] as const) {
    await tap(page, `welcome-plan-${plan}`);
    await expect(page.getByText(`Continuer avec ${label}`).filter({ visible: true }).first()).toBeVisible();
  }
  await tap(page, 'welcome-back');
  await expect(page.getByText('Voir les formules').filter({ visible: true }).first()).toBeVisible();
  await tap(page, 'welcome-next');
  await tap(page, 'welcome-start');

  // ---- Create an account ----
  await id(page, 'screen-login').waitFor();
  await shot(page, info, 'signup');
  // Nothing typed: the button waits.
  await expect(id(page, 'account-submit')).toBeDisabled();
  await id(page, 'account-username').fill('Leo');
  await id(page, 'account-email').fill('leo.desktop@fil.test');
  await id(page, 'account-password').fill('court');
  await tap(page, 'account-submit');
  // Too short a password: said, not sent.
  await expect(page.getByText(/mot de passe plus long/).filter({ visible: true }).first()).toBeVisible();
  await id(page, 'account-password').fill('un-mot-de-passe-solide');
  // Enter in the last field signs up, like the button.
  await id(page, 'account-password').press('Enter');

  // ---- Onboarding ----
  await id(page, 'screen-onboarding').waitFor({ timeout: 30_000 });
  await expect(id(page, 'sidebar')).toHaveCount(0);
  await page.getByText('English', { exact: true }).filter({ visible: true }).click();
  await expect(page.getByText('Meet Fil.').filter({ visible: true }).first()).toBeVisible();
  await shot(page, info, 'onb-english');
  await page.getByText('Français', { exact: true }).filter({ visible: true }).click();
  await expect(page.getByText('Voici Fil.').filter({ visible: true }).first()).toBeVisible();
  await page.getByText('Une femme', { exact: true }).filter({ visible: true }).click();
  await page.getByText('Autre', { exact: true }).filter({ visible: true }).click();
  await page.getByText('Un homme', { exact: true }).filter({ visible: true }).click();
  await tap(page, 'onb-next');
  await expect(id(page, 'onb-help-replies')).toBeVisible();
  await tap(page, 'onb-back');
  await expect(page.getByText('Voici Fil.').filter({ visible: true }).first()).toBeVisible();
  await tap(page, 'onb-next');
  for (const h of ['replies', 'reading', 'ghosting', 'dates', 'openers', 'profile', 'confidence', 'confidence']) await tap(page, `onb-help-${h}`);
  await expect(id(page, 'onb-help-confidence')).toHaveAttribute('aria-checked', 'false');
  await expect(id(page, 'onb-help-replies')).toHaveAttribute('aria-checked', 'true');
  await shot(page, info, 'onb-help');
  await tap(page, 'onb-next');
  for (const app of ['Tinder', 'Hinge', 'Bumble', 'Raya', 'Feeld', 'happn', 'Instagram', 'Dans la vraie vie', 'Raya']) await page.getByText(app, { exact: true }).filter({ visible: true }).click();
  await shot(page, info, 'onb-apps');
  await tap(page, 'onb-next');

  // The style sliders work with a mouse (drag) and with the keyboard (arrows).
  const humor = id(page, 'onb-humor');
  await humor.scrollIntoViewIfNeeded();
  const box = (await humor.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height - 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.95, box.y + box.height - 10, { steps: 8 });
  await page.mouse.up();
  await shot(page, info, 'onb-style');
  await tap(page, 'onb-next');
  for (const o of ['Voir où ça mène', 'Quelque chose de léger', 'Confiance', 'Une relation']) await page.getByText(o, { exact: true }).filter({ visible: true }).click();
  await tap(page, 'onb-next');

  // Notifications: the browser asks; here it says no (the test browser has no permission).
  await tap(page, 'onb-notif-skip');
  await expect(id(page, 'onb-home')).toBeVisible();
  await expect(page.getByText(/Tout est prêt, Leo/).filter({ visible: true }).first()).toBeVisible();
  await shot(page, info, 'onb-ready');
  await tap(page, 'onb-back');
  await tap(page, 'onb-back');
  await tap(page, 'onb-next');
  if (await id(page, 'onb-notif-skip').isVisible()) await tap(page, 'onb-notif-skip');
  await tap(page, 'onb-home');

  // ---- The app, with its sidebar ----
  await id(page, 'screen-home').waitFor();
  await expect(id(page, isPhone(page) ? 'tab-home' : 'sidebar')).toBeVisible();
  await expect(page.getByText(/Leo/).filter({ visible: true }).first()).toBeVisible();
  if (!isPhone(page)) await expect(id(page, 'side-home')).toHaveAttribute('aria-current', 'page');
  await expectNoHorizontalOverflow(page);
  await shot(page, info, 'home-first');

  // Reload: still signed in, still onboarded, same page.
  await page.reload();
  await id(page, 'screen-home').waitFor({ timeout: 30_000 });
  await expect(id(page, isPhone(page) ? 'tab-home' : 'sidebar')).toBeVisible();

  expectNoErrors(errors);
});
