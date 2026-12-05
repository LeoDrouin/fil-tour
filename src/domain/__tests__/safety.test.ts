import { dateModeNotifications, planNotifications } from '../notifyPlan';
import { CHECK_IN_AFTER_START, cleanPhone, endDateMode, isDateModeOn, LIVE_MAX, mapsLink, MISSED_CHECK_IN_AFTER, rescueTopics, snoozeCheckIn, startDateMode, validPhone } from '../safety';
import { readPerson } from '../reading';
import { DEFAULT_NOTIFICATIONS } from '@/state/profileStore';
import { date, msg, NOW, person } from '../testing/fixtures';
import type { DatePlan } from '../types';

const HOUR = 3600_000;
const MIN = 60_000;
const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString();

function live(d: DatePlan, now = NOW): DatePlan {
  return { ...d, safety: startDateMode(d, now) };
}

describe('date mode', () => {
  it('first asks "all good?" 2½ h after the start', () => {
    const d = live(date({ at: at(-10 * MIN) }));
    expect(isDateModeOn(d, NOW)).toBe(true);
    expect(Date.parse(d.safety!.checkInAt!)).toBe(Date.parse(d.at) + CHECK_IN_AFTER_START);
  });

  it('never asks within 30 minutes of turning it on (started late)', () => {
    const d = live(date({ at: at(-3 * HOUR) }));
    expect(Date.parse(d.safety!.checkInAt!)).toBe(NOW.getTime() + 30 * MIN);
  });

  it('keeps an earlier check-in choice and clears an old "home"', () => {
    const d = date({ at: at(0), safety: { checkIn: true, homeAt: at(-HOUR), excuseAt: at(HOUR) } });
    const s = startDateMode(d, NOW);
    expect(s.checkIn).toBe(true);
    expect(s.homeAt).toBeUndefined();
    expect(s.excuseAt).toBeUndefined();
  });

  it('turns off when home, cancelled, or 12 h on (forgotten)', () => {
    const d = live(date({ at: at(0) }));
    expect(isDateModeOn({ ...d, safety: endDateMode(d.safety!, NOW) }, NOW)).toBe(false);
    expect(isDateModeOn({ ...d, status: 'cancelled' }, NOW)).toBe(false);
    expect(isDateModeOn(d, new Date(NOW.getTime() + LIVE_MAX - MIN))).toBe(true);
    expect(isDateModeOn(d, new Date(NOW.getTime() + LIVE_MAX))).toBe(false);
    expect(isDateModeOn(date({ at: at(0) }), NOW)).toBe(false);
  });

  it('"all good" moves the next check-in later', () => {
    const d = live(date({ at: at(0) }));
    expect(Date.parse(snoozeCheckIn(d.safety!, HOUR, NOW).checkInAt!)).toBe(NOW.getTime() + HOUR);
  });

  it('builds a maps link and cleans phone numbers', () => {
    expect(mapsLink(48.8566101, 2.3522219)).toBe('https://maps.google.com/?q=48.85661,2.35222');
    expect(cleanPhone(' +33 6 12-34.56 78 ')).toBe('+33612345678');
    expect(cleanPhone('06 12 34 56 78')).toBe('0612345678');
    expect(validPhone('06 12 34 56 78')).toBe(true);
    expect(validPhone('12')).toBe(false);
    expect(validPhone('+1234567890123456')).toBe(false);
    expect(validPhone('abc')).toBe(false);
  });
});

describe('rescue topics', () => {
  it('puts what they talked about first, with their latest words, then general ones', () => {
    const p = person([msg('them', 50, 'I love hiking in the mountains'), msg('me', 40, 'I love music'), msg('them', 30, 'Just back from a trip to Japan'), msg('them', 20, 'Next trip: Lisbon!')]);
    const topics = rescueTopics(p);
    expect(topics).toHaveLength(5);
    expect(topics[0]!.id).toBe('travel');
    expect(topics[0]!.quote).toBe('Next trip: Lisbon!');
    // My own messages don't count.
    expect(topics.find((x) => x.id === 'music')?.quote).toBeUndefined();
    expect(new Set(topics.map((x) => x.id)).size).toBe(5);
  });

  it('offers general topics when there are no messages', () => {
    const topics = rescueTopics(person([]), 3);
    expect(topics).toHaveLength(3);
    expect(topics.every((x) => !x.quote && x.label)).toBe(true);
  });

  it('shortens a long quote', () => {
    const topics = rescueTopics(person([msg('them', 5, `I travel a lot ${'x'.repeat(300)}`)]));
    expect(topics[0]!.quote!.length).toBe(140);
    expect(topics[0]!.quote!.endsWith('…')).toBe(true);
  });
});

describe('date mode notifications', () => {
  const names = new Map([['p1', 'Clara']]);

  it('plans the check-in, the firmer reminder and the excuse call', () => {
    const d = live(date({ at: at(-10 * MIN) }));
    d.safety!.excuseAt = at(MIN);
    const plan = dateModeNotifications([d], names, NOW, 'Sam');
    expect(plan.map((n) => n.id).sort()).toEqual(['live-check-d1', 'live-excuse-d1', 'live-missed-d1']);
    const missed = plan.find((n) => n.id === 'live-missed-d1')!;
    expect(missed.at.getTime()).toBe(Date.parse(d.safety!.checkInAt!) + MISSED_CHECK_IN_AFTER);
    expect(missed.body).toContain('Sam');
    expect(plan.find((n) => n.id === 'live-excuse-d1')!.title).toBe('Sam');
    expect(plan.every((n) => n.path === '/date/live/d1')).toBe(true);
  });

  it('skips a check-in already gone but keeps the missed one still ahead', () => {
    const d = live(date({ at: at(-10 * MIN) }));
    d.safety!.checkInAt = at(-10 * MIN);
    const ids = dateModeNotifications([d], names, NOW).map((n) => n.id);
    expect(ids).toEqual(['live-missed-d1']);
  });

  it('nothing once home', () => {
    const d = live(date({ at: at(0) }));
    expect(dateModeNotifications([{ ...d, safety: endDateMode(d.safety!, NOW) }], names, NOW)).toEqual([]);
  });

  it('still rings when notifications are off, and replaces the old check-in', () => {
    const r = readPerson(person([msg('them', 10, 'hi')], { id: 'p1', name: 'Clara' }), [], NOW);
    const d = live(date({ at: at(-10 * MIN), safety: { checkIn: true } }));
    const off = planNotifications([r], [d], DEFAULT_NOTIFICATIONS, NOW, 'Sam');
    expect(off.map((n) => n.kind)).toEqual(['safety_live', 'safety_live']);
    const on = planNotifications([r], [d], { ...DEFAULT_NOTIFICATIONS, enabled: true, maxPerDay: 0 }, NOW, 'Sam');
    expect(on.some((n) => n.kind === 'safety_check')).toBe(false);
    // The daily cap never drops them.
    expect(on.filter((n) => n.kind === 'safety_live')).toHaveLength(2);
  });
});
