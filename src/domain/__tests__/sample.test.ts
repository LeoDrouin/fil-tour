import { readPerson } from '../reading';
import { buildSamplePerson } from '@/state/sample';
import type { Person } from '../types';

describe('the example person', () => {
  it('reads as a coherent, engaged conversation with a date opportunity', () => {
    const now = new Date();
    const input = buildSamplePerson(now);
    const person: Person = {
      id: 'sample',
      name: input.name,
      source: input.source,
      channel: input.channel ?? input.source,
      archived: false,
      notes: input.notes ?? '',
      messages: input.messages ?? [],
      memories: input.memories ?? [],
      events: input.events ?? [],
      hue: 0,
      isSample: true,
      createdAt: input.createdAt ?? now.toISOString(),
      updatedAt: now.toISOString(),
    };
    const r = readPerson(person, [], now);
    expect(r.move.action).toBe('suggest_date');
    expect(r.signals.health === 'thriving' || r.signals.health === 'healthy').toBe(true);
    expect(r.ghost.level === 'low' || r.ghost.level === 'watch').toBe(true);
    expect(r.signals.momentum === 'rising' || r.signals.momentum === 'steady').toBe(true);
  });
});
