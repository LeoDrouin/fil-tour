/**
 * @jest-environment jsdom
 */
/**
 * A phone browser's keyboard (src/ui/webKeyboard.ts): Safari slides the page
 * under the keys (the page is pinned to what's still visible), Chrome on
 * Android shrinks the page (nothing to pin), a two-finger zoom or a focused
 * button isn't a keyboard.
 */
type Mod = typeof import('../webKeyboard');

class FakeViewport extends EventTarget {
  height = 800;
  width = 400;
  offsetTop = 0;
  scale = 1;
}

let vv: FakeViewport;
let mod: Mod;
let seen: boolean[];

function load(): void {
  jest.isolateModules(() => {
    mod = require('../webKeyboard') as Mod;
  });
}

function innerHeight(h: number): void {
  Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
}

/** Lets the module's next frame run. */
async function frame(): Promise<void> {
  jest.advanceTimersByTime(50);
  await Promise.resolve();
}

beforeEach(() => {
  jest.useFakeTimers();
  vv = new FakeViewport();
  Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
  Object.defineProperty(window, 'innerWidth', { value: 400, configurable: true });
  innerHeight(800);
  document.body.innerHTML = '<div id="root"><input id="field" /><button id="btn">ok</button></div>';
  document.body.removeAttribute('style');
  load();
  seen = [];
  mod.onWebKeyboard((open) => seen.push(open));
  mod.startWebKeyboard();
});
afterEach(() => {
  jest.useRealTimers();
});

it('Safari: the keyboard slides the page up; the page is pinned to what is still visible, then let go', async () => {
  await frame();
  (document.getElementById('field') as HTMLInputElement).focus();
  vv.height = 450;
  vv.offsetTop = 300;
  vv.dispatchEvent(new Event('resize'));
  await frame();
  expect(mod.webKeyboardOpen()).toBe(true);
  expect(seen).toEqual([true]);
  expect(document.body.style.position).toBe('fixed');
  expect(document.body.style.top).toBe('300px');
  expect(document.body.style.height).toBe('450px');

  // Scrolling while typing: the pinned page follows.
  vv.offsetTop = 280;
  vv.dispatchEvent(new Event('scroll'));
  await frame();
  expect(document.body.style.top).toBe('280px');

  // Keyboard down.
  (document.getElementById('field') as HTMLInputElement).blur();
  vv.height = 800;
  vv.offsetTop = 0;
  vv.dispatchEvent(new Event('resize'));
  await frame();
  expect(mod.webKeyboardOpen()).toBe(false);
  expect(seen).toEqual([true, false]);
  expect(document.body.style.position).toBe('');
  expect(document.body.style.height).toBe('');
});

it('Chrome on Android: the page itself shrinks; said open, nothing pinned', async () => {
  await frame();
  (document.getElementById('field') as HTMLInputElement).focus();
  innerHeight(430);
  vv.height = 430;
  vv.dispatchEvent(new Event('resize'));
  await frame();
  expect(mod.webKeyboardOpen()).toBe(true);
  expect(document.body.style.position).toBe('');
});

it('a two-finger zoom is not a keyboard', async () => {
  await frame();
  (document.getElementById('field') as HTMLInputElement).focus();
  vv.scale = 2;
  vv.height = 400;
  vv.dispatchEvent(new Event('resize'));
  await frame();
  expect(mod.webKeyboardOpen()).toBe(false);
  expect(document.body.style.position).toBe('');
});

it('no field being typed in (a button focused): no keyboard', async () => {
  await frame();
  (document.getElementById('btn') as HTMLButtonElement).focus();
  vv.height = 450;
  vv.dispatchEvent(new Event('resize'));
  await frame();
  expect(mod.webKeyboardOpen()).toBe(false);
});
