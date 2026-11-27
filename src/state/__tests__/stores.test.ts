import { usePeopleStore } from '../peopleStore';
import { useDatesStore } from '../datesStore';
import { useHistoryStore } from '../historyStore';
import { useProfileStore, favoriteStyle } from '../profileStore';
import { addSamplePerson, deleteAllData, deletePerson } from '../actions';
import { saveImport } from '@/features/import/saveImport';
import type { ReplyStyle } from '@/domain/types';

jest.mock('@/services/images', () => ({ deleteStoredPhoto: jest.fn(), deleteAllStoredPhotos: jest.fn() }));

beforeEach(async () => {
  await deleteAllData();
});

describe('people store', () => {
  it('adds, edits, archives and deletes a person with a matched event', () => {
    const id = usePeopleStore.getState().addPerson({ name: '  Sarah ', source: 'tinder' });
    let p = usePeopleStore.getState().people.find((x) => x.id === id);
    expect(p?.name).toBe('Sarah');
    expect(p?.events[0]?.kind).toBe('matched');

    usePeopleStore.getState().updatePerson(id, { name: 'Sarah K', notes: 'Met at a concert' });
    usePeopleStore.getState().setArchived(id, true);
    p = usePeopleStore.getState().people.find((x) => x.id === id);
    expect(p).toMatchObject({ name: 'Sarah K', notes: 'Met at a concert', archived: true });

    usePeopleStore.getState().setChannel(id, 'whatsapp');
    p = usePeopleStore.getState().people.find((x) => x.id === id);
    expect(p?.events.some((e) => e.kind === 'number_shared')).toBe(true);
  });

  it('dedupes overlapping imports (screenshots often overlap)', () => {
    const id = usePeopleStore.getState().addPerson({ name: 'Ana', source: 'hinge' });
    const first = saveImport({ target: { kind: 'existing', personId: id }, source: 'screenshot', lines: [{ from: 'them', text: 'Hi!' }, { from: 'me', text: 'Hey Ana' }] });
    const second = saveImport({ target: { kind: 'existing', personId: id }, source: 'screenshot', lines: [{ from: 'me', text: 'hey  ana' }, { from: 'them', text: 'How are you?' }] });
    expect(first.added).toBe(2);
    expect(second.added).toBe(1);
    expect(usePeopleStore.getState().people.find((p) => p.id === id)?.messages).toHaveLength(3);
  });

  it('spots the same message read differently from another screenshot', () => {
    const id = usePeopleStore.getState().addPerson({ name: 'Camille', source: 'hinge' });
    const save = (lines: { from: 'me' | 'them'; text: string }[]) => saveImport({ target: { kind: 'existing', personId: id }, source: 'screenshot', lines });
    save([{ from: 'me', text: 'Je te jure, c’était une urgence fromagère' }, { from: 'them', text: 'Haha non mais ton histoire 😂' }]);
    const again = save([
      { from: 'me', text: "Je te jure, c'était une urgence fromagère !" },
      { from: 'them', text: 'Haha non mais ton histoire 😆' },
      { from: 'them', text: 'Tu grimpes ?' },
    ]);
    expect(again.added).toBe(1);
    expect(usePeopleStore.getState().people.find((p) => p.id === id)?.messages).toHaveLength(3);
  });

  it('keeps emoji-only messages apart', () => {
    const id = usePeopleStore.getState().addPerson({ name: 'Ana', source: 'hinge' });
    const r = saveImport({ target: { kind: 'existing', personId: id }, source: 'screenshot', lines: [{ from: 'them', text: '😂' }, { from: 'them', text: '🔥' }] });
    expect(r.added).toBe(2);
  });

  it('skips a cut-off copy of a saved message, and completes a saved cut-off one', () => {
    const id = usePeopleStore.getState().addPerson({ name: 'Camille', source: 'hinge' });
    const save = (lines: { from: 'me' | 'them'; text: string }[]) => saveImport({ target: { kind: 'existing', personId: id }, source: 'screenshot', lines });
    save([{ from: 'them', text: 'Haha non mais ton histoire de raclette à 3h du mat' }, { from: 'me', text: '…mais sinon tu fais quoi ce week-end ?' }]);
    // Seen cut this time: already saved in full.
    expect(save([{ from: 'them', text: '…raclette à 3h du mat' }]).added).toBe(0);
    // Seen in full this time: the saved fragment is completed, not duplicated.
    expect(save([{ from: 'me', text: 'Bon, mais sinon tu fais quoi ce week-end ?' }]).added).toBe(0);
    const texts = usePeopleStore.getState().people.find((p) => p.id === id)?.messages.map((m) => m.text);
    expect(texts).toEqual(['Haha non mais ton histoire de raclette à 3h du mat', 'Bon, mais sinon tu fais quoi ce week-end ?']);
  });

  it('creates a new person from an import and saves memories once', () => {
    const r = saveImport({
      target: { kind: 'new', name: 'Léa', source: 'bumble' },
      source: 'paste',
      lines: [{ from: 'them', text: 'I study architecture', at: '2026-09-01T10:00:00.000Z' }],
      memories: [{ text: 'Studies architecture', category: 'work' }, { text: 'studies  architecture', category: 'work' }],
    });
    const p = usePeopleStore.getState().people.find((x) => x.id === r.personId);
    expect(p?.name).toBe('Léa');
    expect(p?.messages[0]?.timeKnown).toBe(true);
    expect(p?.memories).toHaveLength(1);
    expect(r.remembered).toBe(1);
  });

  it('edits, stars and removes memories', () => {
    const id = usePeopleStore.getState().addPerson({ name: 'Mo', source: 'irl' });
    usePeopleStore.getState().addMemories(id, [{ text: 'Loves sushi', category: 'food' }]);
    const mem = usePeopleStore.getState().people[0]?.memories[0];
    expect(mem).toBeDefined();
    if (!mem) return;
    usePeopleStore.getState().updateMemory(id, mem.id, { important: true, text: 'Loves sushi, hates olives' });
    expect(usePeopleStore.getState().people[0]?.memories[0]).toMatchObject({ important: true, text: 'Loves sushi, hates olives' });
    usePeopleStore.getState().removeMemory(id, mem.id);
    expect(usePeopleStore.getState().people[0]?.memories).toHaveLength(0);
  });
});

