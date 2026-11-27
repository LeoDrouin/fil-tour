import { isValidCode, newRecoveryCode, normalizeCode, open, seal } from '../backup';

describe('recovery codes', () => {
  it('are 25 unambiguous characters in five groups', () => {
    const code = newRecoveryCode();
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){4}$/);
    expect(isValidCode(code)).toBe(true);
  });

  it('forgive case, spacing and look-alike letters', () => {
    expect(normalizeCode('abcde-fghjk mnpqr-stvwx-yz01o')).toBe('ABCDEFGHJKMNPQRSTVWXYZ010');
    expect(normalizeCode('il')).toBe('11');
    expect(isValidCode('ABCDE')).toBe(false);
  });
});

describe('sealing', () => {
  const code = 'K7P2M-9QXR4-T8VNW-3HJC6-ZB5DF';

  it('opens only with the same code', () => {
    const { ciphertext, nonce } = seal('{"people":["Emma"]}', code);
    expect(ciphertext).not.toContain('Emma');
    expect(open(ciphertext, nonce, code.toLowerCase())).toBe('{"people":["Emma"]}');
    expect(open(ciphertext, nonce, 'K7P2M-9QXR4-T8VNW-3HJC6-ZB5DG')).toBeNull();
  });

  it('rejects tampered data', () => {
    const { ciphertext, nonce } = seal('hello', code);
    const flipped = (ciphertext[0] === 'A' ? 'B' : 'A') + ciphertext.slice(1);
    expect(open(flipped, nonce, code)).toBeNull();
  });
});
