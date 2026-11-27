import { stylePreview } from '../stylePreview';

const base = { tone: 'warm', humor: 0.5, flirt: 0.5, directness: 0.5, length: 'medium', emoji: 'none' } as const;

describe('stylePreview', () => {
  it('follows the base tone and length', () => {
    expect(stylePreview({ ...base, length: 'short' })).toBe('Really good, thanks for asking!');
    expect(stylePreview({ ...base, tone: 'bold' })).toBe('Great. Yours? I finally tried that little Italian place.');
    expect(stylePreview({ ...base, length: 'long' })).toContain('The tiramisu alone was worth the trip.');
  });

  it('adds humor, flirt and directness when they are turned up', () => {
    const out = stylePreview({ ...base, humor: 0.8, flirt: 0.9, directness: 1 });
    expect(out).toContain('pasta critic');
    expect(out).toContain('better with you there');
    expect(out).toContain('Come with me next time?');
  });

  it('keeps a short message to one extra beat', () => {
    expect(stylePreview({ ...base, length: 'short', humor: 1, directness: 1 })).toBe('Really good, thanks for asking! Come with me next time?');
  });

  it('adds emoji only when asked', () => {
    expect(stylePreview({ ...base, emoji: 'light' })).toMatch(/😊$/);
    expect(stylePreview(base)).not.toMatch(/[😊😄]/u);
  });
});
