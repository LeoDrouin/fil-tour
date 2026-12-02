/**
 * Getting around on a computer: the sidebar (each section, its light, the
 * "analyze" button, the account), every button of the five main pages
 * opening the right page, and the three ways back from each: the page's own
 * back / x button, the Escape key, and the browser's back button (plus
 * forward). Also: the window title, a reload on a deep page, and no page
 * wider than the window.
 */
import { expect, test, type Page } from './fixtures';
import { closeCelebration, expectNoErrors, expectNoHorizontalOverflow, go, id, isPhone, onboard, pauseAutoClose, resetMock, setPlan, shot, signIn, tap, watchErrors, typeHere } from './helpers';

type Way = 'button' | 'escape' | 'browser';
const WAYS: Way[] = ['button', 'escape', 'browser'];
let turn = 0;

/** Opens a page from `trigger`, checks it, comes back the next way in turn, checks the start page again. */
async function visit(page: Page, trigger: string | (() => Promise<void>), screen: string, from: string): Promise<void> {
  if (typeof trigger === 'string') await tap(page, trigger);
  else await trigger();
  await expect(id(page, screen)).toBeVisible();
  await expectNoHorizontalOverflow(page);
  const way = WAYS[turn++ % WAYS.length]!;
  if (way === 'button') await tap(page, 'nav-back');
  else if (way === 'escape' && isPhone(page)) {
    // A phone has no Escape key: its back / x button.
    await tap(page, 'nav-back');
  } else if (way === 'escape') {
    // Out of any text field first (a first Escape there only leaves the field).
    await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => undefined);
    await page.keyboard.press('Escape');
    if (await id(page, screen).isVisible()) await page.keyboard.press('Escape');
  } else await page.goBack();
  await expect(id(page, from)).toBeVisible();
  await expect(id(page, screen)).toHaveCount(0);
}

