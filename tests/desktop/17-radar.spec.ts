/**
 * The Radar on a computer (and the phones' browsers), like on the phone
 * (.maestro/flows/13-radar.yaml): the tab that replaced Dates, the ranking,
 * a person's Radar (friendzone, balance, flags, when to ask, when to write,
 * topics), "talk it over with Fil", the message decoder (from the tool and
 * from a message's menu, error and retry), the double-text guard, the
 * practice chat behind Gold, the month in review and its sharing, and the
 * dates now found under the Radar.
 */
import path from 'path';
import { expect, test } from './fixtures';
import { clipboard, closeCelebration, expectNoErrors, expectNoHorizontalOverflow, go, id, isPhone, longPress, onboard, resetMock, setPlan, shot, signIn, tap, touchOnly, txt, watchErrors } from './helpers';

test('radar, button by button', async ({ page }, info) => {
  test.setTimeout(420_000);
  const errors = watchErrors(page);
  await resetMock();
  await setPlan('membre@fil.test', 'free');
  await signIn(page, 'member');
  await onboard(page, 'example');

  // ---- From the person page: the Radar card ----
  await txt(page, 'Analyse').click();
  await tap(page, 'person-radar');
  await expect(id(page, 'screen-person-radar')).toBeVisible();
  await tap(page, 'nav-back');
  await expect(id(page, 'screen-person')).toBeVisible();
  await closeCelebration(page);

  // ---- The tab ----
  await go(page, 'radar');
  await expect(id(page, 'screen-radar')).toBeVisible();
  if (!isPhone(page)) await expect(id(page, 'side-radar')).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveTitle('Radar · Fil');
  await expect(id(page, 'rank-Maya')).toBeVisible();
  await expect(txt(page, 'Rien de prévu. Le Radar te dira quand proposer.')).toBeVisible();
  await shot(page, info, 'radar');
  await expectNoHorizontalOverflow(page);

  // ---- A person's Radar ----
  await tap(page, 'rank-Maya');
  await expect(id(page, 'screen-person-radar')).toBeVisible();
  for (const section of ['radar-friendzone', 'radar-investment', 'radar-flags', 'radar-ready', 'radar-best-time', 'radar-topics', 'radar-decode']) {
    await id(page, section).scrollIntoViewIfNeeded();
    await expect(id(page, section)).toBeVisible();
  }
  if (!isPhone(page)) await expect(id(page, 'side-radar')).toHaveAttribute('aria-current', 'page');
  await shot(page, info, 'person-radar');
  await expectNoHorizontalOverflow(page);
  await tap(page, 'radar-ask-fil');
  await expect(id(page, 'screen-ask')).toBeVisible();
  // Ask Fil is Gold: the question waits, but the page says what unlocks it.
  await expect(id(page, 'plan-gate-ask')).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await expect(id(page, 'screen-person-radar')).toBeVisible();

  // ---- Fil's friendzone read: open to every plan ----
  await tap(page, 'radar-fz-deep');
  await expect(id(page, 'screen-friendzone')).toBeVisible();
  if (!isPhone(page)) await expect(id(page, 'side-radar')).toHaveAttribute('aria-current', 'page');
  await expect(id(page, 'fzai-radar')).toBeVisible();
  // A server error, then a retry.
  await id(page, 'fzai-context').fill('ERREUR');
  await tap(page, 'fzai-run');
  await expect(txt(page, 'Réessayer')).toBeVisible({ timeout: 20_000 });
  await id(page, 'fzai-context').fill('on s’est embrassés samedi');
  await tap(page, 'fzai-run');
  await expect(id(page, 'fzai-result')).toBeVisible({ timeout: 20_000 });
  await expect(txt(page, /Maya a l’air de bien t’aimer/)).toBeVisible();
  await expect(id(page, 'fzai-nuance')).toBeVisible();
  await expect(id(page, 'fzai-plan')).toContainText('Propose un date à deux');
  await expect(txt(page, 'Redemander')).toBeVisible();
  await shot(page, info, 'friendzone-read');
  await expectNoHorizontalOverflow(page);
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await expect(id(page, 'screen-person-radar')).toBeVisible();

  // ---- The compatibility report is Gold: on Free, what unlocks it ----
  await id(page, 'radar-compat').scrollIntoViewIfNeeded();
  await tap(page, 'radar-compat');
  await expect(id(page, 'screen-compatibility')).toBeVisible();
  await expect(id(page, 'plan-gate-compatibility')).toBeVisible();
  await expect(txt(page, 'Réservé à Gold et VIP')).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await expect(id(page, 'screen-person-radar')).toBeVisible();

  // ---- The decoder, from a person's Radar ----
  await tap(page, 'radar-decode');
  await expect(id(page, 'screen-decode')).toBeVisible();
  await expect(txt(page, 'Le message de Maya')).toBeVisible();
  await tap(page, 'decode-use-last');
  await expect(id(page, 'decode-message')).toHaveValue(/C’est littéralement le plan/);
  // A server error, then a retry.
  await id(page, 'decode-message').fill('ERREUR');
  await tap(page, 'decode-run');
  await expect(txt(page, 'Réessayer')).toBeVisible({ timeout: 20_000 });
  await id(page, 'decode-message').fill('haha on verra');
  await id(page, 'decode-context').fill('je venais de proposer un ciné');
  await tap(page, 'decode-run');
  await expect(id(page, 'decode-result')).toBeVisible({ timeout: 20_000 });
  await expect(txt(page, /Maya attend sans doute une proposition plus précise/)).toBeVisible();
  await expect(txt(page, 'Probable')).toBeVisible();
  await shot(page, info, 'decode');
  await expectNoHorizontalOverflow(page);
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await expect(id(page, 'screen-person-radar')).toBeVisible();
  // Back where it was opened from: the ranking.
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await expect(id(page, 'screen-radar')).toBeVisible();
  await go(page, 'people');
  await tap(page, 'person-row-Maya');
  await expect(id(page, 'screen-person')).toBeVisible();

  // ---- The chat: decode a message, then the double-text guard ----
  await tap(page, 'qa-conversation');
  await expect(id(page, 'screen-conversation')).toBeVisible();
  await longPress(page, txt(page, /^C’est littéralement le plan/));
  await tap(page, 'chat-decode');
  await expect(id(page, 'screen-decode')).toBeVisible();
  await expect(id(page, 'decode-message')).toHaveValue(/C’est littéralement le plan/);
  await tap(page, 'nav-back');
  await expect(id(page, 'screen-conversation')).toBeVisible();
  // Their message is the last one: nothing to hold back.
  await expect(id(page, 'double-text-guard')).toHaveCount(0);
  // After Maya's message, the composer is on Maya's side: switch to the user's.
  await expect(id(page, 'composer-who')).toHaveAttribute('aria-label', /Maya$/);
  await tap(page, 'composer-who');
  await id(page, 'composer-input').fill('Je suis libre jeudi !');
  await tap(page, 'composer-send');
  await expect(txt(page, 'Je suis libre jeudi !')).toBeVisible();
  // The composer turns to Maya's answer: no warning while logging it.
  await expect(id(page, 'composer-who')).toHaveAttribute('aria-label', /Maya$/);
  await expect(id(page, 'double-text-guard')).toHaveCount(0);
  // Another one from the user, while theirs waits for an answer: a word first.
  await tap(page, 'composer-who');
  await expect(id(page, 'double-text-guard')).toBeVisible();
  await expect(txt(page, 'Attends encore un peu')).toBeVisible();
  await shot(page, info, 'double-text');
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // ---- The writer offers a light nudge instead ----
  await tap(page, 'qa-reply');
  await expect(id(page, 'screen-reply')).toBeVisible();
  await expect(id(page, 'reply-double-text')).toBeVisible();
  await tap(page, 'reply-switch-nudge');
  await expect(id(page, 'reply-double-text')).toHaveCount(0);
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // ---- The tools ----
  await go(page, 'radar');
  await tap(page, 'radar-tool-decode');
  await expect(id(page, 'screen-decode')).toBeVisible();
  await tap(page, 'decode-person-none');
  await expect(id(page, 'decode-use-last')).toHaveCount(0);
  await tap(page, 'nav-back');
  await expect(id(page, 'screen-radar')).toBeVisible();

  // The practice chat is Gold: what unlocks it, then the chat once paid.
  await tap(page, 'radar-tool-practice');
  await expect(id(page, 'plan-gate-practice')).toBeVisible();
  await shot(page, info, 'practice-gate');
  await setPlan('membre@fil.test', 'gold');
  await page.reload();
  await expect(id(page, 'practice-start')).toBeVisible({ timeout: 30_000 });
  await tap(page, 'practice-persona-sarcastic');
  await txt(page, 'Obtenir un date').click();
  await tap(page, 'practice-start');
  await expect(id(page, 'screen-practice')).toBeVisible();
  await expect(txt(page, 'Alex')).toBeVisible();
  await id(page, 'practice-input').fill('Ta photo au ski m’a fait rire');
  await tap(page, 'practice-send');
  await expect(txt(page, /sacrée journée/)).toBeVisible({ timeout: 20_000 });
  await expect(txt(page, 'Fil : 6/10')).toBeVisible();
  // Enter sends, like in the chat.
  await id(page, 'practice-input').fill('Un verre samedi ?');
  if (await touchOnly(page)) await tap(page, 'practice-send');
  else await id(page, 'practice-input').press('Enter');
  await expect(id(page, 'practice-result')).toBeVisible({ timeout: 20_000 });
  await expect(txt(page, 'Bien joué !')).toBeVisible();
  await shot(page, info, 'practice');
  await expectNoHorizontalOverflow(page);
  await tap(page, 'practice-restart');
  await expect(id(page, 'screen-practice-setup')).toBeVisible();
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await expect(id(page, 'screen-radar')).toBeVisible();

  // ---- On Gold: the compatibility report, what matters to the user kept for next time ----
  await tap(page, 'rank-Maya');
  await expect(id(page, 'screen-person-radar')).toBeVisible();
  await id(page, 'radar-compat').scrollIntoViewIfNeeded();
  await tap(page, 'radar-compat');
  await expect(id(page, 'screen-compatibility')).toBeVisible();
  await id(page, 'compat-about-me').fill('Je cherche du sérieux');
  await tap(page, 'compat-run');
  await expect(id(page, 'compat-result')).toBeVisible({ timeout: 20_000 });
  await expect(txt(page, 'Même humour, des week-ends différents')).toBeVisible();
  await expect(id(page, 'compat-frictions')).toBeVisible();
  await expect(txt(page, 'À demander à Maya')).toBeVisible();
  await tap(page, 'compat-question-0');
  await expect(txt(page, /Copié/)).toBeVisible();
  await shot(page, info, 'compatibility');
  await expectNoHorizontalOverflow(page);
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await expect(id(page, 'screen-person-radar')).toBeVisible();
  await tap(page, 'radar-compat');
  await expect(id(page, 'compat-about-me')).toHaveValue('Je cherche du sérieux');
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await expect(id(page, 'screen-radar')).toBeVisible();

  // ---- Ranking photos is VIP: on Gold, what unlocks it; on VIP, the ranking ----
  await go(page, 'fil');
  await tap(page, 'tool-photos');
  await expect(id(page, 'screen-photos')).toBeVisible();
  await expect(id(page, 'plan-gate-photoRank')).toBeVisible();
  await expect(txt(page, 'Réservé à VIP')).toBeVisible();
  await setPlan('membre@fil.test', 'vip');
  await page.reload();
  await expect(id(page, 'photos-run')).toBeVisible({ timeout: 30_000 });
  const chooser = page.waitForEvent('filechooser');
  await tap(page, 'pick-screenshots');
  await (await chooser).setFiles([path.resolve('.maestro/media/profile.png'), path.resolve('.maestro/media/conversation.png')]);
  await expect(txt(page, 'Retirer la capture 2')).toBeVisible({ timeout: 20_000 });
  await tap(page, 'photos-run');
  await expect(id(page, 'photos-result')).toBeVisible({ timeout: 20_000 });
  await expect(id(page, 'photos-rank-1')).toContainText('En premier');
  await expect(id(page, 'photos-missing')).toBeVisible();
  await shot(page, info, 'photos');
  await expectNoHorizontalOverflow(page);
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await go(page, 'radar');
  await expect(id(page, 'screen-radar')).toBeVisible();

  // ---- The month in review: the example doesn't count ----
  await tap(page, 'radar-tool-wrapped');
  await expect(id(page, 'wrapped-empty')).toBeVisible();
  await expect(id(page, 'wrapped-share')).toHaveCount(0);
  await tap(page, 'nav-back');
  await closeCelebration(page);

  // Someone real, with a few messages: the month fills in, and Lou joins the ranking.
  await go(page, 'people');
  await tap(page, 'people-add');
  await id(page, 'person-name').fill('Lou');
  await tap(page, 'person-submit');
  await expect(id(page, 'screen-person')).toBeVisible();
  await closeCelebration(page);
  await tap(page, 'qa-conversation');
  await expect(id(page, 'screen-conversation')).toBeVisible();
  // An empty chat starts on their side: the user's first line, then the composer turns to Lou's answer.
  if (!/Moi$/.test((await id(page, 'composer-who').getAttribute('aria-label')) ?? '')) await tap(page, 'composer-who');
  await expect(id(page, 'composer-who')).toHaveAttribute('aria-label', /Moi$/);
  for (const line of ['Salut Lou ! Ton profil m’a fait sourire 😄', 'Haha merci ! Et toi, tu fais quoi ce week-end ?']) {
    await id(page, 'composer-input').fill(line);
    await tap(page, 'composer-send');
    await expect(txt(page, line)).toBeVisible();
  }
  await expect(id(page, 'composer-who')).toHaveAttribute('aria-label', /Moi$/);
  await tap(page, 'nav-back');
  await closeCelebration(page);
  await go(page, 'radar');
  await expect(id(page, 'rank-Lou')).toBeVisible();
  // The example steps aside once someone real is there.
  await expect(id(page, 'rank-Maya')).toHaveCount(0);

  // ---- The month in review, shared without a name ----
  await tap(page, 'radar-tool-wrapped');
  await expect(id(page, 'wrapped-card')).toBeVisible();
  await shot(page, info, 'wrapped');
  await expectNoHorizontalOverflow(page);
  // Today's first message (to Lou) earns a "Bien joué !" that may land on this page just
  // as Share is tapped (it takes the tap): a person closes it and taps Share again.
  const touch = await touchOnly(page);
  const shared = () => page.evaluate(() => (window as unknown as { __shared?: string }).__shared ?? '');
  await expect(async () => {
    await closeCelebration(page);
    await tap(page, 'wrapped-share');
    if (touch) await expect.poll(shared, { timeout: 3000 }).toMatch(/^Mon mois dating/);
    else await expect(id(page, 'choice-copy')).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 30_000 });
  if (touch) {
    expect(await page.evaluate(() => (window as unknown as { __shared?: string }).__shared ?? '')).not.toMatch(/Maya|Lou/);
  } else {
    await tap(page, 'choice-copy');
    await expect(txt(page, 'Copié : colle-le dans ta messagerie')).toBeVisible();
    const copied = await clipboard(page);
    if (copied !== null) {
      expect(copied).toMatch(/^Mon mois dating/);
      expect(copied).not.toMatch(/Maya|Lou/);
    }
  }
  // Sharing may earn a "Bien joué !": closed before going on.
  await closeCelebration(page);
  await expect(id(page, 'wrapped-sent')).toHaveAccessibleName('1 message envoyé');
  // Months go back as far as there's something; the newest has no "next".
  const thisMonth = await id(page, 'wrapped-month').innerText();
  await expect(id(page, 'wrapped-next')).toBeDisabled();
  if (await id(page, 'wrapped-prev').isEnabled()) {
    await tap(page, 'wrapped-prev');
    await expect(id(page, 'wrapped-month')).not.toHaveText(thisMonth);
    await tap(page, 'wrapped-next');
  }
  await expect(id(page, 'wrapped-month')).toHaveText(thisMonth);
  await expect(id(page, 'wrapped-card')).toBeVisible();
  await tap(page, 'nav-back');
  await expect(id(page, 'screen-radar')).toBeVisible();

  // ---- The dates, under the Radar ----
  await tap(page, 'radar-dates');
  await expect(id(page, 'screen-dates')).toBeVisible();
  if (!isPhone(page)) await expect(id(page, 'side-radar')).toHaveAttribute('aria-current', 'page');
  await tap(page, 'nav-back');
  await expect(id(page, 'screen-radar')).toBeVisible();

  // ---- Opened by its address, like a link ----
  await page.goto('/wrapped');
  await expect(id(page, 'screen-wrapped')).toBeVisible({ timeout: 30_000 });
  await tap(page, 'nav-back');
  await expect(id(page, 'screen-radar')).toBeVisible();
  expectNoErrors(errors);
});
