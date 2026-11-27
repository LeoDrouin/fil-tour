import { fillTimes, resolveStamp } from '../stamps';

// Friday 2 October 2026, 15:00 local time.
const NOW = new Date(2026, 9, 2, 15, 0);
const local = (iso: string | undefined) => {
  const d = new Date(iso!);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

describe('resolveStamp', () => {
  it('places relative days', () => {
    expect(local(resolveStamp('today', '09:30', NOW))).toBe('10/2 09:30');
    expect(local(resolveStamp('yesterday', '21:14', NOW))).toBe('10/1 21:14');
    expect(local(resolveStamp('2026-09-28', '8:05', NOW))).toBe('9/28 08:05');
  });

  it('reads a weekday as the most recent past one', () => {
    expect(local(resolveStamp('mon', '18:00', NOW))).toBe('9/28 18:00');
    // Same weekday as today means a week ago.
    expect(local(resolveStamp('fri', '18:00', NOW))).toBe('9/25 18:00');
  });

  it('understands day labels copied from the screenshot', () => {
    expect(local(resolveStamp('Hier', '21:14', NOW))).toBe('10/1 21:14');
    expect(local(resolveStamp('aujourd’hui', '09:30', NOW))).toBe('10/2 09:30');
    expect(local(resolveStamp('Aujourd\'hui', '09:30', NOW))).toBe('10/2 09:30');
    expect(local(resolveStamp('Lundi', '18:00', NOW))).toBe('9/28 18:00');
    expect(local(resolveStamp('Monday', '18:00', NOW))).toBe('9/28 18:00');
    expect(local(resolveStamp('Lun.', '18:00', NOW))).toBe('9/28 18:00');
  });

  it('takes a lone clock as today, or yesterday when that is still ahead', () => {
    expect(local(resolveStamp(null, '14:00', NOW))).toBe('10/2 14:00');
    expect(local(resolveStamp(null, '23:00', NOW))).toBe('10/1 23:00');
  });

  it('needs a readable clock', () => {
    expect(resolveStamp('today', null, NOW)).toBeUndefined();
    expect(resolveStamp('today', 'evening', NOW)).toBeUndefined();
    expect(resolveStamp('someday', '10:00', NOW)).toBeUndefined();
    expect(resolveStamp('today', '23:00', NOW)).toBeUndefined();
  });
});

describe('fillTimes', () => {
  const at = (h: number, m: number) => new Date(2026, 9, 2, h, m).toISOString();

  it('keeps known times and spreads the others between them', () => {
    const out = fillTimes([at(10, 0), undefined, at(10, 10)], NOW);
    expect(out.map((o) => o.known)).toEqual([true, false, true]);
    expect(local(out[1]!.at)).toBe('10/2 10:05');
  });

  it('steps a minute around the known times', () => {
    const out = fillTimes([undefined, at(12, 0), undefined], NOW);
    expect(out.map((o) => local(o.at))).toEqual(['10/2 11:59', '10/2 12:00', '10/2 12:01']);
  });

  it('drops a known time that goes backwards', () => {
    const out = fillTimes([at(12, 0), at(9, 0), at(12, 30)], NOW);
    expect(out.map((o) => o.known)).toEqual([true, false, true]);
    const ms = out.map((o) => new Date(o.at).getTime());
    expect(ms[1]!).toBeGreaterThanOrEqual(ms[0]!);
    expect(ms[2]!).toBeGreaterThanOrEqual(ms[1]!);
  });

  it('never runs past now', () => {
    const out = fillTimes([at(14, 59), undefined, undefined, undefined], NOW);
    expect(new Date(out[3]!.at).getTime()).toBeLessThanOrEqual(NOW.getTime());
  });

  it('falls back to minutes ending now with no known time', () => {
    const out = fillTimes([undefined, undefined], NOW);
    expect(out.every((o) => !o.known)).toBe(true);
    expect(local(out[1]!.at)).toBe('10/2 14:59');
  });
});
