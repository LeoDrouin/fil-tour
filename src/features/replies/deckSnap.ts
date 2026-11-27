/** Share of a card to drag before letting go shows the next one. */
const TURN_AT = 0.15;

/**
 * The card to land on when a drag that started on card `from` is let go at
 * `offset`. A thumb swipe covers about a third of the screen: that turns the
 * card, a nudge doesn't, and a long drag can pass several.
 */
export function cardAfterDrag(from: number, offset: number, interval: number, count: number): number {
  if (interval <= 0 || count <= 0) return 0;
  const moved = offset / interval - from;
  const cards = Math.abs(moved) < TURN_AT ? 0 : Math.sign(moved) * Math.max(1, Math.round(Math.abs(moved)));
  return Math.min(count - 1, Math.max(0, from + cards));
}
