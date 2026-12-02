/**
 * @jest-environment jsdom
 */
/** In a browser, the page's language follows Fil's (screen readers, the browser's translate offer). */
import { setLanguage } from '..';

it('sets the page language', () => {
  setLanguage('en');
  expect(document.documentElement.lang).toBe('en');
  setLanguage('fr');
  expect(document.documentElement.lang).toBe('fr');
});
