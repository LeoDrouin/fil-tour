/**
 * First messages and the profile review on a computer
 * (.maestro/flows/07-openers-profile.yaml): their profile from a file plus
 * bio and an angle, the openers (why, copy, like, favorite, add the person),
 * the review of your own profile (copy the bio), both in the history.
 */
import { expect, test } from '@playwright/test';
import path from 'node:path';
import { closeCelebration, expectNoErrors, id, onboard, resetMock, setPlan, shot, signIn, tap, txt, watchErrors } from './helpers';

const PROFILE = path.resolve('.maestro/media/profile.png');

test('openers and profile review', async ({ page }, info) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);
  await resetMock();
  await setPlan('membre@fil.test', 'gold');
  await signIn(page, 'member');
  await onboard(page, 'home');

  await tap(page, 'tool-openers');
  await expect(id(page, 'screen-openers')).toBeVisible();
  let chooser = page.waitForEvent('filechooser');
  await tap(page, 'pick-screenshots');
  await (await chooser).setFiles(PROFILE);
  await expect(txt(page, 'Retirer la capture 1')).toBeVisible({ timeout: 20_000 });
  await txt(page, 'Ou colle sa bio et ses prompts').click();
  await page.keyboard.type("Deux verites et un mensonge - j'ai visite 30 pays");
  await txt(page, 'Un truc sur toi que Fil peut utiliser ? (facultatif)').click();
  await page.keyboard.type("Moi aussi j'adore le jazz");
  // Each text went to its own field.
  await expect(page.getByText(/pays ?Moi/).filter({ visible: true })).toHaveCount(0);
  await tap(page, 'openers-run');
  await expect(id(page, 'copy-0')).toBeVisible({ timeout: 20_000 });
  await shot(page, info, 'openers');
  await tap(page, 'why-0');
  await expect(txt(page, /Basé sur/)).toBeVisible();
  await tap(page, 'copy-0');
  await expect(txt(page, /Copié/)).toBeVisible();
  await tap(page, 'like-0');
  await tap(page, 'fav-0');
  await closeCelebration(page);
  await txt(page, 'L’ajouter à mes personnes').click();
  await expect(id(page, 'screen-new-person')).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await expect(id(page, 'screen-openers')).toBeVisible();
  await tap(page, 'openers-run');
  await expect(id(page, 'suggestion-0')).toBeVisible({ timeout: 20_000 });
  await tap(page, 'nav-back');
  await closeCelebration(page);

  await tap(page, 'tool-profile');
  await expect(id(page, 'screen-profile-review')).toBeVisible();
  chooser = page.waitForEvent('filechooser');
  await tap(page, 'pick-screenshots');
  await (await chooser).setFiles(PROFILE);
  await expect(txt(page, 'Retirer la capture 1')).toBeVisible({ timeout: 20_000 });
  await txt(page, 'Bio (facultatif)').click();
  await page.keyboard.type('Grimpeur du dimanche');
  await txt(page, 'Prompts (facultatif)').click();
  await page.keyboard.type('Mon dimanche ideal - marche puis concert');
  await tap(page, 'review-run');
  await expect(txt(page, 'Photos')).toBeVisible({ timeout: 20_000 });
  await shot(page, info, 'review');
  await tap(page, 'review-bio-copy');
  await expect(txt(page, 'Bio copiée')).toBeVisible();
  await tap(page, 'review-run');
  await tap(page, 'nav-back');
  await closeCelebration(page);

  await tap(page, 'side-fil');
  await page.getByLabel('Historique et favoris').filter({ visible: true }).first().click();
  await txt(page, /^Tout · \d+/).click();
  await expect(txt(page, 'Avis sur le profil')).toBeVisible();
  await expect(txt(page, 'Premiers messages')).toBeVisible();
  await txt(page, 'Avis sur le profil').click();
  expectNoErrors(errors);
});
