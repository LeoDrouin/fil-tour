/**
 * Every page of Fil on a large screen, for a look (screenshots only; the
 * flows that press every button are the numbered specs). Run with
 * LOOK=1 npx playwright test 00-look --project=chrome
 */
import { test } from './fixtures';
import { id, onboard, resetMock, shot, signIn } from './helpers';

test.skip(!process.env.LOOK, 'screenshots only: LOOK=1');

const ROUTES = [
  '/',
  '/people',
  '/fil',
  '/radar',
  '/dates',
  '/you',
  '/person/ID',
  '/person/ID/conversation',
  '/person/ID/signals',
  '/person/ID/timeline',
  '/person/ID/memories',
  '/person/ID/radar',
  '/person/ID/edit',
  '/person/new',
  '/import?mode=screenshot',
  '/import?mode=paste',
  '/reply',
  '/openers',
  '/profile-review',
  '/ask',
  '/date/plan',
  '/brief',
  '/account',
  '/settings/style',
  '/settings/notifications',
  '/settings/privacy',
  '/plans',
  '/goals',
  '/badges',
  '/history',
  '/insights',
  '/pseudo',
  '/decode',
  '/practice',
  '/wrapped',
];

test('every page', async ({ page }, info) => {
  test.setTimeout(600_000);
  const width = Number(process.env.LOOK_W ?? 1440);
  const height = Number(process.env.LOOK_H ?? 900);
  if (page.viewportSize()) await page.setViewportSize({ width, height });
  await resetMock();
  await signIn(page, 'member');
  await onboard(page, 'example');
  const personId = page.url().split('/person/')[1]?.split(/[/?#]/)[0] ?? '';
  for (const r of ROUTES) {
    await page.goto(r.replace('ID', personId), { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2200);
    await shot(page, info, r.replace(/[/?=]+/g, '_').replace('ID', 'p') || 'root');
  }
  void id;
});
