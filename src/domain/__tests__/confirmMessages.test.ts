import { confirmMessages, whenPhrase } from '../confirmMessages';
import { atPlace, quote, setLanguage } from '@/i18n';

const NOW = new Date(2026, 9, 6, 15, 0); // Tuesday 6 Oct 2026, 15:00
const at = (days: number, h: number, m = 0) => new Date(2026, 9, 6 + days, h, m).toISOString();

describe('whenPhrase', () => {
  it('reads like something you would text', () => {
    expect(whenPhrase(at(0, 20), NOW)).toBe('tonight at 20:00');
    expect(whenPhrase(at(0, 16), NOW)).toBe('today at 16:00');
    expect(whenPhrase(at(1, 19, 30), NOW)).toBe('tomorrow at 19:30');
    expect(whenPhrase(at(2, 19, 30), NOW)).toMatch(/^Thursday at 19:30$/i);
  });
});

describe('confirmMessages', () => {
  it('builds three styles from the date', () => {
    const out = confirmMessages('Maya', { at: at(1, 19, 30), activity: 'Sushi', place: 'Le Canal' }, NOW);
    expect(out.map((m) => m.style)).toEqual(['safe', 'playful', 'bold']);
    expect(out[0]?.text).toBe('Hey Maya! Still on for tomorrow at 19:30 at Le Canal?');
    expect(out[1]?.text).toContain('Still good for sushi at Le Canal?');
  });

  it('leaves out what is not decided yet', () => {
    const out = confirmMessages('Maya', { at: at(1, 19, 30), activity: '', place: '' }, NOW);
    expect(out[0]?.text).toBe('Hey Maya! Still on for tomorrow at 19:30?');
    expect(out[1]?.text).toContain('Still good for our date?');
  });
});

describe('in French', () => {
  afterEach(() => setLanguage('en'));

  it('a date a week or more away reads "le 12 oct." (and "le 1er"), not "pour 12 oct."', () => {
    setLanguage('fr');
    expect(whenPhrase(at(7, 21), NOW)).toMatch(/^le 13 oct\.? à 21:00$/);
    expect(whenPhrase(new Date(2026, 11, 1, 21).toISOString(), new Date(2026, 10, 24, 12)).startsWith('le 1er déc')).toBe(true);
    expect(confirmMessages('Maya', { at: at(7, 21), activity: 'Un verre', place: 'Le Petit Bar' }, NOW)[0]?.text).toMatch(/pour le 13 oct\.? à 21:00 au Petit Bar \?/);
  });

  it('contracts "à" with the place’s article, like anyone would write it', () => {
    setLanguage('fr');
    expect(confirmMessages('Maya', { at: at(1, 19, 30), activity: 'Un verre', place: 'Le Petit Bar' }, NOW)[0]?.text).toContain('au Petit Bar ?');
    expect(confirmMessages('Maya', { at: at(1, 19, 30), activity: 'Un verre', place: 'les Halles' }, NOW)[0]?.text).toContain('aux Halles ?');
    expect(confirmMessages('Maya', { at: at(1, 19, 30), activity: 'Un verre', place: 'La Cave' }, NOW)[0]?.text).toContain('à La Cave ?');
    expect(confirmMessages('Maya', { at: at(1, 19, 30), activity: 'Un verre', place: 'Lemon Bar' }, NOW)[0]?.text).toContain('à Lemon Bar ?');
  });
});

describe('atPlace and quote', () => {
  afterEach(() => setLanguage('en'));

  it('stay plain in English', () => {
    expect(atPlace('Le Petit Bar')).toBe(' at Le Petit Bar');
    expect(atPlace('  ')).toBe('');
    expect(quote('hi')).toBe('“hi”');
  });

  it('use French quote marks in French', () => {
    setLanguage('fr');
    expect(quote('salut')).toBe('« salut »');
  });
});
