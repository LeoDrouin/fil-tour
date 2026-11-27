import { cardAfterDrag } from '../deckSnap';

describe('cardAfterDrag', () => {
  it('a thumb swipe (about 40% of a card) turns it, both ways', () => {
    expect(cardAfterDrag(0, 400, 943, 3)).toBe(1);
    expect(cardAfterDrag(1, 943 - 400, 943, 3)).toBe(0);
  });
  it('a nudge stays on the card', () => {
    expect(cardAfterDrag(1, 943 + 60, 943, 3)).toBe(1);
  });
  it('a long drag can pass several cards, never past the ends', () => {
    expect(cardAfterDrag(0, 1900, 943, 3)).toBe(2);
    expect(cardAfterDrag(2, 2400, 943, 3)).toBe(2);
    expect(cardAfterDrag(0, -300, 943, 3)).toBe(0);
  });
  it('nothing measured yet', () => {
    expect(cardAfterDrag(0, 100, 0, 3)).toBe(0);
  });
});
