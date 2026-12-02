/**
 * Writing replies on a computer (.maestro/flows/05-reply.yaml): every
 * purpose (all on view, no sideways swiping), the intensity slider with the
 * mouse and the keyboard, the style chips, an instruction, the three
 * suggestions one under the other (copy, like, dislike, favorite, why, edit,
 * add to the conversation), regenerate, the text lab, a reply without a
 * person, and favorites in the history.
 */
import { expect, test } from './fixtures';
import { closeCelebration, expectNoErrors, go, id, isPhone, longPress, onboard, resetMock, setPlan, shot, signIn, tap, txt, watchErrors, typeHere } from './helpers';
import { clipboard } from './helpers';

test('replies and the text lab', async ({ page }, info) => {
  test.setTimeout(420_000);
  const errors = watchErrors(page);
  await resetMock();
  await setPlan('membre@fil.test', 'gold');
  await signIn(page, 'member');
  await onboard(page, 'example');

  await tap(page, 'qa-reply');
  await expect(txt(page, 'Écrire à Maya')).toBeVisible();
  await expect(txt(page, /Maya a dit/i)).toBeVisible();
  // Every purpose is on view at once on a computer.
  for (const p of ['question', 'new_topic', 'ask_out', 'reply', 're_engage', 'reply']) {
    if (!isPhone(page)) await expect(id(page, `purpose-${p}`)).toBeInViewport();
    await tap(page, `purpose-${p}`);
  }
  await expect(id(page, 'purpose-reply')).toHaveAttribute('aria-selected', 'true');

  // Intensity: dragged with the mouse.
  const slider = id(page, 'intensity');
  await slider.scrollIntoViewIfNeeded();
  const box = (await slider.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.5, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.85, y, { steps: 6 });
  await page.mouse.up();
  await txt(page, 'Plus joueur').click();
  await txt(page, 'Plus sûr de soi').click();
  await txt(page, 'Plus sûr de soi').click();
  await id(page, 'reply-instruction').fill('proposer jeudi');
  await expect(id(page, 'reply-instruction')).toHaveValue('proposer jeudi');
  await shot(page, info, 'reply-form');
  await tap(page, 'reply-generate');
  await expect(id(page, 'suggestion-0')).toBeVisible({ timeout: 20_000 });
  // All three at once, one under the other.
  await expect(id(page, 'suggestion-1')).toBeVisible();
  await expect(id(page, 'suggestion-2')).toBeVisible();
  await shot(page, info, 'suggestions');

  await tap(page, 'like-0');
  await expect(txt(page, 'Noté : Fil retient ce que tu aimes')).toBeVisible();
  // Once liked, "not for me" is out of the question.
  await expect(id(page, 'dislike-0')).toBeDisabled();
  await tap(page, 'fav-0');
  await expect(txt(page, 'Ajouté aux favoris')).toBeVisible();
  await tap(page, 'why-0');
  await expect(txt(page, 'Simple et chaleureux.')).toBeVisible();
  await tap(page, 'why-0');
  await expect(page.getByText('Simple et chaleureux.').filter({ visible: true })).toHaveCount(0);
  await tap(page, 'edit-0');
  // The end of the text (End alone goes to the end of the line: the text wraps on a phone).
  await page.keyboard.press('Control+End');
  await typeHere(page, ' :)');
  await tap(page, 'edit-0');
  await expect(id(page, 'suggestion-0')).toContainText(':)');
  await tap(page, 'copy-0');
  await expect(txt(page, 'Copié. Tu l’as envoyé ?')).toBeVisible();
  await txt(page, 'Noter comme envoyé').click();
  await expect(txt(page, 'Ajouté à ta conversation avec Maya')).toBeVisible();
  {
    const copied = await clipboard(page);
    if (copied !== null) expect(copied).toContain(':)');
  }
  await closeCelebration(page);
  await tap(page, 'dislike-1');
  await expect(txt(page, 'Noté : Fil évitera ce genre de message')).toBeVisible();
  await expect(id(page, 'like-1')).toBeDisabled();
  // Right-click on a card says why, like a long press.
  await longPress(page, id(page, 'suggestion-2'));
  await txt(page, 'Régénérer').click();
  await expect(id(page, 'suggestion-0')).toBeVisible({ timeout: 20_000 });
  await txt(page, 'Ouvrir la conversation avec Maya').click();
  await expect(id(page, 'screen-conversation')).toBeVisible();
  await expect(txt(page, /:\)/)).toBeVisible();
  await tap(page, 'nav-back');

  // ---- The text lab ----
  await txt(page, 'Améliorer mon texte').click();
  await expect(id(page, 'screen-lab').or(id(page, 'lab-input')).first()).toBeVisible();
  await id(page, 'lab-input').fill('hey desole pour la reponse tardive, ca va ?');
  for (const c of ['Plus court', 'Plus chaleureux', 'Plus drôle', 'Plus drôle']) await txt(page, c).click();
  await tap(page, 'lab-run');
  await expect(id(page, 'lab-version-0')).toBeVisible({ timeout: 20_000 });
  await shot(page, info, 'lab');
  await txt(page, 'Comparer').click();
  await expect(txt(page, /version confident/)).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // ---- A reply from the Fil page, no person ----
  await go(page, 'fil');
  await tap(page, 'tool-reply');
  await expect(txt(page, 'Écrire une réponse')).toBeVisible();
  await id(page, 'reply-their-message').fill("Haha t'es drole. Tu fais quoi ce weekend ?");
  await tap(page, 'reply-generate');
  await expect(id(page, 'suggestion-0')).toBeVisible({ timeout: 20_000 });
  await tap(page, 'copy-0');
  await expect(txt(page, /Copié/)).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // ---- Improve from home, someone then anyone ----
  await go(page, 'home');
  await tap(page, 'tool-improve');
  await txt(page, 'N’importe qui').click();
  await txt(page, 'Maya').click();
  await txt(page, 'N’importe qui').click();
  await id(page, 'lab-input').fill('tu fais quoi ce soir');
  await txt(page, 'Plus direct').click();
  await tap(page, 'lab-run');
  await expect(id(page, 'lab-version-0')).toBeVisible({ timeout: 20_000 });
  await id(page, 'lab-version-0').getByRole('button', { name: 'Copier', exact: true }).click();
  await expect(txt(page, /Copié/)).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // ---- Favorites ----
  await go(page, 'fil');
  await page.getByLabel('Historique et favoris').filter({ visible: true }).first().click();
  await expect(id(page, 'screen-history')).toBeVisible();
  await txt(page, /^Favoris · \d+/).click();
  await expect(txt(page, /ça me dit bien/)).toBeVisible();
  await txt(page, /^Tout · \d+/).click();
  await shot(page, info, 'history');
  expectNoErrors(errors);
});
