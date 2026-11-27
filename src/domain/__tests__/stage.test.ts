import { analyzeGhosting } from '../ghosting';
import { analyzeSignals } from '../signals';
import { deriveStage } from '../stage';
import { engagedThread, msg, NOW, person } from '../testing/fixtures';

const DAY = 24 * 60;

function stageOf(messages: ReturnType<typeof engagedThread>) {
  const p = person(messages);
  const s = analyzeSignals(messages, NOW);
  return deriveStage(p, s, analyzeGhosting(s, p.name), [], NOW);
}

/** The engaged thread, moved back in time by `days`. */
const aged = (days: number) => engagedThread().map((m) => ({ ...m, at: new Date(new Date(m.at).getTime() - days * DAY * 60_000).toISOString() }));

describe('deriveStage and silence', () => {
  it('keeps a lively conversation warm', () => {
    expect(['warming', 'talking']).toContain(stageOf(engagedThread()));
  });

  it('cools down after days without a message, even when they wrote last', () => {
    expect(engagedThread().at(-1)?.from).toBe('them');
    expect(stageOf(aged(5))).toBe('cooling');
    expect(stageOf(aged(14))).toBe('quiet');
  });
});

describe('engagement with few messages', () => {
  it('stays near the middle until there is enough to read', () => {
    const two = [msg('me', 60, 'Hey, how was your weekend?'), msg('them', 50, 'Amazing!! Went hiking, so beautiful 😍 what about you??'), msg('me', 40, 'Nice!'), msg('them', 30, 'Haha yes! Do you hike too? Where do you like to go??')];
    const value = analyzeSignals(two, NOW).metrics.engagement.value ?? 0;
    expect(value).toBeGreaterThan(50);
    expect(value).toBeLessThan(75);
  });
});