describe('cascading deletes', () => {
  it('deleting a person removes their dates and AI history', () => {
    const id = usePeopleStore.getState().addPerson({ name: 'Kim', source: 'hinge' });
    useDatesStore.getState().addDate({ personId: id, at: new Date().toISOString(), activity: 'Drinks', place: '', notes: '' });
    useHistoryStore.getState().log({ kind: 'reply', title: 'x', personId: id, texts: ['hi'] });
    useHistoryStore.getState().toggleFavorite('hi', id);
    deletePerson(id);
    expect(usePeopleStore.getState().people).toHaveLength(0);
    expect(useDatesStore.getState().dates).toHaveLength(0);
    expect(useHistoryStore.getState().entries).toHaveLength(0);
    expect(useHistoryStore.getState().favorites).toHaveLength(0);
  });

  it('delete everything resets onboarding and data', async () => {
    useProfileStore.getState().update({ name: 'Leo' });
    useProfileStore.getState().completeOnboarding();
    addSamplePerson();
    await deleteAllData();
    expect(useProfileStore.getState().profile.onboardedAt).toBeUndefined();
    expect(usePeopleStore.getState().people).toHaveLength(0);
  });
});

describe('dates store', () => {
  it('creates, edits, cancels, restores and completes a date', () => {
    const id = useDatesStore.getState().addDate({ personId: 'p', at: '2026-10-02T19:30:00.000Z', activity: 'Drinks', place: 'Bar', notes: '' });
    useDatesStore.getState().updateDate(id, { place: 'Rooftop' });
    useDatesStore.getState().cancelDate(id);
    expect(useDatesStore.getState().dates[0]).toMatchObject({ status: 'cancelled', place: 'Rooftop' });
    useDatesStore.getState().restoreDate(id);
    useDatesStore.getState().completeDate(id, { vibe: 5, again: 'yes', notes: 'Great' });
    expect(useDatesStore.getState().dates[0]).toMatchObject({ status: 'done', debrief: { vibe: 5, again: 'yes' } });
  });
});

describe('style learning', () => {
  it('learns the favorite reply style from picks', () => {
    const s = useProfileStore.getState();
    expect(favoriteStyle(s.profile.style)).toBeNull();
    const picks: ReplyStyle[] = ['playful', 'playful', 'bold', 'playful'];
    picks.forEach((st) => useProfileStore.getState().recordPick(st));
    expect(favoriteStyle(useProfileStore.getState().profile.style)).toBe('playful');
  });

  it('lets thumbs down pull a style out of favorite', () => {
    const picks: ReplyStyle[] = ['playful', 'playful', 'bold', 'safe'];
    picks.forEach((st) => useProfileStore.getState().recordPick(st));
    useProfileStore.getState().recordDislike('playful');
    useProfileStore.getState().recordDislike('playful');
    // playful: 2 picks - 2 dislikes = 0; bold and safe are tied at 1.
    expect(favoriteStyle(useProfileStore.getState().profile.style)).not.toBe('playful');
    useProfileStore.getState().recordDislike('bold');
    useProfileStore.getState().recordDislike('safe');
    expect(favoriteStyle(useProfileStore.getState().profile.style)).toBeNull();
  });

  it('the example person is added once and is clearly flagged', () => {
    const a = addSamplePerson();
    const b = addSamplePerson();
    expect(a).toBe(b);
    expect(usePeopleStore.getState().people.filter((p) => p.isSample)).toHaveLength(1);
  });
});

describe('added messages', () => {
  it('are stamped with when they were added, keeping their own time', () => {
    const id = usePeopleStore.getState().addPerson({ name: 'Ana', source: 'hinge' });
    const before = Date.now();
    usePeopleStore.getState().addMessages(id, [{ id: 's1', from: 'me', text: 'hello there', at: '2020-01-01T10:00:00.000Z', timeKnown: false, source: 'screenshot' }]);
    const m = usePeopleStore.getState().people.find((p) => p.id === id)?.messages[0];
    expect(m?.at).toBe('2020-01-01T10:00:00.000Z');
    expect(new Date(m?.addedAt ?? 0).getTime()).toBeGreaterThanOrEqual(before);
  });
});
