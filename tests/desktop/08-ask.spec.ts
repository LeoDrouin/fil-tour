/**
 * "Demande à Fil" on a computer (.maestro/flows/08-ask.yaml): suggested
 * questions, Enter to send, two in a row, a server error and retry, copy by
 * right-click, the chat about a person and what Fil remembered, switching
 * chats, clearing one; also the page opened by its address.
 */
import { expect, test } from '@playwright/test';
import { closeCelebration, expectNoErrors, id, inDialog, onboard, resetMock, setPlan, shot, signIn, tap, txt, watchErrors } from './helpers';
import { clipboard } from './helpers';

test('ask Fil', async ({ page }, info) => {
  test.setTimeout(300_000);
  const errors = watchErrors(page);
  await resetMock();
  await setPlan('membre@fil.test', 'gold');
  await signIn(page, 'member');
  await onboard(page, 'example');
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // Opened by its address, like a link.
  await page.goto('/ask');
  await expect(id(page, 'screen-ask')).toBeVisible({ timeout: 30_000 });
  await txt(page, 'Comment proposer un date sans que ce soit gênant ?').click();
  await expect(id(page, 'ask-turn-user')).toBeVisible();
  await expect(txt(page, /propose quelque chose de concret/)).toBeVisible({ timeout: 20_000 });
  await txt(page, 'Comment je propose un date ?').click();
  await id(page, 'ask-input').fill("Deux messages d'affilee, c'est ok ?");
  await id(page, 'ask-input').press('Enter');
  await expect(id(page, 'ask-input')).toHaveValue('');
  await id(page, 'ask-input').fill('Test ERREUR');
  await tap(page, 'ask-send');
  await expect(txt(page, 'Réessayer')).toBeVisible({ timeout: 20_000 });
  await txt(page, 'Réessayer').click();
  await shot(page, info, 'chat');
  await txt(page, /propose quelque chose de concret/).click({ button: 'right' });
  await expect(txt(page, /Copié/)).toBeVisible();
  {
    const copied = await clipboard(page);
    if (copied !== null) expect(copied).toMatch(/concret/);
  }
  await closeCelebration(page);

  await txt(page, 'À propos de Maya').click();
  await expect(page.getByPlaceholder(/Pose ta question sur Maya/).filter({ visible: true })).toBeVisible();
  await txt(page, 'Quand proposer de voir Maya ?').click();
  await expect(id(page, 'ask-remembered')).toBeVisible({ timeout: 20_000 });
  await tap(page, 'ask-remembered');
  await closeCelebration(page);
  await expect(id(page, 'screen-person')).toBeVisible();
  await txt(page, /^Souvenirs/).click();
  await expect(txt(page, /Aime les plans concrets/)).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);

  await tap(page, 'ask-thread-general');
  await expect(page.getByPlaceholder(/Demande n’importe quoi à Fil/).filter({ visible: true })).toBeVisible();
  await tap(page, 'ask-clear');
  await expect(inDialog(page, 'Effacer cette discussion ?')).toBeVisible();
  await inDialog(page, 'Annuler').click();
  await expect(id(page, 'ask-turn-user')).toBeVisible();
  await tap(page, 'ask-clear');
  await inDialog(page, 'Effacer').click();
  await expect(id(page, 'ask-turn-user')).toHaveCount(0);
  await txt(page, 'À propos de Maya').click();
  await expect(id(page, 'ask-turn-user')).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);

  await tap(page, 'side-people');
  await tap(page, 'person-row-Maya');
  await tap(page, 'qa-ask');
  await expect(page.getByPlaceholder(/Pose ta question sur Maya/).filter({ visible: true })).toBeVisible();
  await expect(id(page, 'ask-turn-user')).toBeVisible();
  expectNoErrors(errors);
});
