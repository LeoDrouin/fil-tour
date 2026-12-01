/**
 * Bringing a conversation in on a computer (.maestro/flows/06-import.yaml):
 * screenshots chosen from a file, dragged onto the page, or pasted with
 * Ctrl+V; removed; analysed and saved to a new person; the message-by-message
 * composer; plain text pasted; nothing new on a second save.
 */
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { closeCelebration, expectNoErrors, go, id, isPhone, onboard, resetMock, shot, signIn, tap, txt, watchErrors } from './helpers';

const SHOT = path.resolve('.maestro/media/conversation.png');
const SHOT_B64 = fs.readFileSync(SHOT).toString('base64');

/** Drops the screenshot onto the page, as dragged from the desktop or a folder. */
async function dropScreenshot(page: Page): Promise<void> {
  const dt = await page.evaluateHandle((b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], 'capture.png', { type: 'image/png' }));
    return data;
  }, SHOT_B64);
  await page.dispatchEvent('body', 'dragenter', { dataTransfer: dt });
  await page.dispatchEvent('body', 'dragover', { dataTransfer: dt });
  await expect(id(page, 'shots-drop-zone')).toBeVisible();
  await page.dispatchEvent('body', 'drop', { dataTransfer: dt });
}

/**
 * Ctrl+V of a copied screenshot (e.g. Windows' Win+Shift+S). False when this
 * browser can't fake a paste with a file in it (Firefox ignores the data given
 * to a made-up paste event); a real Ctrl+V there goes through the same code.
 */
async function pasteScreenshot(page: Page): Promise<boolean> {
  return page.evaluate((b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], 'image.png', { type: 'image/png' }));
    const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
    if (!event.clipboardData?.files.length) return false;
    window.dispatchEvent(event);
    return true;
  }, SHOT_B64);
}

