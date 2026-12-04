/**
 * Fil's web app in the REAL Safari of an iPhone simulator, driven by Appium
 * (XCUITest): taps are native taps, text is typed on the iPhone's keyboard,
 * long presses are a finger held down; Safari's own bars, keyboard, back,
 * rotation, background and "Add to Home Screen" are the real ones.
 *
 * What the Playwright "iphone" profile can't show (it imitates an iPhone in
 * WebKit on a computer): every page is checked for errors, nothing sticking
 * out sideways, nothing hidden under Safari's bar, the keyboard or the notch.
 *
 * Run by .github/workflows/ios-safari.yml (Appium on :4723, the production
 * web build on :8098, the stand-in server on :8787). Prints [Passed] / [Failed]
 * per section; screenshots in out/safari/.
 */
import fs from 'node:fs';
import path from 'node:path';
// Installed on the GitHub Mac only (npm install --no-save webdriverio, see .github/workflows/ios-safari.yml).
// eslint-disable-next-line import/no-unresolved
import { remote } from 'webdriverio';

const BASE = 'http://localhost:8098';
const MOCK = 'http://localhost:8787';
const OUT = path.resolve('out/safari');
fs.mkdirSync(OUT, { recursive: true });

const failures = [];
let n = 0;
const log = (...a) => console.log(...a);

const driver = await remote({
  hostname: '127.0.0.1',
  port: 4723,
  path: '/',
  logLevel: 'warn',
  connectionRetryTimeout: 900_000,
  capabilities: {
    platformName: 'iOS',
    browserName: 'Safari',
    'appium:automationName': 'XCUITest',
    'appium:udid': process.env.UDID,
    'appium:platformVersion': process.env.IOS_VERSION,
    'appium:deviceName': process.env.DEVICE_NAME ?? 'iPhone 16',
    // Clicks on web elements become native taps at their place on the screen (a finger, not a script).
    'appium:nativeWebTap': true,
    'appium:showSafariConsoleLog': true,
    'appium:safariInitialUrl': `${BASE}/`,
    'appium:newCommandTimeout': 1200,
    'appium:wdaLaunchTimeout': 900_000,
    'appium:wdaConnectionTimeout': 900_000,
    'appium:webviewConnectTimeout': 120_000,
    'appium:safariIgnoreFraudWarning': true,
    'appium:autoAcceptAlerts': false,
  },
});

/* ------------------------------------------------------------ helpers */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let WEB = await driver.getAppiumContext();

async function native(fn) {
  await driver.switchAppiumContext('NATIVE_APP');
  try {
    return await fn();
  } finally {
    await toWeb();
  }
}
async function toWeb() {
  const contexts = await driver.getAppiumContexts();
  const names = contexts.map((c) => (typeof c === 'string' ? c : c.id));
  if (!names.includes(WEB)) WEB = names.filter((c) => c !== 'NATIVE_APP').pop();
  // Safari left (the Home Screen app open): nothing to go back to.
  if (WEB) await driver.switchAppiumContext(WEB);
}

/** The visible element with this data-testid (pages left behind stay in the page, hidden), or null. */
const FIND = (sel) => {
  const all = [...document.querySelectorAll(sel)];
  return (
    all.find((e) => {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      for (let x = e; x; x = x.parentElement) {
        const cs = getComputedStyle(x);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      }
      return true;
    }) ?? null
  );
};
const sel = (testId) => `[data-testid="${testId}"]`;

