import { buildWeekGoals, tierFor, weekStart, type GoalInput } from '../goals';
import type { DatePlan, Memory, Message } from '../types';
import { person } from '../testing/fixtures';

// Friday 2 October 2026, 15:00 local; the week started Monday 28 September.
const NOW = new Date(2026, 9, 2, 15, 0);
const day = (offset: number, h = 12) => new Date(2026, 9, 2 + offset, h).toISOString();
const memory = (at: string): Memory => ({ id: at, text: 'likes tacos', category: 'food', important: false, source: 'user', createdAt: at }) as Memory;
const date = (createdAt: string): DatePlan => ({ id: createdAt, personId: 'p1', at: createdAt, status: 'planned', createdAt }) as DatePlan;
let n = 0;
const sent = (at: string, timeKnown = true): Message => ({ id: `m${++n}`, from: 'me', text: 'hey', at, timeKnown, source: 'manual' });

/** A week where all four goals are met, `weeksAgo` weeks back. */
function fullWeek(weeksAgo: number, id: string): GoalInput {
  const d = (n: number) => day(-7 * weeksAgo - n);
  return {
    people: [
      person([sent(d(1))], { id: `${id}a`, memories: [memory(d(1)), memory(d(1)), memory(d(2))] }),
      person([sent(d(2))], { id: `${id}b` }),
    ],
    dates: [date(d(1))],
    aiEntries: [{ createdAt: d(1) }, { createdAt: d(1) }, { createdAt: d(2) }],
  };
}

const merge = (...inputs: GoalInput[]): GoalInput => ({
  people: inputs.flatMap((i) => i.people),
  dates: inputs.flatMap((i) => i.dates),
  aiEntries: inputs.flatMap((i) => i.aiEntries),
});

describe('weekStart', () => {
  it('is Monday at midnight', () => {
    expect(weekStart(NOW)).toEqual(new Date(2026, 8, 28));
    expect(weekStart(new Date(2026, 9, 4, 23))).toEqual(new Date(2026, 8, 28));
    expect(weekStart(new Date(2026, 9, 5, 0, 30))).toEqual(new Date(2026, 9, 5));
  });
});

describe('buildWeekGoals', () => {
  it('starts the week empty', () => {
    const w = buildWeekGoals({ people: [], dates: [], aiEntries: [] }, NOW);
    expect(w.completed).toBe(0);
    expect(w.progress).toBe(0);
    expect(w.won).toBe(false);
    expect(w.streak).toBe(0);
    expect(w.daysLeft).toBe(3);
  });

  it('counts only this week, and partial progress', () => {
    const w = buildWeekGoals(
      {
        people: [person([sent(day(-1)), sent(day(-8))], { memories: [memory(day(-1)), memory(day(-10))] })],
        dates: [],
        aiEntries: [{ createdAt: day(0) }, { createdAt: day(-9) }],
      },
      NOW,
    );
    expect(w.goals.map((g) => [g.id, g.done])).toEqual([
      ['conversations', 1],
      ['fil', 1],
      ['memories', 1],
      ['date', 0],
    ]);
    expect(w.progress).toBeCloseTo(3 / 9);
  });

  it('ignores the example person', () => {
    const w = buildWeekGoals({ people: [person([sent(day(0))], { isSample: true, memories: [memory(day(0))] })], dates: [], aiEntries: [] }, NOW);
    expect(w.completed).toBe(0);
  });

  it('wins the week with three goals and counts a streak of won weeks', () => {
    const w = buildWeekGoals(merge(fullWeek(0, 'w0'), fullWeek(1, 'w1'), fullWeek(2, 'w2'), fullWeek(4, 'w4')), NOW);
    expect(w.won).toBe(true);
    // This week, then the two before it; week 3 was missed, so week 4 doesn't count.
    expect(w.streak).toBe(3);
  });

  it('keeps last weeks’ streak while this week is still in progress', () => {
    expect(buildWeekGoals(merge(fullWeek(1, 'w1'), fullWeek(2, 'w2')), NOW).streak).toBe(2);
  });
});

describe('daily goals, experience and tiers', () => {
  it('reads today’s mini-goals from today only', () => {
    const w = buildWeekGoals(
      {
        people: [person([sent(day(0, 9)), sent(day(-1))], { memories: [memory(day(-1))] })],
        dates: [],
        aiEntries: [{ createdAt: day(0, 10) }],
      },
      NOW,
    );
    expect(w.today.map((g) => [g.id, g.complete])).toEqual([
      ['message', true],
      ['askFil', true],
      ['memory', false],
    ]);
  });

  it('earns 10 XP per daily goal on each day, and 30 per weekly goal', () => {
    // Thursday: message + memory (20 XP). Friday: message (10 XP). No weekly goal complete yet.
    const w = buildWeekGoals({ people: [person([sent(day(-1)), sent(day(0, 9))], { memories: [memory(day(-1))] })], dates: [], aiEntries: [] }, NOW);
    expect(w.xp).toBe(30);
    expect(w.tier.id).toBe('bronze');
    expect(w.nextTier?.id).toBe('silver');

    // A full week: 4 weekly goals (120) plus the daily goals met on Thursday and Wednesday (30 + 30).
    const full = buildWeekGoals(fullWeek(0, 'x'), NOW);
    expect(full.xp).toBe(120 + 30 + 30);
    expect(full.tier.id).toBe('gold');
    expect(full.nextTier?.id).toBe('diamond');
  });

  it('ignores last week and the example person', () => {
    const w = buildWeekGoals(merge(fullWeek(1, 'old'), { people: [person([sent(day(0, 9))], { isSample: true })], dates: [], aiEntries: [] }), NOW);
    expect(w.xp).toBe(0);
    expect(w.today.every((g) => !g.complete)).toBe(true);
  });
});

describe('tierFor', () => {
  it('starts at bronze, then climbs silver, gold, diamond', () => {
    expect(tierFor(0).tier.id).toBe('bronze');
    expect(tierFor(99).tier.id).toBe('bronze');
    expect(tierFor(100).tier.id).toBe('silver');
    expect(tierFor(180).tier.id).toBe('gold');
    expect(tierFor(330)).toMatchObject({ tier: { id: 'diamond' }, nextTier: null });
  });
});

describe('imported messages', () => {
  it('count for the week and the day by when they were added, since screenshots carry no time', () => {
    // A screenshot import today: my lines have no known time, but were added today.
    const imported: Message[] = [
      { id: 'i1', from: 'me', text: 'hey', at: day(-30), timeKnown: false, source: 'screenshot', addedAt: day(0, 9) },
      { id: 'i2', from: 'them', text: 'hi!', at: day(-30), timeKnown: false, source: 'screenshot', addedAt: day(0, 9) },
    ];
    const w = buildWeekGoals({ people: [person(imported, { id: 'a' }), person([sent(day(-1))], { id: 'b' })], dates: [], aiEntries: [] }, NOW);
    expect(w.goals.find((g) => g.id === 'conversations')).toMatchObject({ done: 2, complete: true });
    expect(w.today.find((g) => g.id === 'message')?.complete).toBe(true);
  });

  it('ignores imports from earlier weeks', () => {
    const old: Message[] = [{ id: 'o1', from: 'me', text: 'hey', at: day(-30), timeKnown: false, source: 'screenshot', addedAt: day(-9) }];
    const w = buildWeekGoals({ people: [person(old)], dates: [], aiEntries: [] }, NOW);
    expect(w.goals.find((g) => g.id === 'conversations')?.done).toBe(0);
  });
});