test('import: file, drag and drop, paste, composer, text', async ({ page }, info) => {
  test.setTimeout(420_000);
  const errors = watchErrors(page);
  await resetMock();
  await signIn(page, 'member');
  await onboard(page, 'home');

  await tap(page, 'capture-screenshot');
  await expect(id(page, 'screen-import')).toBeVisible();
  await expect(txt(page, 'Qu’est-ce qui se passe ?')).toBeVisible();
  // Computers say screenshots can be dragged or pasted; phones don't (no mouse, no Ctrl+V).
  if (isPhone(page) || info.project.use.hasTouch) await expect(page.getByText(/glisse-les ici/).filter({ visible: true })).toHaveCount(0);
  else await expect(txt(page, /glisse-les ici, ou colle-les/)).toBeVisible();

  // ---- From a file ----
  const chooser = page.waitForEvent('filechooser');
  await tap(page, 'pick-screenshots');
  await (await chooser).setFiles(SHOT);
  await expect(txt(page, 'Retirer la capture 1')).toBeVisible({ timeout: 20_000 });
  await txt(page, 'Retirer la capture 1').click();
  await expect(page.getByLabel('Retirer la capture 1').filter({ visible: true })).toHaveCount(0);

  // ---- Dragged onto the page (a phone picks a file again) ----
  if (isPhone(page)) {
    const again = page.waitForEvent('filechooser');
    await tap(page, 'pick-screenshots');
    await (await again).setFiles(SHOT);
  } else await dropScreenshot(page);
  await expect(txt(page, 'Retirer la capture 1')).toBeVisible({ timeout: 20_000 });
  await shot(page, info, 'dropped');

  // ---- Pasted: a second one ----
  if (await pasteScreenshot(page)) {
    await expect(txt(page, 'Retirer la capture 2')).toBeVisible({ timeout: 20_000 });
    await txt(page, 'Retirer la capture 2').click();
  }

  await tap(page, 'import-analyze');
  await expect(id(page, 'screen-import-result')).toBeVisible({ timeout: 30_000 });
  await expect(txt(page, 'Voici ma lecture')).toBeVisible();
  await shot(page, info, 'result');
  await txt(page, 'Voir les 3').click();
  await txt(page, /salle de bloc.*expéditeur/).click();
  await txt(page, /salle de bloc.*expéditeur/).click();
  await txt(page, 'Masquer').click();
  await txt(page, 'Débute en escalade').click();
  await txt(page, 'Débute en escalade').click();
  await tap(page, 'import-save');
  await closeCelebration(page);
  await expect(id(page, 'screen-person')).toBeVisible();
  await closeCelebration(page);
  await expect(txt(page, 'Camille')).toBeVisible();
  await expect(txt(page, /3 messages/)).toBeVisible();
  await txt(page, /^Souvenirs/).click();
  await expect(txt(page, /escalade/)).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // ---- Paste a screenshot while writing: it switches to screenshots ----
  await go(page, 'home');
  await tap(page, 'tool-paste');
  await expect(id(page, 'screen-import')).toBeVisible();
  if (isPhone(page)) {
    await txt(page, 'Captures').click();
    const pick = page.waitForEvent('filechooser');
    await tap(page, 'pick-screenshots');
    await (await pick).setFiles(SHOT);
  } else {
    await page.locator('body').click({ position: { x: 600, y: 5 } });
    if (!(await pasteScreenshot(page))) await dropScreenshot(page);
  }
  await expect(txt(page, 'Retirer la capture 1')).toBeVisible({ timeout: 20_000 });
  await tap(page, 'import-analyze');
  await expect(id(page, 'screen-import-result')).toBeVisible({ timeout: 30_000 });
  await txt(page, 'Analyser autre chose').click();
  await expect(id(page, 'pick-screenshots')).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // ---- Message by message ----
  await tap(page, 'tool-paste');
  await expect(id(page, 'screen-import')).toBeVisible();
  if (await id(page, 'paste-turns').isVisible()) await tap(page, 'paste-turns');
  await expect(id(page, 'turns')).toBeVisible();
  await tap(page, 'turns-start-me');
  await tap(page, 'turns-start-them');
  await id(page, 'turn-input-0').fill("Salut ! Ton profil m'a fait rire");
  await tap(page, 'turns-add-me');
  await id(page, 'turn-input-1').fill('Merci ! Toi aussi');
  await tap(page, 'turns-add-them');
  await id(page, 'turn-input-2').fill('Un verre jeudi ?');
  await tap(page, 'turn-who-2');
  await tap(page, 'turn-who-2');
  await tap(page, 'turn-remove-2');
  await expect(id(page, 'turn-2')).toHaveCount(0);
  await shot(page, info, 'turns');
  await tap(page, 'target-new');
  await tap(page, 'import-save-local');
  await expect(txt(page, 'Ajoute d’abord son prénom')).toBeVisible();
  await closeCelebration(page);
  await id(page, 'target-name').fill('Lea');
  await tap(page, 'import-save-local');
  await closeCelebration(page);
  await expect(id(page, 'screen-person')).toBeVisible();
  await closeCelebration(page);
  await expect(txt(page, 'Lea')).toBeVisible();
  await expect(txt(page, /2 messages/)).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // ---- Plain text pasted ----
  await go(page, 'home');
  await tap(page, 'tool-paste');
  await tap(page, 'turns-paste');
  await id(page, 'paste-input').fill('Tu as vu le film ?\nOn y va ensemble ?');
  await tap(page, 'paste-who');
  await tap(page, 'paste-who-me');
  await tap(page, 'paste-who-them');
  await txt(page, 'Lea').click();
  await tap(page, 'import-analyze');
  await expect(id(page, 'screen-import-result')).toBeVisible({ timeout: 30_000 });
  await tap(page, 'import-save');
  await closeCelebration(page);
  await expect(id(page, 'screen-person')).toBeVisible();
  await closeCelebration(page);
  await expect(txt(page, 'Lea')).toBeVisible();

  // ---- From her page: nothing new to add on a repeat ----
  await tap(page, 'qa-import');
  await expect(txt(page, 'Ajouter pour Lea')).toBeVisible();
  await txt(page, 'Écrire').click();
  if (await id(page, 'paste-input').count() === 0 && (await id(page, 'turns-paste').count())) await tap(page, 'turns-paste');
  await id(page, 'paste-input').fill('Trop bien, a jeudi');
  await tap(page, 'import-save-local');
  await expect(txt(page, /message.* enregistré|Rien de nouveau à ajouter/)).toBeVisible();
  await closeCelebration(page);
  await expect(id(page, 'screen-person')).toBeVisible();
  expectNoErrors(errors);
});
