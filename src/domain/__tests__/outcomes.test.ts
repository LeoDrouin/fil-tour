import { rate, replyOutcomes, tagFromFil, worksBest } from '../outcomes';
import type { Message } from '../types';
import { msg, NOW, person } from '../testing/fixtures';

const DAY_MIN = 24 * 60;
const fil = (m: Message, style: Message['fil']): Message => ({ ...m, fil: style });

describe('tagFromFil', () => {
  it('marks my messages that match a copied suggestion for this person', () => {
    const copied = [
      { text: 'Tacos  on Friday?', style: 'bold' as const, personId: 'p1', at: NOW.toISOString() },
      { text: 'hello there', style: 'safe' as const, personId: 'p2', at: NOW.toISOString() },
    ];
    const out = tagFromFil([msg('me', 5, 'tacos on friday?'), msg('them', 4, 'Tacos on Friday?'), msg('me', 3, 'hello there')], copied, 'p1');
    expect(out.map((m) => m.fil)).toEqual(['bold', undefined, undefined]);
  });
});

describe('replyOutcomes', () => {
  it('counts a run of my messages as one attempt, answered when they write next', () => {
    const p = person([
      fil(msg('me', 300, 'Drinks Thursday?'), 'bold'),
      msg('me', 299, 'Or Friday'),
      msg('them', 200, 'Thursday works!'),
      msg('me', 100, 'How was your day?'),
      msg('them', 50, 'Long, but good'),
    ]);
    const o = replyOutcomes([p], NOW);
    expect(o.fil).toEqual({ sent: 1, replied: 1 });
    expect(o.byStyle.bold).toEqual({ sent: 1, replied: 1 });
    expect(o.own).toEqual({ sent: 1, replied: 1 });
  });

  it('waits two days before calling a last message unanswered', () => {
    const recent = person([msg('them', 600, 'Hey'), fil(msg('me', 60, 'Hey you'), 'playful')]);
    expect(replyOutcomes([recent], NOW).fil.sent).toBe(0);
    const old = person([msg('them', 4 * DAY_MIN, 'Hey'), fil(msg('me', 3 * DAY_MIN, 'Hey you'), 'playful')]);
    expect(replyOutcomes([old], NOW).fil).toEqual({ sent: 1, replied: 0 });
  });

  it('skips the example person and unknown last times', () => {
    const sample = person([fil(msg('me', 5 * DAY_MIN, 'Hi'), 'safe')], { isSample: true });
    const untimed = person([fil(msg('me', 5 * DAY_MIN, 'Hi', false), 'safe')], { id: 'p2' });
    expect(replyOutcomes([sample, untimed], NOW).fil.sent).toBe(0);
  });
});

describe('worksBest', () => {
  it('needs a few outcomes per style, then picks the best rate', () => {
    // One person per attempt: my suggestion five days ago, answered or not.
    const attempt = (style: 'safe' | 'bold', answered: boolean, i: number) =>
      person([fil(msg('me', 5 * DAY_MIN, `${style} ${i}`), style), ...(answered ? [msg('them', 4 * DAY_MIN, 'ok')] : [])], { id: `${style}${i}` });
    const people = [attempt('safe', true, 0), attempt('safe', false, 1), attempt('safe', false, 2), attempt('bold', true, 0), attempt('bold', true, 1)];
    const o = replyOutcomes(people, NOW);
    expect(o.byStyle.safe).toEqual({ sent: 3, replied: 1 });
    expect(rate(o.byStyle.bold)).toBeNull();
    expect(worksBest(o)).toBe('safe');
  });
});
