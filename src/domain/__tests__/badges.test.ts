import { buildBadges, buildChallenges, daysLeftInMonth } from '../badges';
import type { DatePlan, Memory } from '../types';
import { msg, person } from '../testing/fixtures';

const NOW = new Date(2026, 9, 15, 12);
const memory = (createdAt: string, i: number): Memory => ({ id: `m${i}`, text: `fact ${i}`, category: 'other', important: false, source: 'user', createdAt });
const done = (id: string): DatePlan => ({ id, personId: 'p1', at: NOW.toISOString(), activity: '', place: '', notes: '', status: 'done', createdAt: NOW.toISOString() });
const base = { people: [], dates: [], aiEntries: [], streak: 0, tiersReached: new Set<'bronze'>(['bronze']), earned: new Set<never>() };

describe('badges', () => {
  it('starts with nothing earned and the tier badges kept secret', () => {
    const badges = buildBadges(base);
    expect(badges.every((b) => !b.earned)).toBe(true);
    expect(badges.filter((b) => b.secret).map((b) => b.id)).toEqual(['gold', 'diamond']);
  });

  it('earns badges from the user’s own data, never the example person', () => {
    const badges = buildBadges({
      ...base,
      people: [person([msg('me', 10, 'hey')]), person([msg('me', 10, 'hey')], { id: 'x', isSample: true })],
      dates: [done('a')],
      streak: 2,
    });
    const earned = badges.filter((b) => b.earned).map((b) => b.id);
    expect(earned).toEqual(expect.arrayContaining(['first_chat', 'first_date', 'streak_2']));
    expect(earned).not.toContain('five_dates');
    expect(badges.find((b) => b.id === 'five_dates')).toMatchObject({ current: 1, target: 5 });
  });

  it('keeps a badge once earned, and reveals a tier badge only when reached', () => {
    const badges = buildBadges({ ...base, streak: 0, earned: new Set(['streak_2']), tiersReached: new Set(['bronze', 'gold']) });
    expect(badges.find((b) => b.id === 'streak_2')?.earned).toBe(true);
    expect(badges.find((b) => b.id === 'gold')).toMatchObject({ earned: true, secret: false });
    expect(badges.find((b) => b.id === 'diamond')).toMatchObject({ earned: false, secret: true });
  });
});

describe('every badge, at its exact threshold', () => {
  const meMessages = (n: number) => Array.from({ length: n }, (_, i) => msg('me', 10 + i, `m${i}`));
  const memories = (n: number) => Array.from({ length: n }, (_, i) => memory(NOW.toISOString(), i));
  const earnedWith = (input: Record<string, unknown>) => new Set(buildBadges({ ...base, ...input } as never).filter((b) => b.earned).map((b) => b.id));
  const cases: [string, (n: number) => Record<string, unknown>, number][] = [
    ['first_chat', (n) => ({ people: n ? [person(meMessages(1))] : [person([])] }), 1],
    ['first_date', (n) => ({ dates: Array.from({ length: n }, (_, i) => done(`d${i}`)) }), 1],
    ['five_dates', (n) => ({ dates: Array.from({ length: n }, (_, i) => done(`d${i}`)) }), 5],
    ['memory_keeper', (n) => ({ people: [person([], { memories: memories(n) })] }), 10],
    ['chatty', (n) => ({ people: [person(meMessages(n))] }), 100],
    ['fil_fan', (n) => ({ aiEntries: Array.from({ length: n }, () => ({ createdAt: NOW.toISOString() })) }), 25],
    ['streak_2', (n) => ({ streak: n }), 2],
    ['streak_4', (n) => ({ streak: n }), 4],
  ];
  it.each(cases)('%s: not one short, yes at the threshold', (id, make, target) => {
    expect(earnedWith(make(target - 1)).has(id as never)).toBe(false);
    expect(earnedWith(make(target)).has(id as never)).toBe(true);
  });

  it('cancelled or planned dates never count as dates done', () => {
    const notDone: DatePlan[] = [{ ...done('a'), status: 'planned' }, { ...done('b'), status: 'cancelled' }];
    expect(earnedWith({ dates: notDone } as never).has('first_date')).toBe(false);
  });

  it('reaching diamond also earns gold', () => {
    const e = earnedWith({ tiersReached: new Set(['bronze', 'diamond']) } as never);
    expect(e.has('gold')).toBe(true);
    expect(e.has('diamond')).toBe(true);
  });
});

describe('monthly challenges', () => {
  it('complete exactly at their target', () => {
    const now = NOW.toISOString();
    const planned = (i: number): DatePlan => ({ ...done(`p${i}`), status: 'planned', createdAt: now });
    const make = (n: number, m: number) =>
      buildChallenges({ people: Array.from({ length: n }, (_, i) => person([], { id: `p${i}`, createdAt: now, memories: i === 0 ? Array.from({ length: m }, (_, j) => memory(now, j)) : [] })), dates: Array.from({ length: n }, (_, i) => planned(i)) }, NOW);
    expect(make(2, 9).map((c) => c.complete)).toEqual([false, false, false]);
    expect(make(3, 10).map((c) => [c.id, c.done, c.target, c.complete])).toEqual([
      ['month_dates', 3, 3, true],
      ['month_people', 3, 3, true],
      ['month_memories', 10, 10, true],
    ]);
    // Never shown past the target ("4/3").
    expect(make(5, 14).every((c) => c.done <= c.target)).toBe(true);
  });

  it('count only this month', () => {
    const thisMonth = new Date(2026, 9, 3).toISOString();
    const lastMonth = new Date(2026, 8, 28).toISOString();
    const p = person([], { createdAt: thisMonth, memories: [...Array.from({ length: 10 }, (_, i) => memory(thisMonth, i)), memory(lastMonth, 99)] });
    const dates: DatePlan[] = [
      { ...done('a'), status: 'planned', createdAt: thisMonth },
      { ...done('b'), status: 'cancelled', createdAt: thisMonth },
      { ...done('c'), status: 'planned', createdAt: lastMonth },
    ];
    const c = buildChallenges({ people: [p], dates }, NOW);
    expect(c.map((x) => [x.id, x.done, x.complete])).toEqual([
      ['month_dates', 1, false],
      ['month_people', 1, false],
      ['month_memories', 10, true],
    ]);
  });

  it('knows how many days are left', () => {
    expect(daysLeftInMonth(new Date(2026, 9, 31))).toBe(1);
    expect(daysLeftInMonth(new Date(2026, 9, 15))).toBe(17);
  });
});
