/**
 * A phone browser's keyboard (web only; the apps use React Native's Keyboard).
 *
 * Browsers don't shrink the page for the keyboard by default: they slide the
 * page up under it, so what sits at the bottom (a form's button, the message
 * composer) ends up behind the keys. Chrome on Android shrinks the page when
 * asked (`interactive-widget=resizes-content`, app/+html.tsx). Safari on
 * iPhone can't be asked: there, while the keyboard is up, the page is pinned to
 * the part of the screen still visible (the "visual viewport"), so Fil's bottom,
 * and that of an open card or menu, sits right above the keys, as in the app.
 *
 * It also tells the screens the keyboard is up (useKeyboardOpen), like the
 * apps' keyboard events: footers that step aside while typing do so here too.
 */
type Listener = (open: boolean) => void;

let open = false;
let started = false;
const listeners = new Set<Listener>();
/** The tallest the page has been at each width: the height without a keyboard. */
const fullHeight = new Map<number, number>();

export function webKeyboardOpen(): boolean {
  return open;
}

export function onWebKeyboard(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function typing(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) return !['button', 'checkbox', 'radio', 'range', 'file', 'submit', 'reset', 'color', 'image', 'hidden'].includes(el.type);
  return (el as HTMLElement).isContentEditable === true;
}

const PINNED = ['position', 'left', 'right', 'top', 'height', 'transform'] as const;

export function startWebKeyboard(): void {
  if (started || typeof window === 'undefined' || !window.visualViewport) return;
  started = true;
  const vv = window.visualViewport;
  let frame = 0;

  const apply = (): void => {
    frame = 0;
    // The whole page (not only Fil's root): menus and cards open in layers added to the
    // page, fixed to the screen; the transform makes them follow the pinned page too.
    const page = document.body;
    const width = window.innerWidth;
    const full = Math.max(fullHeight.get(width) ?? 0, window.innerHeight);
    fullHeight.set(width, full);
    // Zoomed in with two fingers: the visible part is smaller, but no keyboard.
    const zoomed = Math.abs(vv.scale - 1) > 0.01;
    const isOpen = !zoomed && typing(document.activeElement) && full - vv.height > 120;
    // The page itself didn't shrink (Safari): pin the page to what's still visible.
    const covered = window.innerHeight - vv.height > 1;
    // What was seen and decided (read by the tours when a field ends up under the keys).
    document.documentElement.dataset.filKeyboard = `open:${+isOpen} pinned:${+(isOpen && covered)} inner:${window.innerWidth}x${window.innerHeight} full:${full} vv:${Math.round(vv.height)}@${Math.round(vv.offsetTop)} scale:${vv.scale.toFixed(2)} typing:${+typing(document.activeElement)}`;
    if (page) {
      if (isOpen && covered) {
        page.style.position = 'fixed';
        page.style.left = '0px';
        page.style.right = '0px';
        page.style.top = `${Math.round(vv.offsetTop)}px`;
        page.style.height = `${Math.round(vv.height)}px`;
        page.style.transform = 'translateZ(0)';
      } else if (page.style.position === 'fixed') {
        for (const p of PINNED) page.style[p] = '';
      }
    }
    if (isOpen !== open) {
      open = isOpen;
      for (const l of listeners) l(open);
      // The field being typed in, back in sight in the smaller page.
      if (open) {
        requestAnimationFrame(() => {
          const el = document.activeElement as HTMLElement | null;
          el?.scrollIntoView?.({ block: 'nearest' });
        });
      }
    }
  };
  const schedule = (): void => {
    if (!frame) frame = requestAnimationFrame(apply);
  };
  vv.addEventListener('resize', schedule);
  vv.addEventListener('scroll', schedule);
  window.addEventListener('focusin', schedule);
  // Focus moving from one field to the next passes through "nothing focused": look a moment later.
  window.addEventListener('focusout', () => setTimeout(schedule, 80));
  window.addEventListener('orientationchange', () => setTimeout(schedule, 300));
  schedule();
}
