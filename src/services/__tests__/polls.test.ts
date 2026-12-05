import nacl from 'tweetnacl';
import { hideName, keyFromLink, open, pollLink, seal, type PollContent } from '../polls';

const content: PollContent = { v: 1, context: 'Tu fais quoi ce soir ?', options: ['Rien de prévu 😏', 'Je bosse', 'Et toi ?'], lang: 'fr' };

describe('polls', () => {
  it('seals and opens with the same key only', () => {
    const key = nacl.randomBytes(32);
    const sealed = seal(content, key);
    expect(sealed.ciphertext).not.toContain('soir');
    expect(open(sealed.ciphertext, sealed.nonce, key)).toEqual(content);
    expect(open(sealed.ciphertext, sealed.nonce, nacl.randomBytes(32))).toBeNull();
    expect(open('garbage', sealed.nonce, key)).toBeNull();
  });

  it('refuses content that is not a poll and trims extra options', () => {
    const key = nacl.randomBytes(32);
    const one = seal({ ...content, options: ['only'] }, key);
    expect(open(one.ciphertext, one.nonce, key)).toBeNull();
    const six = seal({ ...content, options: ['a', 'b', 'c', 'd', 'e', 'f'] }, key);
    expect(open(six.ciphertext, six.nonce, key)?.options).toEqual(['a', 'b', 'c', 'd']);
  });

  it('finds the key in a web hash, an app query or alone', () => {
    const k = 'A'.repeat(43);
    expect(keyFromLink(`#k=${k}`)).toBe(k);
    expect(keyFromLink(`fil://vote/x?k=${k}`)).toBe(k);
    expect(keyFromLink(k)).toBe(k);
    expect(keyFromLink('#k=short')).toBeNull();
    expect(keyFromLink(undefined)).toBeNull();
    expect(keyFromLink('')).toBeNull();
  });

  it('makes a link that carries the key', () => {
    const k = 'B'.repeat(43);
    const link = pollLink('abc', k);
    expect(link).toContain('/vote/abc');
    expect(keyFromLink(link)).toBe(k);
  });

  it('hides the name, whole words only, any case and with accents', () => {
    expect(hideName('Clara a dit: clara, tu viens ?', 'Clara', '[elle]')).toBe('[elle] a dit: [elle], tu viens ?');
    expect(hideName('Clarabelle est là', 'Clara', 'X')).toBe('Clarabelle est là');
    expect(hideName('Hé Éloïse!', 'éloïse', 'X')).toBe('Hé X!');
    expect(hideName('Rien', undefined, 'X')).toBe('Rien');
    expect(hideName('A b', 'A', 'X')).toBe('A b');
    expect(hideName('(J.) salut', 'J.', 'X')).toBe('(X) salut');
    expect(hideName('Jx salut', 'J.', 'X')).toBe('Jx salut');
  });
});
