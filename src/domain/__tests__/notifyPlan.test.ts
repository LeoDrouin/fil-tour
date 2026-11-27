import { planNotifications, respectQuiet } from '../notifyPlan';
import { readPerson } from '../reading';
import { DEFAULT_NOTIFICATIONS } from '@/state/profileStore';
import { date, engagedThread, fadingThread, msg, NOW, person } from '../testing/fixtures';

const HOUR = 3600_000;
const prefs = { ...DEFAULT_NOTIFICATIONS, enabled: true };

describe('planNotifications', () => {
  it('schedules nothing when disabled', () => {
    const r = readPerson(person(engagedThread()), [], NOW);
    expect(planNotifications([r], [], DEFAULT_NOTIFICATIONS, NOW)).toEqual([]);
  });

  it('plans date reminders, a reply nudge and the daily brief', () => {
    const r = readPerson(person([msg('me', 200, 'hey'), msg('them', 10, 'hi! how is your day?')]), [], NOW);
    const d = date({ at: new Date(NOW.getTime() + 48 * HOUR).toISOString() });
    const plan = planNotifications([r], [d], prefs, NOW);
    const kinds = plan.map((p) => p.kind);
    expect(kinds).toContain('date_reminder');
    expect(kinds).toContain('date_day_before');
    expect(kinds).toContain('reply_nudge');
    expect(kinds).toContain('brief');
    expect(plan.every((p) => p.at.getTime() > NOW.getTime())).toBe(true);
    // sorted by time
    expect([...plan].sort((a, b) => a.at.getTime() - b.at.getTime())).toEqual(plan);
  });

  it('never schedules outside quiet hours for nudges and respects the daily cap', () => {
    const readings = ['a', 'b', 'c', 'd', 'e'].map((id) =>
      readPerson(person([msg('me', 300, 'hey'), msg('them', 10, 'hello!')], { id, name: id.toUpperCase() }), [], NOW),
    );
    const plan = planNotifications(readings, [], { ...prefs, maxPerDay: 2 }, NOW);
    const perDay = new Map<string, number>();
    plan.forEach((p) => perDay.set(p.at.toDateString(), (perDay.get(p.at.toDateString()) ?? 0) + 1));
    expect(Math.max(...perDay.values())).toBeLessThanOrEqual(2);
    plan.forEach((p) => {
      const h = p.at.getHours();
      expect(h >= prefs.quietStart || h < prefs.quietEnd).toBe(false);
    });
  });

  it('skips example people and archived people', () => {
    const sample = readPerson(person(fadingThread(), { isSample: true }), [], NOW);
    const archived = readPerson(person(engagedThread(), { id: 'x', archived: true }), [], NOW);
    const plan = planNotifications([sample, archived], [], { ...prefs, dailyBrief: false }, NOW);
    expect(plan).toEqual([]);
  });
});

describe('respectQuiet', () => {
  it('moves late-night times to the morning', () => {
    const late = new Date(2026, 8, 30, 23, 30);
    const moved = respectQuiet(late, prefs);
    expect(moved.getHours()).toBe(prefs.quietEnd);
    expect(moved.getDate()).toBe(1);
  });
});

describe('smart reply nudges', () => {
  it('names who is waiting and opens the Write screen', () => {
    const r = readPerson(person([msg('me', 200, 'hey'), msg('them', 10, 'hi! how is your day?')], { name: 'Maya' }), [], NOW);
    const nudge = planNotifications([r], [], prefs, NOW).find((n) => n.kind === 'reply_nudge');
    expect(nudge?.title).toBe('Maya is waiting on your reply');
    expect(nudge?.path).toBe(`/reply/${r.person.id}`);
  });

  it('follows up after two days of silence when the first nudge has passed', () => {
    const r = readPerson(person([msg('me', 30 * 60, 'hey'), msg('them', 20 * 60, 'so what are you up to this weekend?')], { name: 'Maya' }), [], NOW);
    const nudge = planNotifications([r], [], prefs, NOW).find((n) => n.kind === 'reply_nudge');
    expect(nudge?.title).toBe('Maya has been waiting 2 days for your reply');
  });
});

describe('date safety check-in', () => {
  it('reminds to check in two hours after the start, even with date reminders off', () => {
    const r = readPerson(person([msg('me', 60, 'hey')], { name: 'Maya' }), [], NOW);
    const start = new Date(NOW.getTime() + 5 * HOUR);
    const d = { ...date({ at: start.toISOString() }), personId: r.person.id, safety: { checkIn: true } };
    const plan = planNotifications([r], [d], { ...prefs, dateReminders: false, maxPerDay: 1 }, NOW);
    const check = plan.find((n) => n.kind === 'safety_check');
    expect(check?.at.getTime()).toBe(start.getTime() + 2 * HOUR);
    expect(check?.title).toBe('All good?');
  });

  it('plans nothing when the check-in is off or the date is cancelled', () => {
    const r = readPerson(person([msg('me', 60, 'hey')]), [], NOW);
    const at = new Date(NOW.getTime() + 5 * HOUR).toISOString();
    const off = { ...date({ at }), personId: r.person.id, safety: { checkIn: false } };
    const cancelled = { ...date({ at }), personId: r.person.id, status: 'cancelled' as const, safety: { checkIn: true } };
    expect(planNotifications([r], [off, cancelled], prefs, NOW).some((n) => n.kind === 'safety_check')).toBe(false);
  });
});
