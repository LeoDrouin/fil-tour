import { readPerson } from '../reading';
import { buildBrief } from '../brief';
import { deriveFilPresence } from '../filMood';
import { buildTimeline } from '../timeline';
import { buildInsights } from '../insights';
import { DEFAULT_STYLE } from '@/state/profileStore';
import { date, engagedThread, fadingThread, msg, NOW, person } from '../testing/fixtures';

const HOUR = 3600_000;

describe('Next Move', () => {
  it('asks the user to add messages when there are none', () => {
    const r = readPerson(person([]), [], NOW);
    expect(r.move.action).toBe('start');
    expect(r.move.cta?.kind).toBe('import');
    expect(r.stage).toBe('new');
  });

  it('suggests a date when the conversation is warm and it is my turn', () => {
    const r = readPerson(person(engagedThread()), [], NOW);
    expect(r.move.action).toBe('suggest_date');
    expect(r.move.cta).toEqual({ kind: 'reply', label: 'Ask them out', purpose: 'ask_out' });
  });

  it('prioritizes answering a direct question', () => {
    const r = readPerson(person([msg('me', 50, 'I love hiking'), msg('them', 5, 'Me too! Where do you usually go?')]), [], NOW);
    expect(r.move.action).toBe('reply_now');
    expect(r.move.detail).toContain('Where do you usually go?');
  });

  it('recommends stepping back after repeated unanswered messages', () => {
    const r = readPerson(person(fadingThread()), [], NOW);
    expect(r.move.action).toBe('stop_chasing');
    expect(r.stage === 'cooling' || r.stage === 'quiet').toBe(true);
    expect(r.move.cta?.kind).toBe('archive');
    // Already archived: no "Archive" button that would do nothing.
    const archived = readPerson(person(fadingThread(), { archived: true }), [], NOW);
    expect(archived.move.action).toBe('stop_chasing');
    expect(archived.move.cta).toBeNull();
  });

  it('recommends waiting shortly after the user wrote', () => {
    const r = readPerson(person([msg('them', 120, 'That sounds fun, tell me more!'), msg('me', 30, 'It was a whole adventure honestly')]), [], NOW);
    expect(r.move.action).toBe('wait');
  });

  it('asks to confirm a date happening within a day, and to debrief after', () => {
    const soon = date({ at: new Date(NOW.getTime() + 20 * HOUR).toISOString() });
    const r1 = readPerson(person(engagedThread()), [soon], NOW);
    expect(r1.move.action).toBe('confirm_date');
    expect(r1.stage).toBe('date_planned');

    const past = date({ at: new Date(NOW.getTime() - 5 * HOUR).toISOString() });
    const r2 = readPerson(person(engagedThread()), [past], NOW);
    expect(r2.move.action).toBe('debrief');
  });

  it('honors a pinned stage and archive', () => {
    expect(readPerson(person(engagedThread(), { stagePin: 'dating' }), [], NOW).stage).toBe('dating');
    expect(readPerson(person(engagedThread(), { archived: true }), [], NOW).stage).toBe('archived');
  });
});

describe('Daily brief, Fil presence, timeline and insights', () => {
  const warm = readPerson(person(engagedThread(), { id: 'p1', name: 'Clara' }), [], NOW);
  const fading = readPerson(person(fadingThread(), { id: 'p2', name: 'Emma' }), [], NOW);
  const upcoming = date({ id: 'd9', personId: 'p1', at: new Date(NOW.getTime() + 26 * HOUR).toISOString() });

  it('builds a prioritized brief with natural lines', () => {
    const brief = buildBrief([warm, fading], [upcoming], NOW);
    expect(brief.waitingOnYou).toBe(1);
    expect(brief.losingMomentum).toBe(1);
    expect(brief.nextDate?.person.name).toBe('Clara');
    expect(brief.items[0]?.urgency).toBeGreaterThanOrEqual(brief.items[brief.items.length - 1]?.urgency ?? 0);
    expect(brief.items.some((i) => i.title.includes('Emma'))).toBe(true);
  });

  it('gives Fil a contextual mood', () => {
    const empty = buildBrief([], [], NOW);
    expect(deriveFilPresence([], empty, [], NOW).mood).toBe('curious');
    const brief = buildBrief([warm], [upcoming], NOW);
    expect(deriveFilPresence([warm], brief, [upcoming], NOW).mood).toBe('excited');
  });

  it('builds a timeline with derived and future entries', () => {
    const t = buildTimeline(warm.person, [upcoming], warm.ghost, NOW);
    expect(t.some((e) => e.kind === 'first_message')).toBe(true);
    expect(t.some((e) => e.kind === 'planned' && e.future)).toBe(true);
    const f = buildTimeline(fading.person, [], fading.ghost, NOW);
    expect(f.some((e) => e.kind === 'slowdown')).toBe(true);
  });

  it('a moment added just now is in the past, even with the shared clock a minute behind', () => {
    const p = { ...warm.person, events: [{ id: 'e1', kind: 'note' as const, title: 'Numéros échangés', at: new Date(NOW.getTime() + 40_000).toISOString() }] };
    const entry = buildTimeline(p, [], warm.ghost, NOW).find((e) => e.id === 'e1');
    expect(entry?.future).toBe(false);
  });

  it('summarizes insights without judging', () => {
    const ins = buildInsights([warm, fading], [upcoming], DEFAULT_STYLE, NOW);
    expect(ins.hasData).toBe(true);
    expect(ins.funnel[0]?.value).toBe(2);
    expect(ins.topEngaged[0]?.name).toBe('Clara');
    expect(ins.weekActivity).toHaveLength(7);
  });
});
