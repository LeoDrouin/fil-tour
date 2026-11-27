import { setLanguage } from '@/i18n';
import { relativeTime } from '../time';

const NOW = new Date('2026-11-24T14:00:00');
const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString();

beforeAll(() => setLanguage('fr'));

describe('relativeTime', () => {
  it('something saved since the shared clock last ticked is "just now", not "in 1 min"', () => {
    expect(relativeTime(at(40_000), NOW)).toBe(relativeTime(at(0), NOW));
    expect(relativeTime(at(40_000), NOW)).not.toMatch(/dans/);
  });

  it('further ahead is still in the future', () => {
    expect(relativeTime(at(10 * 60_000), NOW)).toMatch(/dans 10 min/);
  });

  it('minutes ago', () => {
    expect(relativeTime(at(-5 * 60_000), NOW)).toMatch(/5 min/);
  });
});
