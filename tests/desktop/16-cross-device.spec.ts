/**
 * The computer's half of the phone <-> computer tour (scripts/cross-device.sh):
 * after the Android phone turned sync on, the computer signs in with the same
 * account, joins with the phone's recovery code, finds what the phone added,
 * and adds someone for the phone to find.
 */
import { expect, test } from '@playwright/test';
import { expectNoErrors, go, id, MOCK, onboard, openAccount, shot, signIn, tap, txt, watchErrors } from './helpers';

test.skip(!process.env.CROSS_DEVICE, 'run by scripts/cross-device.sh');

test('computer joins the phone', async ({ page }, info) => {
  const errors = watchErrors(page);
  const { text: code } = (await (await fetch(`${MOCK}/__mock/note`)).json()) as { text: string };
  expect(code).toMatch(/^[0-9A-Z]{5}(-[0-9A-Z]{5}){4}$/);
  await signIn(page, 'member');
  await expect(id(page, 'onb-restore')).toBeVisible({ timeout: 30_000 });
  await tap(page, 'onb-restore-go');
  await id(page, 'backup-code-input').fill(code);
  await tap(page, 'backup-join-go');
  await expect(txt(page, 'Cet appareil est synchronisé')).toBeVisible({ timeout: 20_000 });
  await go(page, 'people');
  await expect(txt(page, /Zoe du telephone/)).toBeVisible();
  await shot(page, info, 'computer-sees-phone');
  await tap(page, 'people-add');
  await id(page, 'person-name').fill("Yanis de l'ordinateur");
  await tap(page, 'person-submit');
  await expect(id(page, 'screen-person')).toBeVisible();
  await openAccount(page);
  await tap(page, 'backup-now');
  await expect(txt(page, /^Synchronisé/)).toBeVisible({ timeout: 20_000 });
  void onboard;
  expectNoErrors(errors);
});