async function find(testId, timeout = 20_000) {
  const end = Date.now() + timeout;
  for (;;) {
    const ref = await driver.execute(FIND, sel(testId));
    if (ref) return driver.$(ref);
    if (Date.now() > end) throw new Error(`not visible: ${testId}`);
    await sleep(400);
  }
}
async function visible(testId, timeout = 1500) {
  try {
    await find(testId, timeout);
    return true;
  } catch {
    return false;
  }
}
/** A visible element by its text or accessible name. */
async function byText(re, timeout = 20_000) {
  const end = Date.now() + timeout;
  const src = re instanceof RegExp ? re.source : `^${re.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
  for (;;) {
    const ref = await driver.execute((s) => {
      const r = new RegExp(s);
      const shown = (e) => {
        const b = e.getBoundingClientRect();
        if (!b.width || !b.height) return false;
        for (let x = e; x; x = x.parentElement) {
          const cs = getComputedStyle(x);
          if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        }
        return true;
      };
      const els = [...document.querySelectorAll('body *')];
      return (
        els.find((e) => shown(e) && ((e.getAttribute('aria-label') && r.test(e.getAttribute('aria-label').trim())) || ([...e.childNodes].some((c) => c.nodeType === 3) && r.test(e.textContent.trim())))) ?? null
      );
    }, src);
    if (ref) return driver.$(ref);
    if (Date.now() > end) throw new Error(`text not visible: ${re}`);
    await sleep(400);
  }
}

async function center(el) {
  await driver.execute((e) => e.scrollIntoView({ block: 'center', inline: 'center' }), el);
  await sleep(250);
}
/** A finger's tap on the element. */
async function tap(testIdOrEl) {
  const el = typeof testIdOrEl === 'string' ? await find(testIdOrEl) : testIdOrEl;
  await center(el);
  await el.click();
  await sleep(450);
}
async function tapText(re) {
  await tap(await byText(re));
}

/** Where a web element is on the screen, in the iPhone's points (Safari shows the page 1 CSS px = 1 pt). */
async function screenPoint(el) {
  await center(el);
  const r = await driver.execute((e) => {
    const b = e.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2, top: b.top, left: b.left };
  }, el);
  // The iPhone shows the element under the same name (its label): its place on the screen.
  const frame = await nativeFrame(el);
  if (frame) {
    pageOffset = { x: frame.x - r.left, y: frame.y - r.top };
    return { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
  }
  // Otherwise where the page was last found on the screen (Safari's top bar above it).
  if (pageOffset) return { x: pageOffset.x + r.x, y: pageOffset.y + r.y };
  const wv = await native(async () => (await driver.$('-ios class chain:**/XCUIElementTypeWebView')).getLocation());
  return { x: wv.x + r.x, y: wv.y + r.y };
}
/** Where the page's top-left corner is on the screen, learnt from an element found on both sides. */
let pageOffset = null;

/** The iPhone's own element for a web element, found by its name (aria-label, or its text). */
async function nativeFrame(el, types = null) {
  const label = await driver.execute((e) => (e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.innerText || '').trim().split('\n')[0].slice(0, 80), el);
  if (!label) return null;
  const q = label.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const kind = types ? ` AND type IN {${types.map((t) => `"${t}"`).join(',')}}` : '';
  return native(async () => {
    for (const pred of [`label == "${q}"${kind}`, `label BEGINSWITH "${q}"${kind}`, `value == "${q}"${kind}`]) {
      for (const c of await driver.$$(`-ios predicate string:${pred}`)) {
        const { x, y } = await c.getLocation();
        const { width, height } = await c.getSize();
        if (width > 0 && height > 0 && (await c.isDisplayed().catch(() => true))) return { x, y, width, height, element: c };
      }
    }
    return null;
  });
}
/** A finger held down on the element. */
async function longPress(el) {
  const p = await screenPoint(el);
  await native(() => driver.execute('mobile: touchAndHold', { x: p.x, y: p.y, duration: 1.0 }));
  await sleep(600);
}

/**
 * Types on the iPhone's keyboard into the field (tapped first, like a person).
 * Checks the keyboard came up and doesn't hide the field.
 */
async function type(testId, text, { submit = false } = {}) {
  await tap(testId);
  await keyboardCheck(testId);
  await keys(testId, text + (submit ? '\n' : ''));
  await sleep(400);
}
/**
 * Keys typed on the iPhone's keyboard into the field ("\n" = the Return key): the
 * iPhone's own text field for that web field (found at the same place on the screen).
 */
async function keys(testId, text) {
  const FIELDS = ['XCUIElementTypeTextField', 'XCUIElementTypeSecureTextField', 'XCUIElementTypeTextView'];
  const frame = await nativeFrame(await find(testId), FIELDS);
  if (!frame) throw new Error(`no iPhone text field for ${testId}`);
  await native(() => frame.element.addValue(text));
}
async function keyboardUp() {
  return native(async () => {
    const kb = await driver.$('-ios class chain:**/XCUIElementTypeKeyboard');
    return (await kb.isExisting()) && (await kb.isDisplayed());
  });
}
/** The field the user types in stays in sight above the keyboard (and so does the send button, if any). */
async function keyboardCheck(testId, alsoVisible = []) {
  const end = Date.now() + 6000;
  while (!(await keyboardUp())) {
    if (Date.now() > end) throw new Error(`keyboard didn't come up for ${testId}`);
    await sleep(300);
  }
  await sleep(700);
  for (const id of [testId, ...alsoVisible]) {
    const el = await find(id);
    // On the screen itself: the iPhone's own element for it, above the keyboard and below the top.
    const frame = await nativeFrame(el);
    const kb = await native(async () => {
      const k = await driver.$('-ios class chain:**/XCUIElementTypeKeyboard');
      if (!(await k.isExisting())) return null;
      const box = { ...(await k.getLocation()), ...(await k.getSize()) };
      // The bar above the keys (arrows, "OK", 44 pt) hides the page too. (Its own button's
      // place is reported wrongly once the phone is sideways: the keyboard's is right.)
      box.y -= 44;
      return box;
    });
    // (Sideways, the iPhone reports the keyboard's place in the upright screen's terms: the page's own measures then.)
    const sideways = await native(async () => {
      const { width, height } = await driver.getWindowSize();
      return width > height;
    });
    if (frame && kb && !sideways) {
      if (frame.y + frame.height > kb.y + 1 || frame.y < 0) throw new Error(`${id} hidden by the keyboard: field ${Math.round(frame.y)}..${Math.round(frame.y + frame.height)}, keyboard from ${Math.round(kb.y)}`);
      continue;
    }
    // No name to find it by: the page's own measures (Safari gives an element's place
    // either from the visible part or from the whole page: either must fit).
    const r = await driver.execute((e) => {
      const b = e.getBoundingClientRect();
      const v = window.visualViewport;
      return { top: b.top, bottom: b.bottom, vTop: v.offsetTop, vH: v.height, keyboard: document.documentElement.dataset.filKeyboard ?? '', body: document.body.getAttribute('style') ?? '' };
    }, el);
    const inVisible = r.top >= -1 && r.bottom <= r.vH + 1;
    const inPage = r.top >= r.vTop - 1 && r.bottom <= r.vTop + r.vH + 1;
    if (!inVisible && !inPage) throw new Error(`${id} hidden by the keyboard: ${JSON.stringify(r)}`);
  }
}
async function hideKeyboard() {
  if (!(await keyboardUp())) return;
  // Safari's keyboard has a "Done"/"OK" key above it; otherwise tap the page's empty top.
  await native(async () => {
    const done = await driver.$('-ios predicate string:type == "XCUIElementTypeButton" AND (label == "Done" OR label == "OK" OR label == "Terminé")');
    if (await done.isExisting()) await done.click();
    else await driver.execute('mobile: hideKeyboard', {});
  });
  await sleep(400);
}

