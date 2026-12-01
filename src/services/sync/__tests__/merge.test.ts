import { deepEqual, merge3, type Json } from '../merge';

const rec = (id: string, extra: Record<string, Json> = {}) => ({ id, ...extra });

describe('merge3', () => {
  it('takes the side that changed', () => {
    expect(merge3({ a: 1 }, { a: 1 }, { a: 2 })).toEqual({ a: 2 });
    expect(merge3({ a: 1 }, { a: 3 }, { a: 1 })).toEqual({ a: 3 });
    expect(merge3({ a: 1 }, { a: 3 }, { a: 3 })).toEqual({ a: 3 });
  });

  it('keeps changes made to different fields on each side', () => {
    expect(merge3({ name: 'Maya', notes: '' }, { name: 'Maya B.', notes: '' }, { name: 'Maya', notes: 'Likes jazz' })).toEqual({ name: 'Maya B.', notes: 'Likes jazz' });
  });

  it('settles a real conflict with the record updated last', () => {
    const base = { id: 'p1', name: 'Maya', updatedAt: '2026-12-01T10:00:00.000Z' };
    const local = { id: 'p1', name: 'Maya L', updatedAt: '2026-12-01T10:05:00.000Z' };
    const remote = { id: 'p1', name: 'Maya R', updatedAt: '2026-12-01T10:09:00.000Z' };
    expect(merge3(base, local, remote)).toEqual(remote);
    expect(merge3(base, { ...local, updatedAt: '2026-12-01T10:10:00.000Z' }, remote)).toEqual({ ...local, updatedAt: '2026-12-01T10:10:00.000Z' });
  });

  it('without timestamps, the preferred side wins a conflict', () => {
    expect(merge3({ a: 1 }, { a: 2 }, { a: 3 }, 'local')).toEqual({ a: 2 });
    expect(merge3({ a: 1 }, { a: 2 }, { a: 3 }, 'remote')).toEqual({ a: 3 });
  });

  it('merges lists of records one by one: added on each side, deleted on one side', () => {
    const base = [rec('a'), rec('b'), rec('c')];
    const local = [rec('a'), rec('c'), rec('l1')]; // b deleted, l1 added
    const remote = [rec('a'), rec('b'), rec('c'), rec('r1')]; // r1 added
    expect(merge3(base, local, remote)).toEqual([rec('a'), rec('c'), rec('r1'), rec('l1')]);
  });

  it('keeps a record deleted on one side but edited on the other', () => {
    const base = [rec('a', { text: 'hi' })];
    expect(merge3(base, [], [rec('a', { text: 'hello' })])).toEqual([rec('a', { text: 'hello' })]);
    expect(merge3(base, [rec('a', { text: 'hello' })], [])).toEqual([rec('a', { text: 'hello' })]);
  });

  it('places records only the other side has right after their neighbour there', () => {
    // New people go on top on the other device; new messages after the last common one.
    expect(merge3([rec('x')], [rec('l'), rec('x')], [rec('r'), rec('x')])).toEqual([rec('r'), rec('l'), rec('x')]);
    expect(merge3([rec('m1')], [rec('m1'), rec('m2')], [rec('m1'), rec('m3')])).toEqual([rec('m1'), rec('m3'), rec('m2')]);
  });

  it('merges inside records changed on both sides (messages added on each device)', () => {
    const base = { id: 'p', updatedAt: '1', messages: [rec('m1')] };
    const local = { id: 'p', updatedAt: '2', messages: [rec('m1'), rec('m2')] };
    const remote = { id: 'p', updatedAt: '3', messages: [rec('m1'), rec('m3')] };
    const out = merge3(base, local, remote) as { messages: Json[] };
    expect(out.messages.map((m) => (m as { id: string }).id).sort()).toEqual(['m1', 'm2', 'm3']);
  });

  it('merges plain lists as sets', () => {
    expect(merge3(['a', 'b'], ['a', 'b', 'c'], ['b', 'd'])).toEqual(['b', 'c', 'd']);
    expect(merge3([], ['x'], ['x', 'y'])).toEqual(['x', 'y']);
  });

  it('handles a key removed on one side and untouched on the other', () => {
    expect(merge3({ a: 1, b: 2 }, { a: 1 }, { a: 1, b: 2 })).toEqual({ a: 1 });
    expect(merge3({ a: 1, b: 2 }, { a: 5 }, { a: 1, b: 2 })).toEqual({ a: 5 });
    expect(merge3({ a: 1, b: 2 }, { a: 1 }, { a: 1, b: 3 })).toEqual({ a: 1, b: 3 });
  });

  it('with no base (a device joining), keeps everything from both sides', () => {
    const out = merge3(undefined, { people: [rec('l')], x: 1 }, { people: [rec('r')], x: 2 }, 'remote') as { people: Json[]; x: number };
    expect(out.people).toEqual([rec('r'), rec('l')]);
    expect(out.x).toBe(2);
  });

  it('deepEqual ignores keys set to undefined', () => {
    expect(deepEqual({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(deepEqual([1, { a: [2] }], [1, { a: [2] }])).toBe(true);
    expect(deepEqual([1], [1, 2])).toBe(false);
  });
});
