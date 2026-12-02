/**
 * Adding someone by hand on a computer (.maestro/flows/04-new-person.yaml):
 * empty name refused, leaving with text asks first (Fil's own dialog in a
 * browser), photo from a file and removed, every app, notes, the first steps
 * on their page, editing, and the "you already have a Camille B" warning.
 */
import { expect, test } from './fixtures';
import path from 'node:path';
import { closeCelebration, dismiss, expectNoErrors, go, id, inDialog, isPhone, leave, onboard, resetMock, shot, signIn, tap, txt, watchErrors, typeHere } from './helpers';

const PHOTO = path.resolve('.maestro/media/profile.png');

test('new person, edit, duplicate warning', async ({ page }, info) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);
  await resetMock();
  await signIn(page, 'member');
  await onboard(page, 'home');

  await go(page, 'people');
  await expect(id(page, 'screen-people')).toBeVisible();
  await shot(page, info, 'people-empty');
  await txt(page, 'Ajouter ta première conversation').click();
  await expect(id(page, 'screen-new-person')).toBeVisible();
  await tap(page, 'nav-back');
  await tap(page, 'people-add');
  await expect(id(page, 'screen-new-person')).toBeVisible();
  await tap(page, 'person-submit');
  await expect(txt(page, 'Ajoute un prénom (ou un surnom rien qu’à toi)')).toBeVisible();
  await id(page, 'person-name').fill('Camille');

  // Leaving with a name typed: asked first, in Fil's own dialog; Cancel stays.
  await tap(page, 'nav-back');
  await expect(inDialog(page, 'Abandonner les modifications ?')).toBeVisible();
  await shot(page, info, 'discard-question');
  await inDialog(page, 'Annuler').click();
  await expect(id(page, 'screen-new-person')).toBeVisible();
  // Escape asks the same.
  if (!isPhone(page)) await page.locator('body').click({ position: { x: 5, y: 5 } });
  await leave(page);
  await expect(inDialog(page, 'Abandonner les modifications ?')).toBeVisible();
  await dismiss(page);
  await expect(id(page, 'screen-new-person')).toBeVisible();

  // Photo from a file, then removed.
  const chooser = page.waitForEvent('filechooser');
  await txt(page, 'Ajouter une photo').click();
  await (await chooser).setFiles(PHOTO);
  await expect(txt(page, 'Retirer la photo')).toBeVisible({ timeout: 20_000 });
  await shot(page, info, 'with-photo');
  await txt(page, 'Retirer la photo').click();
  await expect(txt(page, 'Ajouter une photo')).toBeVisible();

  for (const app of ['other', 'tinder', 'tinder', 'hinge', 'hinge', 'bumble', 'bumble', 'raya', 'raya', 'feeld', 'feeld', 'happn', 'happn', 'instagram', 'instagram', 'irl', 'irl', 'other', 'other', 'bumble']) {
    await tap(page, `person-source-${app}`);
  }
  await expect(id(page, 'person-source-bumble')).toHaveAttribute('aria-selected', 'true');
  await txt(page, 'Notes (facultatif)').click();
  await typeHere(page, 'Rencontrée au concert de jazz');
  await tap(page, 'person-submit');
  await expect(txt(page, 'Camille est dans ta liste')).toBeVisible();
  await expect(id(page, 'screen-person')).toBeVisible();
  await expect(txt(page, 'Rencontre sur Bumble')).toBeVisible();
  await expect(txt(page, 'Pour bien démarrer avec Camille')).toBeVisible();
  await shot(page, info, 'new-person-page');

  await tap(page, 'start-memory');
  await expect(txt(page, 'Ajouter un souvenir')).toBeVisible();
  await id(page, 'memory-text').fill('Fan de jazz');
  await tap(page, 'memory-save');
  await closeCelebration(page);
  await tap(page, 'qa-conversation');
  await expect(id(page, 'screen-conversation')).toBeVisible();
  await txt(page, 'Ajouter des captures').click();
  await expect(id(page, 'screen-import')).toBeVisible();
  await tap(page, 'nav-back');
  await tap(page, 'nav-back');

  await tap(page, 'person-edit');
  await expect(id(page, 'screen-edit-person')).toBeVisible();
  await expect(txt(page, 'Modifier Camille')).toBeVisible();
  await id(page, 'person-name').fill('Camille B');
  await tap(page, 'person-submit');
  await expect(txt(page, 'Enregistré')).toBeVisible();
  await expect(txt(page, 'Camille B')).toBeVisible();
  await txt(page, 'Histoire').click();
  await tap(page, 'nav-back');

  await go(page, 'people');
  await tap(page, 'people-add');
  await id(page, 'person-name').fill('Camille B');
  await expect(txt(page, /Tu as déjà un ou une Camille B/)).toBeVisible();
  await tap(page, 'nav-back');
  await inDialog(page, 'Abandonner').click();
  await expect(id(page, 'screen-people')).toBeVisible();
  await expect(id(page, 'person-row-Camille B')).toBeVisible();
  expectNoErrors(errors);
});