async function shot(name) {
  n++;
  await driver.saveScreenshot(path.join(OUT, `${String(n).padStart(3, '0')}-${name}.png`));
}

/** Errors Safari's console showed since the last check. */
async function consoleErrors() {
  try {
    const logs = await driver.getLogs('safariConsole');
    return logs
      .filter((l) => /error|severe/i.test(String(l.level ?? l.type ?? '')))
      .map((l) => String(l.message ?? l.text ?? JSON.stringify(l)))
      // Requests the app expects to fail (refused sign-ins, offline).
      .filter((m) => !/Failed to load resource|status of 4\d\d|Load failed|access control checks/.test(m));
  } catch {
    return [];
  }
}

/** Every page: no error, nothing sticking out sideways, the tab bar (if any) above Safari's bar. */
async function pageCheck(name) {
  await sleep(600);
  await systemPrompts();
  for (let i = 0; i < 3 && (await visible('celebration-continue', 600)); i++) await tap('celebration-continue');
  if (await visible('screen-tab-elsewhere', 300)) {
    await shot(name);
    throw new Error(`${name}: "Fil est ouvert dans un autre onglet" (one tab only)`);
  }
  const r = await driver.execute(() => {
    const doc = document.documentElement;
    const tab = [...document.querySelectorAll('[data-testid^="tab-"]')].find((e) => e.getBoundingClientRect().height > 0);
    const tb = tab?.getBoundingClientRect();
    // Something visible wider than the screen.
    const wide = [...document.querySelectorAll('body *')]
      .filter((e) => {
        const b = e.getBoundingClientRect();
        return b.width > 0 && b.height > 0 && (b.right > innerWidth + 1 || b.left < -1) && getComputedStyle(e).position !== 'fixed';
      })
      .filter((e) => {
        // Inside a sideways scroller is fine (chips, carousels).
        for (let x = e.parentElement; x; x = x.parentElement) {
          const ox = getComputedStyle(x).overflowX;
          if (ox === 'auto' || ox === 'scroll' || ox === 'hidden') return false;
        }
        return true;
      })
      .slice(0, 3)
      .map((e) => `${e.tagName}.${e.getAttribute('data-testid') ?? ''} ${Math.round(e.getBoundingClientRect().right)}`);
    return { over: doc.scrollWidth - doc.clientWidth, innerHeight, tabBottom: tb ? tb.bottom : null, wide };
  });
  const problems = [];
  if (r.over > 1) problems.push(`sticks out sideways by ${r.over}px (${r.wide.join(', ')})`);
  if (r.tabBottom !== null && r.tabBottom > r.innerHeight + 1) problems.push(`tab bar under Safari's bar (${r.tabBottom} > ${r.innerHeight})`);
  const errors = await consoleErrors();
  if (errors.length) problems.push(`console: ${errors.join(' | ').slice(0, 600)}`);
  await shot(name);
  if (problems.length) throw new Error(`${name}: ${problems.join('; ')}`);
}

