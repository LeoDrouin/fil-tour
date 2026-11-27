/**
 * A field getting the keyboard moves the screen only when it's hidden, and
 * only by what it takes: no jump when it's already in view.
 */
import { revealDelta } from '@/ui/Screen';

// The room between the bar (top 100) and the keyboard (500).
const TOP = 100;
const BOTTOM = 500;

describe('scrolling a field into view', () => {
  it('a field already in view: no scroll at all', () => {
    expect(revealDelta(200, 50, TOP, BOTTOM)).toBe(0);
    expect(revealDelta(100, 400, TOP, BOTTOM)).toBe(0); // exactly fits
  });

  it('a field under the keyboard (a new bubble at the bottom): up just enough to sit above it', () => {
    expect(revealDelta(480, 50, TOP, BOTTOM)).toBe(30);
    expect(revealDelta(900, 50, TOP, BOTTOM)).toBe(450);
  });

  it('a field under the bar: down just enough to show it', () => {
    expect(revealDelta(40, 50, TOP, BOTTOM)).toBe(-60);
  });

  it('a field taller than the room: its top stays in view, where the cursor starts', () => {
    expect(revealDelta(300, 600, TOP, BOTTOM)).toBe(200);
    expect(revealDelta(50, 600, TOP, BOTTOM)).toBe(-50);
  });

  it('leaves a few pixels alone, so nothing trembles after Android’s own scroll', () => {
    expect(revealDelta(454, 50, TOP, BOTTOM)).toBe(0);
    expect(revealDelta(96, 50, TOP, BOTTOM)).toBe(0);
    expect(revealDelta(460, 50, TOP, BOTTOM)).toBe(10);
  });
});
