/**
 * A person's page on a computer and everything under it, as on the phone
 * (.maestro/flows/03-person.yaml): photo from a file, stats, the four
 * actions, the conversation (add with Enter, right-click menu: star, move,
 * edit, copy, delete, undo), memories, the story, notes, the reading, and the
 * menu (moved app, stage, archive, clear, delete).
 */
import { expect, test } from '@playwright/test';
import path from 'node:path';
import { closeCelebration, expectNoErrors, expectNoHorizontalOverflow, id, onboard, resetMock, setPlan, shot, signIn, tap, watchErrors } from './helpers';
import { clipboard } from './helpers';

const PHOTO = path.resolve('.maestro/media/profile.png');

test('person page, button by button', async ({ page }, info) => {
  test.setTimeout(420_000);
  const errors = watchErrors(page);
  await resetMock();
  await setPlan('membre@fil.test', 'gold');
  await signIn(page, 'member');
  await onboard(page, 'example');
  await shot(page, info, 'person');
  await expectNoHorizontalOverflow(page);
  // By its text, or by its accessible name (a button whose figure and word are separate texts).
  const text = (s: string | RegExp) => page.getByText(s, { exact: typeof s === 'string' }).or(page.getByLabel(s, { exact: typeof s === 'string' })).filter({ visible: true }).first();

  // ---- Photo from a file on the computer ----
  const chooser = page.waitForEvent('filechooser');
  await tap(page, 'person-photo');
  await (await chooser).setFiles(PHOTO);
  await expect(page.getByLabel('Changer la photo de Maya').filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 });
  await shot(page, info, 'person-photo');

  // ---- Stats open what they count ----
  await text('4 souvenirs').click();
  await expect(text('Ajouter un souvenir')).toBeVisible();
  await text('0 dates').click();
  await expect(text('Toute l’histoire')).toBeVisible();
  await text('17 messages').click();
  await expect(id(page, 'screen-conversation')).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // ---- The four actions ----
  await tap(page, 'qa-reply');
  await expect(id(page, 'screen-reply')).toBeVisible();
  await expect(text('Écrire à Maya')).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await tap(page, 'qa-import');
  await expect(id(page, 'screen-import')).toBeVisible();
  await tap(page, 'nav-back');
  await tap(page, 'qa-date');
  await expect(id(page, 'screen-plan-date')).toBeVisible();
  await expect(text(/Avec Maya/)).toBeVisible();
  await tap(page, 'nav-back');
  await tap(page, 'qa-ask');
  await expect(id(page, 'screen-ask')).toBeVisible();
  await tap(page, 'nav-back');
  await tap(page, 'next-move-cta');
  await expect(id(page, 'screen-plan-date').or(id(page, 'screen-reply')).first()).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // ---- The conversation: add, right-click menu ----
  await tap(page, 'qa-conversation');
  await expect(id(page, 'screen-conversation')).toBeVisible();
  await id(page, 'composer-input').fill('On se voit samedi alors ?');
  await tap(page, 'composer-send');
  await expect(text(/On se voit samedi alors \?/)).toBeVisible();
  await tap(page, 'composer-who');
  await id(page, 'composer-input').fill('Avec plaisir');
  // Enter adds it, like the button.
  await id(page, 'composer-input').press('Enter');
  await expect(text('Avec plaisir')).toBeVisible();
  await expect(id(page, 'composer-input')).toHaveValue('');
  // Shift+Enter is a new line, not a send.
  await id(page, 'composer-input').fill('ligne 1');
  await id(page, 'composer-input').press('Shift+Enter');
  await expect(id(page, 'composer-input')).toHaveValue(/ligne 1\n/);
  await id(page, 'composer-input').fill('');
  await shot(page, info, 'conversation');

  await text('Avec plaisir').click({ button: 'right' });
  await expect(text('Marquer comme moment marquant')).toBeVisible();
  await text('Marquer comme moment marquant').click();
  await text('Avec plaisir').click({ button: 'right' });
  await expect(text('Retirer de la chronologie')).toBeVisible();
  await text(/Envoyé par .* en fait/).click();
  await text('Avec plaisir').click({ button: 'right' });
  await text('Modifier le texte').click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Avec grand plaisir');
  await text('Enregistrer').click();
  await expect(text('Avec grand plaisir')).toBeVisible();
  await text('Avec grand plaisir').click({ button: 'right' });
  await text('Copier').click();
  await expect(text('Copié')).toBeVisible();
  {
    const copied = await clipboard(page);
    if (copied !== null) expect(copied).toBe('Avec grand plaisir');
  }
  await text('Avec grand plaisir').click({ button: 'right' });
  await text('Supprimer le message').click();
  await expect(page.getByText('Avec grand plaisir').filter({ visible: true })).toHaveCount(0);
  await text('Annuler').click();
  await expect(text('Avec grand plaisir')).toBeVisible();
  await text('Écrire avec Fil').click();
  await expect(id(page, 'screen-reply')).toBeVisible();
  await tap(page, 'nav-back');
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // ---- Memories ----
  await text(/^Souvenirs/).click();
  await tap(page, 'memory-add');
  await id(page, 'memory-text').fill("A un chien qui s'appelle Milo");
  await text('Proches & animaux').click();
  await text('Important').click();
  await tap(page, 'memory-save');
  await expect(text('Fil s’en souviendra')).toBeVisible();
  await expect(text(/Milo/)).toBeVisible();
  await tap(page, 'memory-add');
  await id(page, 'memory-text').fill("A un chien qui s'appelle Milo");
  await tap(page, 'memory-save');
  await expect(text('Fil s’en souvient déjà')).toBeVisible();
  // The dialog stays open on a duplicate: close it with Escape.
  if (await id(page, 'memory-text').isVisible()) await page.keyboard.press('Escape');
  await text(/Milo/).click();
  await expect(text('Modifier le souvenir')).toBeVisible();
  await id(page, 'memory-text').press('End');
  await id(page, 'memory-text').pressSequentially(' (un golden)');
  await tap(page, 'memory-save');
  await expect(text('Souvenir mis à jour')).toBeVisible();
  await text(/golden/).click();
  await text('Supprimer').click();
  await expect(text('Souvenir supprimé')).toBeVisible();
  await text('Annuler').click();
  await expect(text(/golden/)).toBeVisible();
  // Past six memories, the page shows six and a "see all".
  for (const m of ['Joue du piano le dimanche', 'Déteste les films d’horreur']) {
    await tap(page, 'memory-add');
    await id(page, 'memory-text').fill(m);
    // Enter in the field saves, like the button.
    await id(page, 'memory-text').press('Enter');
    await expect(text(m)).toBeVisible();
  }
  await closeCelebration(page);
  await text('Tout voir').click();
  await expect(id(page, 'screen-memories')).toBeVisible();
  await tap(page, 'memories-add');
  await expect(text('Ajouter un souvenir')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(id(page, 'memory-text')).toHaveCount(0);
  await tap(page, 'nav-back');

  // ---- The story ----
  await text('Histoire').click();
  await text('Toute l’histoire').click();
  await expect(id(page, 'screen-timeline')).toBeVisible();
  await expect(text(/Avec grand plaisir/)).toBeVisible();
  await tap(page, 'timeline-add');
  await text('Numéros échangés').click();
  await text('Détails (facultatif)').click();
  await page.keyboard.type("Elle m'a donné son numéro");
  await tap(page, 'timeline-save');
  await expect(text('Ajouté à la chronologie')).toBeVisible();
  await text(/Numéros échangés/).click({ button: 'right' });
  await expect(text('Supprimer ce moment ?')).toBeVisible();
  await text('Supprimer').click();
  await expect(page.getByText(/Elle m.a donné son numéro/).filter({ visible: true })).toHaveCount(0);
  await tap(page, 'nav-back');

  // ---- Notes, the reading ----
  await tap(page, 'person-notes');
  await expect(id(page, 'screen-edit-person')).toBeVisible();
  await tap(page, 'nav-back');
  await text('Analyse').click();
  await tap(page, 'pulse-card');
  await expect(id(page, 'screen-signals')).toBeVisible();
  await text('Comment c’est calculé').click();
  await expect(text(/Chaque score va de 0 à 100/)).toBeVisible();
  await text('Masquer les détails').click();
  await tap(page, 'nav-back');

  // ---- The menu (a dialog on a computer) ----
  await tap(page, 'person-menu');
  await shot(page, info, 'menu');
  await text('Conversation déplacée').click();
  await text('WhatsApp').click();
  await expect(text(/maintenant sur WhatsApp/)).toBeVisible();
  await tap(page, 'person-menu');
  await text('Choisir l’étape manuellement').click();
  await text('Date prévu').click();
  await expect(text('Date prévu')).toBeVisible();
  await tap(page, 'person-menu');
  await text('Choisir l’étape manuellement').click();
  await text('Automatique').click();
  await tap(page, 'person-menu');
  // Escape closes the menu without doing anything.
  await page.keyboard.press('Escape');
  await expect(text('Conversation déplacée')).toHaveCount(0);
  await expect(id(page, 'screen-person')).toBeVisible();
  await tap(page, 'person-menu');
  await page.locator('[aria-modal="true"]').getByText('Modifier le profil', { exact: true }).click();
  await expect(id(page, 'screen-edit-person')).toBeVisible();
  await tap(page, 'nav-back');
  await tap(page, 'person-menu');
  await text('Archiver').click();
  await expect(text('Fiche de Maya archivée')).toBeVisible();
  await tap(page, 'person-menu');
  await text('Désarchiver').click();
  await expect(text('Maya est de retour')).toBeVisible();
  await tap(page, 'person-menu');
  await text('Effacer la conversation').click();
  await expect(text('Effacer la conversation ?')).toBeVisible();
  await text('Annuler').click();
  await tap(page, 'person-menu');
  await text('Effacer la conversation').click();
  await text('Effacer les messages').click();
  await expect(text('Conversation effacée')).toBeVisible();
  await expect(text('Pour bien démarrer avec Maya')).toBeVisible();
  await tap(page, 'qa-conversation');
  await expect(text('Pas encore de messages')).toBeVisible();
  await text('Coller du texte à la place').click();
  await expect(id(page, 'paste-input').or(id(page, 'turns')).first()).toBeVisible();
  await tap(page, 'nav-back');
  await tap(page, 'nav-back');
  await tap(page, 'person-menu');
  await tap(page, 'person-delete');
  await expect(text('Supprimer Maya ?')).toBeVisible();
  await text('Supprimer définitivement').click();
  await expect(text('Fiche de Maya supprimée')).toBeVisible();
  await tap(page, 'side-people');
  await expect(id(page, 'person-row-Maya')).toHaveCount(0);
  expectNoErrors(errors);
});
