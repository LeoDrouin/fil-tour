import { mergeIncoming } from '../dedupe';
import type { Message } from '../types';

let n = 0;
const msg = (from: 'me' | 'them', text: string, opts: Partial<Message> = {}): Message => ({
  id: `m${n++}`,
  from,
  text,
  at: opts.at ?? new Date(Date.UTC(2026, 10, 1, 12, n)).toISOString(),
  timeKnown: opts.timeKnown ?? false,
  source: opts.source ?? 'paste',
  ...opts,
});
const texts = (r: { fresh: Message[] }) => r.fresh.map((m) => m.text);

describe('which incoming messages are already saved', () => {
  it('keeps a short message sent again later ("haha", "ok")', () => {
    const saved = [msg('them', 'haha'), msg('me', 'tu fais quoi ?'), msg('them', 'rien et toi')];
    expect(texts(mergeIncoming(saved, [msg('them', 'haha')]))).toEqual(['haha']);
    expect(texts(mergeIncoming(saved, [msg('them', 'haha'), msg('them', 'trop drôle')]))).toEqual(['haha', 'trop drôle']);
  });

  it('skips the overlap between two screenshots, and a chat pasted twice', () => {
    const saved = [msg('them', 'Salut !'), msg('me', 'Hey'), msg('them', 'Ça va ?')];
    expect(texts(mergeIncoming(saved, [msg('me', 'Hey'), msg('them', 'Ça va ?'), msg('me', 'Oui et toi')]))).toEqual(['Oui et toi']);
    expect(texts(mergeIncoming(saved, [msg('them', 'Salut !'), msg('me', 'Hey')]))).toEqual([]);
    // The last message pasted again alone: nothing new.
    expect(texts(mergeIncoming(saved, [msg('them', 'Ça va ?')]))).toEqual([]);
  });

  it('never merges two timed messages far apart in time', () => {
    const saved = [msg('them', 'Bonne nuit 😘', { at: '2026-11-01T22:00:00.000Z', timeKnown: true })];
    const next = msg('them', 'Bonne nuit 😘', { at: '2026-11-02T22:05:00.000Z', timeKnown: true });
    expect(texts(mergeIncoming(saved, [next]))).toEqual(['Bonne nuit 😘']);
    // Same time on another screenshot, out of order: the same message.
    const again = msg('them', 'Bonne nuit 😘', { at: '2026-11-01T22:00:00.000Z', timeKnown: true });
    expect(texts(mergeIncoming([...saved, msg('me', 'Dors bien', { at: '2026-11-01T22:01:00.000Z', timeKnown: true })], [again, msg('me', 'Autre')]))).toEqual(['Autre']);
  });

  it('recognises a cut-off fragment anywhere, and completes a saved fragment', () => {
    const saved = [msg('them', 'Haha non mais ton histoire de raclette à 3h du mat'), msg('me', 'ok'), msg('them', '…tu fais quoi ce week-end ?')];
    expect(texts(mergeIncoming(saved, [msg('them', '…raclette à 3h du mat')]))).toEqual([]);
    const r = mergeIncoming(saved, [msg('them', 'Bon, mais sinon tu fais quoi ce week-end ?')]);
    expect(texts(r)).toEqual([]);
    expect([...r.completed.values()]).toEqual(['Bon, mais sinon tu fais quoi ce week-end ?']);
  });

  it('always keeps what the user types by hand, except a double tap', () => {
    const last = msg('me', 'ok', { source: 'manual', at: new Date().toISOString(), timeKnown: true });
    const tap = msg('me', 'ok', { source: 'manual', at: new Date(Date.now() + 500).toISOString(), timeKnown: true });
    expect(texts(mergeIncoming([last], [tap]))).toEqual([]);
    const later = msg('me', 'ok', { source: 'manual', at: new Date(Date.now() + 60_000).toISOString(), timeKnown: true });
    expect(texts(mergeIncoming([last], [later]))).toEqual(['ok']);
    expect(texts(mergeIncoming([msg('them', 'ok')], [msg('them', 'ok', { source: 'manual' })]))).toEqual(['ok']);
  });
});