test('sidebar, every main button, three ways back', async ({ page }, info) => {
  test.setTimeout(420_000);
  const errors = watchErrors(page);
  await resetMock();
  await setPlan('membre@fil.test', 'gold');
  await signIn(page, 'member');
  await onboard(page, 'home');

  // ---- Home, empty: add by hand, discover with the example ----
  await expect(id(page, 'home-empty')).toBeVisible();
  await shot(page, info, 'home-empty');
  await visit(page, () => page.getByText('Ajouter une personne à la main').filter({ visible: true }).click(), 'screen-new-person', 'screen-home');
  await page.getByText('Découvrir avec un exemple').filter({ visible: true }).click();
  await expect(id(page, 'screen-person')).toBeVisible();
  // Deeper in "people": the sidebar says so.
  if (!isPhone(page)) await expect(id(page, 'side-people')).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveTitle(/Fil/);
  await go(page, 'home');
  await expect(id(page, 'screen-home')).toBeVisible();
  if (!isPhone(page)) await expect(id(page, 'side-home')).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveTitle('Accueil · Fil');
  await shot(page, info, 'home');

  // ---- Home with Maya: every button ----
  await visit(page, () => page.getByLabel('Statistiques').filter({ visible: true }).first().click(), 'screen-insights', 'screen-home');
  await page.getByText('Brief du jour').filter({ visible: true }).click();
  await expect(id(page, 'screen-brief')).toBeVisible();
  await page.getByText('C’est parti').filter({ visible: true }).click();
  await expect(id(page, 'screen-home')).toBeVisible();
  await visit(page, () => page.locator('[data-testid^="needs-"]').filter({ visible: true }).first().click(), 'screen-person', 'screen-home');
  await visit(page, 'capture-screenshot', 'screen-import', 'screen-home');
  for (const [tool, screen] of [
    ['tool-paste', 'screen-import'],
    ['tool-reply', 'screen-reply'],
    ['tool-improve', 'screen-reply'],
    ['tool-openers', 'screen-openers'],
    ['tool-profile', 'screen-profile-review'],
    ['tool-date', 'screen-plan-date'],
  ] as const) {
    await visit(page, tool, screen, 'screen-home');
  }
  // The sidebar's own "analyze" button.
  if (!isPhone(page)) await visit(page, 'sidebar-analyze', 'screen-import', 'screen-home');

  // ---- Fil ----
  await go(page, 'fil');
  await expect(id(page, 'screen-fil')).toBeVisible();
  await expect(page).toHaveTitle(/Fil/);
  await shot(page, info, 'fil');
  await visit(page, () => page.getByLabel('Historique et favoris').filter({ visible: true }).first().click(), 'screen-history', 'screen-fil');
  const resume = await pauseAutoClose(page);
  await tap(page, 'hub-ask');
  await typeHere(page, 'Comment proposer un date ?');
  await page.keyboard.press('Enter');
  await expect(id(page, 'screen-ask')).toBeVisible();
  await expect(page.getByText(/propose quelque chose de concret/).filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 });
  await tap(page, 'nav-back');
  await expect(id(page, 'screen-fil')).toBeVisible();
  // First question of the day: "Bien joué !", closed with the keyboard.
  await expect(id(page, 'celebration')).toBeVisible();
  if (isPhone(page)) await tap(page, 'celebration-continue');
  else await page.keyboard.press('Escape');
  await expect(id(page, 'celebration')).toHaveCount(0);
  await closeCelebration(page);
  resume();
  for (const [tool, screen] of [
    ['tool-analyze', 'screen-import'],
    ['tool-reply', 'screen-reply'],
    ['tool-openers', 'screen-openers'],
    ['tool-profile', 'screen-profile-review'],
    ['tool-date', 'screen-plan-date'],
  ] as const) {
    await visit(page, tool, screen, 'screen-fil');
  }

  // ---- People ----
  await go(page, 'people');
  await expect(id(page, 'screen-people')).toBeVisible();
  await expect(page).toHaveTitle('Personnes · Fil');
  await shot(page, info, 'people');
  await tap(page, 'people-tile-turn');
  await expect(page.getByText(/^Maya/).filter({ visible: true }).first()).toBeVisible();
  await tap(page, 'people-tile-turn');
  await tap(page, 'people-tile-warm');
  await expect(page.getByText(/^Maya/).filter({ visible: true }).first()).toBeVisible();
  await page.getByText('Voir tout le monde').filter({ visible: true }).click();
  await tap(page, 'people-tile-dates');
  await expect(page.getByText('Personne ne correspond à ce filtre pour l’instant.').filter({ visible: true })).toBeVisible();
  await tap(page, 'people-tile-dates');
  await visit(page, () => page.getByText(/Propose un date/).filter({ visible: true }).first().click(), 'screen-person', 'screen-people');
  await visit(page, 'person-row-Maya', 'screen-person', 'screen-people');
  await visit(page, 'people-add', 'screen-new-person', 'screen-people');

  // ---- Dates ----
  await go(page, 'dates');
  await expect(id(page, 'screen-dates')).toBeVisible();
  await shot(page, info, 'dates');
  await visit(page, () => page.getByText('Proposer un date').filter({ visible: true }).first().click(), 'screen-reply', 'screen-dates');
  await page.getByText('Le planifier').filter({ visible: true }).first().click();
  await expect(id(page, 'screen-plan-date')).toBeVisible();
  await expect(page.getByText(/Avec Maya/).filter({ visible: true }).first()).toBeVisible();
  await tap(page, 'nav-back');
  await visit(page, 'dates-add', 'screen-plan-date', 'screen-dates');

  // ---- You ----
  await go(page, 'you');
  await expect(id(page, 'screen-you')).toBeVisible();
  await shot(page, info, 'you');
  for (const [button, screen] of [
    ['you-tier', 'screen-goals'],
    ['you-plan', 'screen-plans'],
    ['settings-style', 'screen-style'],
    ['you-badges', 'screen-badges'],
    ['settings-account', 'screen-account'],
    ['settings-notifications', 'screen-notifications'],
    ['settings-privacy', 'screen-privacy'],
  ] as const) {
    await visit(page, button, screen, 'screen-you');
  }
  await visit(page, () => page.getByText('Avis sur mon profil de dating').filter({ visible: true }).click(), 'screen-profile-review', 'screen-you');
  await visit(page, () => page.getByText('Historique & favoris').filter({ visible: true }).click(), 'screen-history', 'screen-you');
  // The account button at the bottom of the sidebar.
  if (!isPhone(page)) await visit(page, 'sidebar-account', 'screen-account', 'screen-you');

  // ---- Browser forward, and a reload deep in the app ----
  await go(page, 'people');
  await tap(page, 'person-row-Maya');
  await expect(id(page, 'screen-person')).toBeVisible();
  await page.goBack();
  await expect(id(page, 'screen-people')).toBeVisible();
  await page.goForward();
  await expect(id(page, 'screen-person')).toBeVisible();
  const deep = page.url();
  await page.reload();
  await expect(id(page, 'screen-person')).toBeVisible({ timeout: 30_000 });
  expect(page.url()).toBe(deep);
  if (!isPhone(page)) {
    await expect(id(page, 'sidebar')).toBeVisible();
    await expect(id(page, 'side-people')).toHaveAttribute('aria-current', 'page');
  }
  // Back from a page opened by reload (no history in the app): its back button still leads somewhere sensible.
  await tap(page, 'nav-back');
  await expect(id(page, isPhone(page) ? 'tab-home' : 'sidebar')).toBeVisible();
  await expect(id(page, 'screen-person')).toHaveCount(0);

  // ---- A smaller window: icons-only sidebar, then the phone layout, then back (computers) ----
  if (isPhone(page)) {
    expectNoErrors(errors);
    return;
  }
  await page.setViewportSize({ width: 1024, height: 760 });
  await expect(id(page, 'sidebar')).toBeVisible();
  // Icons only, each still named for screen readers.
  await expect(id(page, 'side-people')).toHaveAccessibleName('Personnes');
  await expect(id(page, 'side-home')).toHaveAccessibleName(/Accueil, 1 à traiter/);
  await expect(id(page, 'sidebar').getByText('Personnes', { exact: true })).toHaveCount(0);
  await shot(page, info, 'rail-1024');
  await expectNoHorizontalOverflow(page);
  await page.setViewportSize({ width: 600, height: 860 });
  await expect(id(page, 'sidebar')).toHaveCount(0);
  await expect(id(page, 'tab-home')).toBeVisible();
  await shot(page, info, 'phone-layout-600');
  await expectNoHorizontalOverflow(page);
  await tap(page, 'tab-people');
  await expect(id(page, 'screen-people')).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(id(page, 'sidebar')).toBeVisible();
  await expect(id(page, 'screen-people')).toBeVisible();
  await expect(id(page, 'side-people')).toHaveAttribute('aria-current', 'page');
  expectNoErrors(errors);
});