/**
 * The iPhone's own questions over Safari ("Save this password?" after signing up): answered
 * like a person who doesn't want to deal with it now.
 */
async function systemPrompts() {
  await native(async () => {
    for (const label of ['Plus tard', 'Not Now', 'Pas maintenant', 'Jamais pour ce site web']) {
      const b = await driver.$(`-ios predicate string:type == "XCUIElementTypeButton" AND label == "${label}"`);
      if (await b.isExisting()) {
        await b.click();
        await sleep(700);
        return;
      }
    }
  }).catch(() => undefined);
}

async function section(name, fn) {
  try {
    await systemPrompts();
    await fn();
    log(`[Passed] ${name}`);
  } catch (e) {
    log(`[Failed] ${name}: ${String(e?.message ?? e).split('\n')[0]}`);
    failures.push(name);
    // What the page was doing (an empty page: still loading, Fil not started, or stuck).
    try {
      await toWeb();
      const state = await driver.execute(() => ({
        url: location.href,
        ready: document.readyState,
        root: document.getElementById('root')?.innerHTML.length ?? -1,
        screens: [...document.querySelectorAll('[data-testid^="screen-"]')].map((x) => x.getAttribute('data-testid')).join(','),
        body: document.body.getAttribute('style') ?? '',
        locks: typeof navigator.locks,
        boot: document.documentElement.dataset.filBoot ?? '',
        storage: document.documentElement.dataset.filStorage ?? '',
      }));
      log(`  page: ${JSON.stringify(state)}`);
      const held = await driver.executeAsync((done) => {
        if (!navigator.locks) return done('no locks');
        navigator.locks.query().then((q) => done(JSON.stringify(q)), (err) => done(String(err)));
        setTimeout(() => done('query timed out'), 3000);
      });
      log(`  locks: ${held}`);
      // Fil shows nothing until its fonts are in and its data is read (IndexedDB): which one waits?
      const gates = await driver.executeAsync((done) => {
        const out = { fonts: document.fonts?.status ?? 'n/a', idb: 'pending' };
        const timer = setTimeout(() => done(out), 4000);
        try {
          const req = indexedDB.open('fil');
          req.onsuccess = () => {
            out.idb = 'opened';
            // A plain read: does it come back, or is something holding the store?
            try {
              const tx = req.result.transaction('kv', 'readonly');
              tx.objectStore('kv').count();
              out.read = 'pending';
              tx.oncomplete = () => {
                out.read = 'done';
                req.result.close();
                clearTimeout(timer);
                done(out);
              };
              tx.onerror = () => {
                out.read = `error ${tx.error}`;
                clearTimeout(timer);
                done(out);
              };
            } catch (err) {
              out.read = `threw ${err}`;
              clearTimeout(timer);
              done(out);
            }
          };
          req.onerror = () => {
            out.idb = `error ${req.error}`;
            clearTimeout(timer);
            done(out);
          };
          req.onblocked = () => (out.idb = 'blocked');
        } catch (err) {
          out.idb = `threw ${err}`;
          clearTimeout(timer);
          done(out);
        }
      });
      log(`  gates: ${JSON.stringify(gates)}`);
      const errs = await consoleErrors();
      if (errs.length) log(`  console: ${errs.join(' | ').slice(0, 800)}`);
    } catch (err) {
      log(`  (page state unavailable: ${String(err?.message ?? err).split('\n')[0]})`);
    }
    const file = `FAILED-${name.replace(/\W+/g, '_')}`;
    // A system sheet left open (photo picker, share menu) would hide everything after: closed.
    await driver
      .switchAppiumContext('NATIVE_APP')
      .then(async () => {
        const cancel = await driver.$('-ios predicate string:type == "XCUIElementTypeButton" AND (label == "Annuler" OR label == "Cancel" OR label == "Fermer" OR label == "Close")');
        if (await cancel.isExisting()) await cancel.click();
      })
      .catch(() => undefined);
    await driver.saveScreenshot(path.join(OUT, `${String(++n).padStart(3, '0')}-${file}.png`)).catch(() => undefined);
    // What the iPhone shows, element by element (Safari's bars, menus): to see what to tap.
    await driver
      .switchAppiumContext('NATIVE_APP')
      .then(async () => fs.writeFileSync(path.join(OUT, `${file}.xml`), await driver.getPageSource()))
      .catch(() => undefined);
    await toWeb().catch(() => undefined);
  }
}

