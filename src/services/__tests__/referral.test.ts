import { joinDictation, dictationErrorKey } from '@/hooks/useDictation';
import { cleanCode } from '../referral';

describe('referral codes', () => {
  it('ignores case, spaces and dashes', () => {
    expect(cleanCode(' cami-23 ')).toBe('CAMI23');
    expect(cleanCode('é@!')).toBe('');
    expect(cleanCode('x'.repeat(30))).toHaveLength(12);
  });
});

describe('dictation', () => {
  it('adds what was said after what was typed', () => {
    expect(joinDictation('', 'salut')).toBe('salut');
    expect(joinDictation('Hey  ', ' ça va ')).toBe('Hey ça va');
    expect(joinDictation('Hey', '   ')).toBe('Hey');
  });

  it('says nothing when stopped on purpose', () => {
    expect(dictationErrorKey('aborted')).toBeNull();
    expect(dictationErrorKey('not-allowed')).toBe('dictation.denied');
    expect(dictationErrorKey('no-speech')).toBe('dictation.nothing');
    expect(dictationErrorKey('network')).toBe('dictation.network');
    expect(dictationErrorKey('weird')).toBe('dictation.unavailable');
  });
});
