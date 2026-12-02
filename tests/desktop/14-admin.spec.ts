/**
 * The admin space on a computer (.maestro/admin/13-admin.yaml): a regular
 * account has none (and its address is refused); the admin's dashboard
 * (periods, refresh, charts and their figures), the users list (pages,
 * search, filters, sorts), one account (copy, give a plan with an end,
 * take it back, AI bonus, today's count, username, note, suspend and
 * reactivate).
 */
import { expect, test } from './fixtures';
import { expectNoErrors, expectNoHorizontalOverflow, go, id, inDialog, isPhone, onboard, resetMock, shot, signIn, tap, txt, watchErrors } from './helpers';

test('admin space', async ({ page, browser }, info) => {
  test.setTimeout(420_000);
  await resetMock();

  // ---- A regular account: no admin space, its address refused ----
  const member = await (await browser.newContext({ locale: 'fr-FR', reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } })).newPage();
  await signIn(member, 'member');
  await onboard(member, 'home');
  await go(member, 'you');
  await expect(id(member, 'you-admin')).toHaveCount(0);
  await member.goto('/admin');
  await expect(txt(member, /Cet espace est réservé au compte admin/)).toBeVisible({ timeout: 45_000 });
  await member.context().close();

  // ---- The admin ----
  const errors = watchErrors(page);
  await signIn(page, 'admin');
  await onboard(page, 'home');
  await go(page, 'you');
  await expect(txt(page, /Leo/)).toBeVisible();
  // The full sidebar names the plan; the icons-only one (narrower windows) has no room for it.
  if ((page.viewportSize()?.width ?? 0) >= 1200) await expect(id(page, 'sidebar')).toContainText('Admin');
  await tap(page, 'you-admin');
  await expect(id(page, 'kpi-users')).toBeVisible({ timeout: 20_000 });
  for (const s of [/Utilisateurs/, /En ligne/, /Revenu mensuel/]) await expect(txt(page, s)).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await shot(page, info, 'dashboard');
  for (const b of ['admin-period-7', 'admin-period-90', 'admin-period-30', 'admin-refresh']) await tap(page, b);
  await tap(page, 'kpi-users');
  // A day's value under the mouse pointer (a click works too).
  const plot = id(page, 'chart-active-plot');
  await plot.hover({ position: { x: 40, y: 20 } });
  await plot.click({ position: { x: 40, y: 20 } });
  await expect(txt(page, /.+ : [0-9]+/)).toBeVisible();
  await tap(page, 'chart-active-table');
  await expect(txt(page, /Masquer les chiffres/)).toBeVisible();
  await tap(page, 'chart-active-table');
  await expect(txt(page, /Voir les chiffres/)).toBeVisible();
  for (const b of ['admin-tasks', 'admin-top', 'admin-languages']) await expect(id(page, b)).toBeVisible();
  await expect(txt(page, /Français/)).toBeVisible();

  // ---- Users ----
  await tap(page, 'admin-all-users');
  await expect(id(page, 'admin-search')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await shot(page, info, 'users');
  // "Load more" until everything is there (it goes away then); each time once the page before has arrived.
  const loaded = () => page.waitForFunction(() => !document.querySelector('[data-testid="admin-more"][aria-busy="true"]'));
  for (let i = 0; i < 2; i++) {
    await loaded();
    if (await id(page, 'admin-more').isVisible()) await tap(page, 'admin-more');
  }
  await loaded();
  await tap(page, 'admin-filter-online');
  await tap(page, 'admin-filter-banned');
  await expect(id(page, 'admin-user-nico.7@exemple.fr')).toBeVisible();
  await tap(page, 'admin-filter-all');
  for (const b of ['admin-sort-seen', 'admin-sort-ai', 'admin-sort-name', 'admin-sort-recent']) await tap(page, b);
  await id(page, 'admin-search').fill('maya');
  await tap(page, 'admin-user-maya.1@exemple.fr');
  await expect(txt(page, 'maya.1@exemple.fr')).toBeVisible();
  await shot(page, info, 'user');

  // ---- One account ----
  await tap(page, 'admin-copy-email');
  await tap(page, 'admin-plan-vip');
  await tap(page, 'admin-duration-7');
  await tap(page, 'admin-give-plan');
  await expect(txt(page, /VIP donné/)).toBeVisible();
  await expect(txt(page, /^Se termine le /)).toBeVisible();
  await tap(page, 'admin-plan-free');
  await tap(page, 'admin-give-plan');
  await expect(txt(page, /Repassé en Gratuit/)).toBeVisible();
  await tap(page, 'admin-bonus-more');
  await tap(page, 'admin-bonus-more');
  await expect(txt(page, '+20 / jour')).toBeVisible();
  await tap(page, 'admin-bonus-less');
  await expect(txt(page, '+10 / jour')).toBeVisible();
  await tap(page, 'admin-bonus-save');
  await expect(txt(page, /Bonus enregistré/)).toBeVisible();
  await tap(page, 'admin-reset-today');
  await expect(txt(page, /Compteur du jour remis à 0/)).toBeVisible();
  await page.getByLabel('Pseudo').filter({ visible: true }).first().fill('Maya B');
  await tap(page, 'admin-username-save');
  await expect(txt(page, /Pseudo enregistré/)).toBeVisible();
  await page.getByLabel('Note privée').filter({ visible: true }).first().fill("Amie qui teste l'app");
  await tap(page, 'admin-note-save');
  await expect(txt(page, /Note enregistrée/)).toBeVisible();
  await tap(page, 'admin-ban');
  await expect(inDialog(page, 'Suspendre Maya B ?')).toBeVisible();
  await tap(page, 'confirm-accept');
  await expect(txt(page, /Compte suspendu/)).toBeVisible();
  await expect(txt(page, /Réactiver ce compte/)).toBeVisible();
  await tap(page, 'admin-ban');
  await expect(txt(page, /Compte réactivé/)).toBeVisible();
  await expect(txt(page, /Bonus IA : \+10\/jour/)).toBeVisible();
  expectNoErrors(errors);
});