async function mock(pathname, body) {
  const res = await fetch(`${MOCK}${pathname}`, { method: 'POST', body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error(`mock ${pathname}: ${res.status}`);
}

async function go(route) {
  await driver.url(`${BASE}${route}`);
  await sleep(1800);
}

/** To a main section with the tab bar, backing out of pages opened on top first. */
async function goTab(name) {
  for (let i = 0; i < 6 && !(await visible(`tab-${name}`, 800)); i++) {
    if (await visible('nav-back', 800)) await tap('nav-back');
    else break;
  }
  await tap(`tab-${name}`);
}

/* ------------------------------------------------------------ the tour */

await mock('/__mock/reset');
let personUrl = '';
let email = 'leo.safari@fil.test';

/** Signed in, past onboarding, on Maya's page: when sign-up failed, with the stand-in member account. */
async function ensureIn() {
  if (personUrl) return;
  await driver.url(`${BASE}/`);
  await sleep(2500);
  if (await visible('screen-welcome', 3000)) await tap('welcome-have-account');
  if (await visible('screen-login', 3000)) {
    if (await visible('account-username', 1500)) await tap('account-switch');
    email = 'membre@fil.test';
    await type('account-email', email);
    await type('account-password', 'fil-membre-2026', { submit: true });
  }
  if (await visible('screen-onboarding', 30_000)) {
    for (let i = 0; i < 5; i++) await tap('onb-next');
    await tap('onb-notif-skip');
    await tap('onb-example');
  } else {
    await go('/people');
    await tap('person-row-Maya').catch(async () => {
      await go('/');
      await tapText('Découvrir avec un exemple');
    });
  }
  await find('screen-person', 30_000);
  for (let i = 0; i < 3 && (await visible('celebration-continue', 1500)); i++) await tap('celebration-continue');
  personUrl = await driver.getUrl();
}

await section('01 welcome and sign-up with the keyboard', async () => {
  await driver.url(`${BASE}/`);
  await find('screen-welcome', 60_000);
  await pageCheck('welcome');
  await tap('welcome-next');
  await tap('welcome-next');
  await tap('welcome-next');
  await pageCheck('welcome-last');
  await tap('welcome-start');
  await find('screen-login');
  await pageCheck('signup');
  await type('account-username', 'Leo');
  await type('account-email', 'leo.safari@fil.test');
  await shot('signup-keyboard');
  // Return on the last field signs up (the keyboard's "go" key).
  await type('account-password', 'un-mot-de-passe-solide', { submit: true });
  await sleep(1500);
  // Safari offers to save the password (a sign it sees a real sign-up form): "Later".
  await shot('save-password-offer');
  await systemPrompts();
  await find('screen-onboarding', 30_000);
});

await section('02 onboarding', async () => {
  await pageCheck('onboarding');
  for (let i = 0; i < 5; i++) await tap('onb-next');
  await pageCheck('onboarding-notifications');
  // In a Safari tab there are no notifications (only from the Home Screen): Fil skips that step.
  if (await visible('onb-notif-skip', 1500)) await tap('onb-notif-skip');
  await pageCheck('onboarding-ready');
  await tap('onb-example');
  await find('screen-person', 30_000);
  for (let i = 0; i < 3 && (await visible('celebration-continue', 1500)); i++) await tap('celebration-continue');
  personUrl = await driver.getUrl();
  await pageCheck('person');
});

await section('03 conversation: typing, sending, long press', async () => {
  await ensureIn();
  if (!(await visible('screen-person', 1500))) await driver.url(personUrl);
  await tap('qa-conversation');
  await find('screen-conversation');
  await pageCheck('conversation');
  await tap('composer-input');
  await keyboardCheck('composer-input', ['composer-send']);
  await keys('composer-input', 'On se voit samedi ?');
  await shot('conversation-keyboard');
  await tap('composer-send');
  await byText('On se voit samedi ?');
  await hideKeyboard();
  // A finger held on a message: Fil's menu, not Safari's (no text selection, no "Copy" bubble).
  await longPress(await byText('On se voit samedi ?'));
  await shot('conversation-long-press');
  const safariMenu = await native(async () => (await driver.$('-ios predicate string:type == "XCUIElementTypeMenuItem"')).isExisting());
  if (safariMenu) throw new Error("Safari's own menu (Copy / Look Up) came up on a long press");
  const dialog = await driver.execute(() => !!document.querySelector('[aria-modal="true"]'));
  if (!dialog) throw new Error("Fil's menu didn't open on a long press");
  const selected = await driver.execute(() => String(getSelection() ?? ''));
  if (selected) throw new Error(`text got selected: "${selected}"`);
  await tapText('Copier');
  await sleep(500);
});

await section('04 the five tabs', async () => {
  for (const t of ['home', 'people', 'fil', 'radar', 'you']) {
    await goTab(t);
    await find(`screen-${t === 'home' ? 'home' : t}`);
    await pageCheck(`tab-${t}`);
    // The dates live under the Radar: its "Tes dates" card, and back.
    if (t === 'radar') {
      await tap('radar-dates');
      await find('screen-dates');
      await pageCheck('dates');
      await tap('nav-back');
      await find('screen-radar');
    }
  }
});

await section('05 scrolling: the tab bar stays above Safari\'s bar', async () => {
  await goTab('fil');
  for (let i = 0; i < 2; i++) {
    const p = await native(async () => {
      const { width, height } = await driver.getWindowSize();
      return { width, height };
    });
    await native(() => driver.execute('mobile: dragFromToForDuration', { fromX: p.width / 2, fromY: p.height * 0.7, toX: p.width / 2, toY: p.height * 0.25, duration: 0.3 }));
    await sleep(800);
  }
  await pageCheck('fil-scrolled');
  await native(async () => {
    const { width, height } = await driver.getWindowSize();
    await driver.execute('mobile: dragFromToForDuration', { fromX: width / 2, fromY: height * 0.3, toX: width / 2, toY: height * 0.8, duration: 0.3 });
  });
  await sleep(800);
});

await section('06 long press on a person', async () => {
  // A person's row has no menu of its own (as in the apps): a finger held on it opens her
  // page, and Safari neither selects its text nor shows its "Copy / Look Up" bubble.
  await goTab('people');
  await longPress(await find('person-row-Maya'));
  await shot('people-long-press');
  const safariMenu = await native(async () => (await driver.$('-ios predicate string:type == "XCUIElementTypeMenuItem" OR label == "Copier" OR label == "Copy" OR label CONTAINS[c] "nouvel onglet" OR label CONTAINS[c] "Open in New Tab"')).isExisting());
  if (safariMenu) throw new Error("Safari's own menu came up on a long press");
  const selected = await driver.execute(() => String(getSelection() ?? ''));
  if (selected) throw new Error(`text got selected: "${selected}"`);
  await find('screen-person');
});

await section('07 reply with the keyboard', async () => {
  await go('/reply');
  await find('screen-reply');
  await pageCheck('reply');
  if (await visible('reply-their-message', 2000)) {
    await type('reply-their-message', 'Tu fais quoi ce week-end ?');
    await hideKeyboard();
  }
  await tap('reply-generate');
  await sleep(4000);
  await pageCheck('reply-result');
});

await section('08 every page', async () => {
  const id = personUrl.split('/person/')[1]?.split(/[/?#]/)[0] ?? '';
  const routes = ['/', '/people', '/fil', '/radar', '/dates', '/you', `/person/${id}`, `/person/${id}/conversation`, `/person/${id}/radar`, `/person/${id}/friendzone`, `/person/${id}/compatibility`, `/person/${id}/signals`, `/person/${id}/timeline`, `/person/${id}/memories`, `/person/${id}/edit`, '/person/new', '/import?mode=screenshot', '/import?mode=paste', '/reply', '/openers', '/profile-review', '/photos', '/ask', '/date/plan', '/brief', '/account', '/settings/style', '/settings/notifications', '/settings/privacy', '/plans', '/goals', '/badges', '/history', '/insights', '/pseudo', '/decode', '/practice', '/wrapped'];
  const bad = [];
  for (const r of routes) {
    await go(r);
    for (let i = 0; i < 2 && (await visible('celebration-continue', 800)); i++) await tap('celebration-continue');
    try {
      await pageCheck(`page${r.replace(id, 'p').replace(/[/?=]+/g, '_')}`);
    } catch (e) {
      bad.push(e.message);
    }
  }
  if (bad.length) throw new Error(bad.join(' || '));
});

await section('09 forms: the keyboard never hides the field', async () => {
  await go('/person/new');
  await find('screen-new-person');
  await type('person-name', 'Inès');
  await shot('new-person-keyboard');
  await hideKeyboard();
  if (await visible('person-notes', 2000)) {
    await type('person-notes', 'Rencontrée à un concert');
    await shot('new-person-notes-keyboard');
    await hideKeyboard();
  }
  await tap('person-submit');
  await sleep(1500);
  await pageCheck('new-person-saved');
  await go('/import?mode=paste');
  await find('screen-import');
  // Writing opens on one message at a time: the big "paste it all" field is a tap away.
  if (!(await visible('paste-input', 2000)) && (await visible('turns-paste', 2000))) await tap('turns-paste');
  await type('paste-input', 'Maya: Coucou ! Moi: Salut, ça va ?');
  await shot('paste-keyboard');
  await hideKeyboard();
  await pageCheck('paste-typed');
});

await section('10 a screenshot from the photo library', async () => {
  await go('/import?mode=screenshot');
  await find('screen-import');
  await tap('pick-screenshots');
  await sleep(1500);
  await shot('photo-menu');
  await native(async () => {
    // Safari's menu for a file field: Photo Library / Take Photo / Choose File.
    const lib = await driver.$('-ios predicate string:label == "Photo Library" OR label == "Photothèque"');
    await lib.waitForExist({ timeout: 10_000 });
    await lib.click();
    await sleep(3000);
    await driver.saveScreenshot(path.join(OUT, `${String(++n).padStart(3, '0')}-photo-library.png`));
    // A photo of the library (not the "private access" note's icon above them).
    const photo = await driver.$('-ios predicate string:type == "XCUIElementTypeImage" AND label BEGINSWITH "Photo,"');
    await photo.waitForExist({ timeout: 15_000 });
    await photo.click();
    await sleep(1000);
    // Several screenshots may be picked: the picker's own "Add", in its top bar.
    const add = await driver.$('-ios class chain:**/XCUIElementTypeNavigationBar/**/XCUIElementTypeButton[`label == "Add" OR label == "Ajouter"`]');
    await add.waitForExist({ timeout: 10_000 });
    await add.click();
    // The picker can take a while to hand the photo over and close; still there: "Add" again.
    const picker = await driver.$('-ios predicate string:label BEGINSWITH "Rechercher dans votre photothèque" OR label BEGINSWITH "Search your library"');
    const closed = await picker.waitForExist({ timeout: 15_000, reverse: true }).then(() => true, () => false);
    if (!closed && (await add.isExisting())) await add.click();
  });
  // The picked screenshot is shown, and Fil can read it.
  const end = Date.now() + 30_000;
  while (await driver.execute(() => document.querySelector('[data-testid="import-analyze"]')?.getAttribute('aria-disabled') === 'true')) {
    if (Date.now() > end) throw new Error('the picked screenshot never showed up');
    await sleep(500);
  }
  await pageCheck('screenshot-picked');
});

await section('11 notifications in a Safari tab', async () => {
  await go('/settings/notifications');
  await find('screen-notifications');
  const has = await driver.execute(() => 'Notification' in window);
  await pageCheck('notifications-tab');
  // Safari on iPhone has notifications only for Fil added to the Home Screen: it says how.
  if (!has) {
    await tap('notif-master');
    await byText(/Sur l’écran d’accueil/);
    await pageCheck('notifications-how');
  }
});

await section('12 sync turned on, recovery code', async () => {
  await mock('/__mock/set', { email, plan: 'gold' });
  await go('/account');
  await find('screen-account');
  await sleep(1500);
  await tap('backup-create');
  await byText('Ton code de récupération');
  await pageCheck('recovery-code');
  await tapText('Copier le code');
  await tap('backup-code-saved');
  await sleep(1500);
  await pageCheck('sync-on');
});

await section('13 reload, Safari back, background', async () => {
  await driver.url(personUrl);
  await find('screen-person', 30_000);
  await driver.refresh();
  await find('screen-person', 30_000);
  await tap('qa-conversation');
  await find('screen-conversation');
  await driver.back();
  await find('screen-person');
  await driver.execute('mobile: backgroundApp', { seconds: 4 }).catch(async () => native(() => driver.execute('mobile: backgroundApp', { seconds: 4 })));
  await sleep(2500);
  await toWeb();
  await find('screen-person', 30_000);
  await pageCheck('after-background');
});

await section('14 sideways', async () => {
  await driver.setOrientation('LANDSCAPE');
  await sleep(2000);
  await pageCheck('landscape-person');
  await goTab('home');
  await pageCheck('landscape-home');
  await go(`${new URL(personUrl).pathname}/conversation`);
  await find('screen-conversation');
  await tap('composer-input');
  await keyboardCheck('composer-input', ['composer-send']);
  await shot('landscape-keyboard');
  await hideKeyboard();
  await driver.setOrientation('PORTRAIT');
  await sleep(2000);
  await pageCheck('portrait-again');
});

await section('15 added to the Home Screen, opened from there', async () => {
  await go('/');
  await native(async () => {
    // Safari's bar shrinks while scrolling: pulling the page down brings the full bar (and Share) back.
    const SHARE = '-ios predicate string:type == "XCUIElementTypeButton" AND (name == "ShareButton" OR label == "Share" OR label == "Partager")';
    let share = await driver.$(SHARE);
    if (!(await share.isExisting())) {
      const { width, height } = await driver.getWindowSize();
      await driver.execute('mobile: dragFromToForDuration', { fromX: width / 2, fromY: height * 0.35, toX: width / 2, toY: height * 0.6, duration: 0.3 });
      await sleep(1000);
      share = await driver.$(SHARE);
    }
    await share.waitForExist({ timeout: 10_000 });
    await share.click();
    await sleep(2000);
    let add = await driver.$('-ios predicate string:label CONTAINS[c] "Add to Home Screen" OR label CONTAINS[c] "écran d’accueil" OR label CONTAINS[c] "écran d\'accueil"');
    for (let i = 0; i < 4 && !(await add.isExisting()); i++) {
      const { width, height } = await driver.getWindowSize();
      await driver.execute('mobile: dragFromToForDuration', { fromX: width / 2, fromY: height * 0.85, toX: width / 2, toY: height * 0.45, duration: 0.3 });
      await sleep(800);
      add = await driver.$('-ios predicate string:label CONTAINS[c] "Add to Home Screen" OR label CONTAINS[c] "écran d’accueil" OR label CONTAINS[c] "écran d\'accueil"');
    }
    await driver.saveScreenshot(path.join(OUT, `${String(++n).padStart(3, '0')}-share-sheet.png`));
    await add.click();
    await sleep(2000);
    await driver.saveScreenshot(path.join(OUT, `${String(++n).padStart(3, '0')}-add-to-home.png`));
    const confirm = await driver.$('-ios class chain:**/XCUIElementTypeNavigationBar/**/XCUIElementTypeButton[`label == "Add" OR label == "Ajouter"`]');
    await confirm.waitForExist({ timeout: 10_000 });
    await confirm.click();
    await sleep(3000);
    await driver.execute('mobile: pressButton', { name: 'home' });
    await sleep(1500);
    await driver.execute('mobile: activateApp', { bundleId: 'com.apple.springboard' });
    let icon = await driver.$('-ios predicate string:type == "XCUIElementTypeIcon" AND label == "Fil"');
    for (let i = 0; i < 3 && !(await icon.isExisting()); i++) {
      const { width, height } = await driver.getWindowSize();
      await driver.execute('mobile: dragFromToForDuration', { fromX: width * 0.85, fromY: height / 2, toX: width * 0.15, toY: height / 2, duration: 0.2 });
      await sleep(1000);
      icon = await driver.$('-ios predicate string:type == "XCUIElementTypeIcon" AND label == "Fil"');
    }
    await driver.saveScreenshot(path.join(OUT, `${String(++n).padStart(3, '0')}-home-screen.png`));
    await icon.waitForExist({ timeout: 15_000 });
    await icon.click();
    await sleep(6000);
    await driver.saveScreenshot(path.join(OUT, `${String(++n).padStart(3, '0')}-home-screen-app.png`));
    // Opened on its own: no Safari address bar.
    const bar = await driver.$('-ios predicate string:label == "Address" OR label == "Adresse" OR identifier == "TabBarItemTitle"');
    if (await bar.isExisting()) throw new Error("opened in Safari, not on its own");
    // Its own storage (iOS keeps Home Screen apps apart): welcome or sign-in, then Fil works.
    const fil = await driver.$('-ios predicate string:label CONTAINS[c] "Fil" OR label CONTAINS[c] "Suivant" OR label CONTAINS[c] "compte"');
    if (!(await fil.isExisting())) throw new Error("the Home Screen app shows nothing");
  });
});

/* ------------------------------------------------------------ the end */

await driver.deleteSession().catch(() => undefined);
log(failures.length ? `\n${failures.length} section(s) failed: ${failures.join(', ')}` : '\nEvery section passed.');
process.exit(failures.length ? 1 : 0);
