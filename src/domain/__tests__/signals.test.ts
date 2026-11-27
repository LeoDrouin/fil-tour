import { analyzeSignals } from '../signals';
import { analyzeGhosting } from '../ghosting';
import { engagedThread, fadingThread, msg, NOW } from '../testing/fixtures';

describe('analyzeSignals', () => {
  it('handles an empty conversation without throwing', () => {
    const s = analyzeSignals([], NOW);
    expect(s.count).toBe(0);
    expect(s.health).toBe('new');
    expect(s.metrics.engagement.value).toBeNull();
    expect(s.whoseTurn).toBeNull();
  });

  it('reads an engaged conversation as engaged and healthy', () => {
    const s = analyzeSignals(engagedThread(), NOW);
    expect(s.timed).toBe(true);
    expect(s.whoseTurn).toBe('me');
    expect(s.metrics.engagement.value).toBeGreaterThanOrEqual(60);
    expect(s.theirReplyMins).toBeLessThanOrEqual(60);
    expect(['thriving', 'healthy']).toContain(s.health);
    expect(s.series.length).toBeGreaterThanOrEqual(2);
  });

  it('detects slowing, shortening replies and trailing messages', () => {
    const s = analyzeSignals(fadingThread(), NOW);
    expect(s.whoseTurn).toBe('them');
    expect(s.myTrailing).toBe(2);
    expect(s.lengthTrend).toBe('shorter');
    expect(s.replyTrend).toBe('slower');
    expect(['cooling', 'stalled']).toContain(s.momentum);
  });

  it('lists their unanswered questions when it is my turn', () => {
    const s = analyzeSignals([msg('me', 30, 'I just got back from Lisbon'), msg('them', 10, 'No way! Did you see the tiles? Where did you stay?')], NOW);
    expect(s.unansweredFromThem).toEqual(['Did you see the tiles? Where did you stay?']);
  });

  it('does not invent timing signals from untimed screenshot messages', () => {
    const s = analyzeSignals([msg('me', 3, 'hi', false), msg('them', 2, 'hey!', false), msg('me', 1, 'how are you?', false)], NOW);
    expect(s.timed).toBe(false);
    expect(s.silenceHours).toBeNull();
    expect(s.theirReplyMins).toBeNull();
  });
});

describe('analyzeGhosting', () => {
  it('uses hedged language and never claims certainty', () => {
    const g = analyzeGhosting(analyzeSignals(fadingThread(), NOW), 'Emma');
    expect(['elevated', 'high']).toContain(g.level);
    const all = [g.status, ...g.reasons, g.action.detail].join(' ').toLowerCase();
    expect(all).not.toMatch(/is ghosting|ghosted you/);
    expect(g.status).toMatch(/suggests|appears/);
    expect(g.reasons.length).toBeGreaterThan(1);
  });

  it('reads an engaged conversation as low risk', () => {
    const g = analyzeGhosting(analyzeSignals(engagedThread(), NOW), 'Emma');
    expect(g.level).toBe('low');
    expect(g.action.title).toBe('Your move');
  });

  it('reports unknown when there is not enough data', () => {
    const g = analyzeGhosting(analyzeSignals([msg('me', 5, 'hey')], NOW), 'Emma');
    expect(g.level).toBe('unknown');
  });
});
