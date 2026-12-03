/**
 * Dates on a computer (.maestro/flows/09-dates.yaml): planning (every day,
 * month, time and activity button, place, Fil's ideas, notes), the date page
 * (confirm message, edit, calendar: Google / Outlook / .ics file, prep,
 * safety: share with a friend, directions), cancel and restore, the debrief,
 * the follow-up, the story, the past list, delete, plan again, home's card.
 */
import { expect, test } from './fixtures';
import fs from 'node:fs';
import { adb, backToBrowser, closeCelebration, expectNoErrors, go, id, inDialog, isPhone, onboard, resetMock, setPlan, shot, signIn, tap, touchOnly, txt, watchErrors, typeHere } from './helpers';
import { clipboard } from './helpers';

test('dates, from planning to debrief', async ({ page, context, realPhone }, info) => {
  test.setTimeout(420_000);
  const errors = watchErrors(page);
  await resetMock();
  await setPlan('membre@fil.test', 'gold');
  // Links leaving Fil (Google Calendar, Outlook, Maps) are caught here: their address is what's checked.
  const outside: string[] = [];
  await context.route(/^https:\/\/(calendar\.google\.com|outlook\.live\.com|www\.google\.com\/maps)/, (route) => {
    outside.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<title>outside</title>ok' });
  });
  // What Fil asks the browser to open, as asked (a phone may hand it to an app before the test sees it).
  await page.addInitScript(() => {
    const open = window.open.bind(window);
    window.open = (url?: string | URL, ...rest: unknown[]) => {
      const w = window as unknown as { __opened?: string[] };
      (w.__opened ??= []).push(String(url));
      return open(url, ...(rest as [string?, string?]));
    };
  });
  const opened = async () => page.evaluate(() => (window as unknown as { __opened?: string[] }).__opened?.at(-1) ?? '');
  // A phone hands these links to its apps (Calendar, Maps): what the app was given, as Android recorded it.
  if (realPhone) for (const app of ['com.google.android.calendar', 'com.google.android.apps.maps']) adb('shell', 'am', 'force-stop', app);
  const appGot = async (host: RegExp): Promise<string> => {
    let got = '';
    await expect
      .poll(() => (got = [...adb('shell', 'dumpsys', 'activity', 'activities').matchAll(/dat=(https:\/\/\S+)/g)].map((m) => m[1]!).find((u) => host.test(u)) ?? ''), { timeout: 20_000 })
      .not.toBe('');
    return got;
  };
  await signIn(page, 'member');
  await onboard(page, 'example');

  await tap(page, 'qa-date');
  await expect(id(page, 'screen-plan-date')).toBeVisible();
  for (const b of ['Aujourd’hui', 'Demain', 'Samedi', 'Dans une semaine']) await txt(page, b).click();
  await page.getByLabel('Mois suivant').filter({ visible: true }).first().click();
  await page.getByLabel('Mois précédent').filter({ visible: true }).first().click();
  for (const b of ['Midi', 'Après-midi', 'Soirée', '21:00']) await txt(page, b).click();
  for (const b of ['Café', 'Un verre', 'Dîner', 'Ciné', 'Expo', 'Balade', 'Activité', 'Concert', 'Un verre']) await txt(page, b).click();
  await id(page, 'date-activity').press('End');
  await id(page, 'date-activity').pressSequentially(' puis une balade');
  await id(page, 'date-place').fill('Le Petit Bar');
  await tap(page, 'date-ideas-open');
  await txt(page, 'Romantique').click();
  await txt(page, 'Tranquille').click();
  await tap(page, 'date-ideas');
  await txt(page, /Salle de bloc puis un verre/).click({ timeout: 20_000 });
  await expect(txt(page, /Idée pour Samedi après-midi/)).toBeVisible();
  await tap(page, 'date-idea-when');
  await txt(page, 'Plus d’idées').click();
  await txt(page, 'Masquer les idées de Fil').click();
  await id(page, 'date-activity').fill('Un verre puis une balade');
  await id(page, 'date-place').fill('Le Petit Bar');
  await page.getByPlaceholder(/Quelque chose à retenir/).or(txt(page, /Quelque chose à retenir/)).filter({ visible: true }).first().click();
  await typeHere(page, 'Lui parler du concert');
  await shot(page, info, 'plan');
  await tap(page, 'date-save');
  await closeCelebration(page);
  await expect(id(page, 'screen-date')).toBeVisible();
  await expect(txt(page, /Le Petit Bar/)).toBeVisible();
  await shot(page, info, 'date');

  // ---- Confirm message ----
  // The first date planned earns a "Bien joué !" that waits for the page to settle: on a
  // slow screen it can land just as the button is tapped (a person then taps again).
  await expect(async () => {
    if (!(await id(page, 'screen-confirm-date').isVisible())) await tap(page, 'date-confirm');
    await expect(id(page, 'screen-confirm-date')).toBeVisible({ timeout: 4000 });
  }).toPass({ timeout: 30_000 });
  await txt(page, 'Simple').click();
  await tap(page, 'confirm-custom');
  await expect(id(page, 'screen-reply')).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await txt(page, 'Ouvrir la conversation').click();
  await expect(id(page, 'screen-conversation')).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // ---- Edit ----
  await tap(page, 'date-edit');
  await expect(txt(page, 'Modifier le date')).toBeVisible();
  await id(page, 'date-place').fill('Le Grand Bar');
  await tap(page, 'date-save');
  await expect(txt(page, 'Date mis à jour')).toBeVisible();
  await expect(txt(page, /Le Grand Bar/)).toBeVisible();
  await closeCelebration(page);

  // ---- Calendar on a computer: Google, then a file ----
  await tap(page, 'date-calendar');
  await expect(inDialog(page, 'Quel agenda utilises-tu ?')).toBeVisible();
  await shot(page, info, 'calendar-choice');
  const popup = context.waitForEvent('page');
  await tap(page, 'choice-google');
  const google = await popup;
  // A phone may hand the address to an app and close the tab: the address asked is what counts.
  await google.waitForLoadState().catch(() => undefined);
  // (A phone's Chrome doesn't let the test catch a new tab's request: its address is read there.)
  const asked = new URL(outside.filter((u) => u.includes('calendar.google.com')).at(-1) ?? (realPhone ? await appGot(/calendar\.google\.com/) : await opened()));
  expect(asked.host).toBe('calendar.google.com');
  expect(asked.searchParams.get('action')).toBe('TEMPLATE');
  expect(asked.searchParams.get('location')).toBe('Le Grand Bar');
  expect(asked.searchParams.get('text')).toMatch(/Maya/);
  expect(asked.searchParams.get('dates')).toMatch(/^\d{8}T\d{6}Z\/\d{8}T\d{6}Z$/);
  await google.evaluate(() => window.close()).catch(() => undefined);
  await google.close().catch(() => undefined);
  // (A phone may have opened its Calendar / Maps app, or kept that tab: back to Fil's.)
  await backToBrowser(page);
  await expect(inDialog(page, 'Oui, c’est fait')).toBeVisible();
  await inDialog(page, 'Non').click();
  await tap(page, 'date-calendar');
  let ics: string;
  if (realPhone) {
    // A phone: Chrome saves it in Downloads (where the calendar app opens it from); read there.
    adb('shell', 'rm -f /sdcard/Download/fil-date*.ics');
    await tap(page, 'choice-ics');
    await expect.poll(() => adb('shell', 'ls /sdcard/Download/ 2>/dev/null'), { timeout: 20_000 }).toMatch(/fil-date.*\.ics/);
    const name = adb('shell', 'ls /sdcard/Download/').split(/\s+/).find((f) => /^fil-date.*\.ics$/.test(f))!;
    expect(name).toBe('fil-date.ics');
    ics = adb('shell', `cat /sdcard/Download/${name}`);
  } else {
    const download = page.waitForEvent('download');
    await tap(page, 'choice-ics');
    const file = await download;
    expect(file.suggestedFilename()).toBe('fil-date.ics');
    ics = fs.readFileSync((await file.path())!, 'utf8');
  }
  expect(ics).toContain('BEGIN:VEVENT');
  expect(ics).toContain('LOCATION:Le Grand Bar');
  await inDialog(page, 'Oui, c’est fait').click();
  await expect(txt(page, /Ajouté à ton agenda|Dans ton agenda/)).toBeVisible();

  // ---- Prep, safety ----
  await tap(page, 'date-prep');
  await txt(page, /^Rappels/).click();
  await expect(id(page, 'screen-notifications')).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await tap(page, 'safety-checkin');
  await tap(page, 'safety-share');
  const touch = await touchOnly(page);
  if (touch) {
    // A phone's browser opens the phone's own share menu (recorded by the test).
    await expect.poll(() => page.evaluate(() => (window as unknown as { __shared?: string }).__shared ?? '')).toMatch(/Maya/);
  } else {
    await expect(inDialog(page, 'Copier le message')).toBeVisible();
    await tap(page, 'choice-copy');
    await expect(txt(page, 'Copié : colle-le dans ta messagerie')).toBeVisible();
    const copied = await clipboard(page);
    if (copied !== null) expect(copied).toMatch(/Maya/);
  }
  const maps = context.waitForEvent('page');
  await tap(page, 'date-directions');
  const mapPage = await maps;
  await mapPage.waitForLoadState().catch(() => undefined);
  expect(outside.filter((u) => u.includes('google.com/maps')).at(-1) ?? (realPhone ? await appGot(/google\.com\/maps/) : await opened())).toContain('google.com/maps/search/?api=1&query=Le%20Grand%20Bar');
  await mapPage.evaluate(() => window.close()).catch(() => undefined);
  await mapPage.close().catch(() => undefined);
  // (A phone may have opened its Calendar / Maps app, or kept that tab: back to Fil's.)
  await backToBrowser(page);
  await expect(id(page, 'screen-date')).toBeVisible();

  // ---- Cancel, restore, debrief ----
  await tap(page, 'date-cancel');
  await expect(inDialog(page, 'Annuler ce date ?')).toBeVisible();
  await inDialog(page, 'Garder le date').click();
  await tap(page, 'date-cancel');
  await inDialog(page, 'Annuler le date').click();
  await expect(txt(page, 'Date annulé')).toBeVisible();
  await txt(page, 'Restaurer ce date').click();
  await expect(id(page, 'date-confirm')).toBeVisible();
  await txt(page, 'C’est déjà passé').click();
  await expect(txt(page, 'C’était comment avec Maya ?')).toBeVisible();
  await page.getByLabel('1: Pas top').filter({ visible: true }).first().click();
  await page.getByLabel('5: Génial').filter({ visible: true }).first().click();
  await expect(txt(page, 'Génial')).toBeVisible();
  await txt(page, 'Oui').click();
  await id(page, 'debrief-notes').fill('On a beaucoup ri');
  await tap(page, 'debrief-save');
  await closeCelebration(page);
  await expect(txt(page, /Ton débrief/i)).toBeVisible();
  if (await id(page, 'followup-run').isVisible()) await tap(page, 'followup-run');
  await expect(id(page, 'suggestion-0')).toBeVisible({ timeout: 20_000 });
  await shot(page, info, 'debriefed');
  await tap(page, 'safety-home');
  if (!touch) await tap(page, 'choice-copy');
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await txt(page, 'Histoire').click();
  await expect(txt(page, /Premier date/)).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // ---- The list, delete, plan again, home's card ----
  await go(page, 'dates');
  await tap(page, 'dates-past-toggle');
  await tap(page, 'date-card-Maya');
  await txt(page, 'Supprimer le date').click();
  await expect(inDialog(page, 'Supprimer ce date ?')).toBeVisible();
  await inDialog(page, 'Supprimer').click();
  await expect(txt(page, 'Date supprimé')).toBeVisible();
  await expect(id(page, 'screen-dates')).toBeVisible();
  await tap(page, 'dates-add');
  // Only one person in the running: already chosen.
  if (await id(page, 'plan-person-Maya').isVisible().catch(() => false)) await txt(page, 'Maya').click();
  await expect(txt(page, /Avec Maya/)).toBeVisible();
  await txt(page, 'Demain').click();
  await tap(page, 'date-save');
  await closeCelebration(page);
  await expect(id(page, 'screen-date')).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await expect(id(page, 'date-card-Maya')).toBeVisible();
  await go(page, 'home');
  await tap(page, 'next-date-card');
  await expect(id(page, 'screen-date')).toBeVisible();
  expectNoErrors(errors);
});
