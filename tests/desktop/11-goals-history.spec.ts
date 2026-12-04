/**
 * Goals, stats, brief and history on a computer
 * (.maestro/flows/11-goals-history.yaml): each daily and weekly goal opens
 * where it's done, badges, XP earned, the stats page, the daily brief, a
 * favorite copied, removed and put back, an entry deleted.
 */
import { expect, test } from './fixtures';
import { closeCelebration, expectNoErrors, go, id, inDialog, leave, onboard, resetMock, setPlan, signIn, tap, txt, watchErrors } from './helpers';

test('goals, stats, brief, history', async ({ page }) => {
  test.setTimeout(420_000);
  const errors = watchErrors(page);
  await resetMock();
  await setPlan('membre@fil.test', 'gold');
  await signIn(page, 'member');
  await onboard(page, 'example');
  await tap(page, 'nav-back');
  await closeCelebration(page);

  const toGoals = async () => {
    await go(page, 'you');
    await tap(page, 'you-tier');
    await expect(id(page, 'screen-goals')).toBeVisible();
  };
  await toGoals();
  for (const goal of ['daily-message', 'daily-askFil', 'daily-memory', 'goal-conversations', 'goal-fil', 'goal-memories', 'goal-date']) {
    await tap(page, goal);
    // Each one leads where it's done.
    await expect(id(page, 'screen-goals')).toHaveCount(0);
    await toGoals();
  }
  await tap(page, 'goals-badges');
  await expect(id(page, 'screen-badges')).toBeVisible();
  await tap(page, 'nav-back');
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // Asking Fil earns the day's goal.
  await page.goto('/ask');
  await expect(id(page, 'screen-ask')).toBeVisible({ timeout: 30_000 });
  await txt(page, 'Comment aborder l’exclusivité ?').click();
  await expect(id(page, 'ask-turn-fil')).toBeVisible({ timeout: 20_000 });
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await toGoals();
  await expect(txt(page, /10 XP|1\/3|1 sur/)).toBeVisible();
  await tap(page, 'nav-back');

  // Stats, brief.
  await go(page, 'home');
  await page.getByLabel('Statistiques').filter({ visible: true }).first().click();
  await expect(id(page, 'screen-insights')).toBeVisible();
  await page.getByRole('button', { name: /Maya/ }).filter({ visible: true }).first().click();
  await expect(id(page, 'screen-person')).toBeVisible();
  await tap(page, 'nav-back');
  await tap(page, 'nav-back');
  await txt(page, 'Brief du jour').click();
  await expect(id(page, 'screen-brief')).toBeVisible();
  await leave(page);
  await expect(id(page, 'screen-home')).toBeVisible();

  // A favorite: copied, removed, put back; an entry deleted.
  await page.locator('[data-testid^="needs-"]').filter({ visible: true }).first().click();
  await tap(page, 'qa-reply');
  await tap(page, 'reply-generate');
  await expect(id(page, 'suggestion-0')).toBeVisible({ timeout: 20_000 });
  await tap(page, 'fav-0');
  await tap(page, 'nav-back');
  await tap(page, 'nav-back');
  await go(page, 'fil');
  await page.getByLabel('Historique et favoris').filter({ visible: true }).first().click();
  await txt(page, /^Favoris · \d+/).click();
  await txt(page, /ça me dit bien/).click();
  await expect(txt(page, /Copié/)).toBeVisible();
  await txt(page, 'Retirer des favoris').click();
  await expect(txt(page, 'Retiré des favoris')).toBeVisible();
  await txt(page, 'Annuler').click();
  await expect(txt(page, /ça me dit bien/)).toBeVisible();
  await txt(page, /^Tout · \d+/).click();
  // A "Bien joué !" can open right on this copy (the goal it completes) and take the click, or
  // outlast the short "Copié" note on a slow browser: copied again until the note is seen, like a person would.
  await expect(async () => {
    await page.getByLabel(/Copier|(Clique|Touche) pour copier/).filter({ visible: true }).first().click();
    await expect(txt(page, /Copié/)).toBeVisible({ timeout: 4000 });
  }).toPass({ timeout: 40_000 });
  // The "Copié" note can take the first touch on a busy machine: touched again if nothing opened, like a person would.
  await expect(async () => {
    if (!(await inDialog(page, 'Supprimer cette entrée ?').isVisible())) await txt(page, 'Supprimer l’entrée').click();
    await expect(inDialog(page, 'Supprimer cette entrée ?')).toBeVisible({ timeout: 4000 });
  }).toPass({ timeout: 30_000 });
  await tap(page, 'confirm-accept');
  expectNoErrors(errors);
});
