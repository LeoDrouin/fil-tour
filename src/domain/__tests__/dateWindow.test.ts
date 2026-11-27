import { readPerson } from '../reading';
import { buildBrief } from '../brief';
import { analyzeSignals } from '../signals';
import { dateWhenLabel, isLiveDate, isUpcomingDate, needsDebrief } from '../dateWindow';
import { date, engagedThread, msg, NOW, person } from '../testing/fixtures';

const HOUR = 3600_000;
const iso = (offsetH: number) => new Date(NOW.getTime() + offsetH * HOUR).toISOString();

describe('Date window', () => {
  it('treats a date that just started as happening now, not as needing a debrief', () => {
    const d = date({ at: iso(-1) });
    expect(isUpcomingDate(d, NOW)).toBe(true);
    expect(isLiveDate(d, NOW)).toBe(true);
    expect(needsDebrief(d, NOW)).toBe(false);
    expect(dateWhenLabel(d, NOW)).toBe('happening now');

    const r = readPerson(person(engagedThread()), [d], NOW);
    expect(r.stage).toBe('date_planned');
    expect(r.move.headline).toBe('Enjoy your date');
    const brief = buildBrief([r], [d], NOW);
    expect(brief.nextDate?.label).toBe('happening now');
  });

  it('asks for a debrief once the date is over', () => {
    const d = date({ at: iso(-3) });
    expect(needsDebrief(d, NOW)).toBe(true);
    const r = readPerson(person(engagedThread()), [d], NOW);
    expect(r.move.action).toBe('debrief');
    expect(buildBrief([r], [d], NOW).nextDate).toBeNull();
  });

  it('suggests a second date a few days after a good first one', () => {
    const done = date({ at: iso(-6 * 24), status: 'done', debrief: { vibe: 4, again: 'yes', notes: '', at: iso(-6 * 24) } });
    const thread = engagedThread();
    expect(readPerson(person(thread), [done], NOW).move.action).toBe('suggest_date');
    const notAgain = { ...done, debrief: { vibe: 2 as const, again: 'no' as const, notes: '', at: done.at } };
    expect(readPerson(person(thread), [notAgain], NOW).move.action).not.toBe('suggest_date');
  });
});

describe('Initiative', () => {
  it('does not count a late reply as starting the conversation', () => {
    // They ask, I answer a day later, three times over: they never "restart",
    // but I do not either. I am just replying.
    const s = analyzeSignals(
      [
        msg('them', 4000, 'Hey! How was your weekend?'),
        msg('me', 2600, 'Great, went climbing. Yours?'),
        msg('them', 2580, 'Lazy and perfect. Climbing where?'),
        msg('me', 1200, 'At the gym near the station'),
        msg('them', 1190, 'Oh I know it! Do you go often?'),
        msg('me', 10, 'Twice a week'),
      ],
      NOW,
    );
    expect(s.initiativeShare).toBeNull();
    expect(s.metrics.initiative.value).toBeNull();
  });

  it('counts writing again after your own message went unanswered', () => {
    const s = analyzeSignals(
      [
        msg('them', 5000, 'Morning! Good luck with the presentation'),
        msg('them', 4000, 'How did it go?'),
        msg('me', 3990, 'Really well, thanks!'),
        msg('them', 2500, 'Free for coffee this week?'),
        msg('me', 2490, 'Yes, Thursday?'),
        msg('me', 1000, 'Still on for Thursday?'),
        msg('them', 990, 'Yes!'),
        msg('them', 200, 'See you at 6'),
      ],
      NOW,
    );
    expect(s.initiativeShare).not.toBeNull();
    expect(s.initiativeShare).toBeGreaterThan(0.5);
  });
});
