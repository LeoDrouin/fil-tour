import { parseConversation, toMessages, UNKNOWN_SPEAKER } from '../parser';

describe('parseConversation', () => {
  it('parses "Name: text" transcripts and guesses the user', () => {
    const r = parseConversation('Maya: haha he is mine!\nMe: what kind of dog?\nMaya: a very dramatic spaniel');
    expect(r.speakers).toEqual(['Maya', 'Me']);
    expect(r.guessedMe).toBe('Me');
    expect(r.lines).toHaveLength(3);
    expect(r.timed).toBe(false);
  });

  it('parses Android WhatsApp exports with dates, day-first by default', () => {
    const r = parseConversation('12/03/2026, 21:14 - Sarah: Hey!\n12/03/2026, 21:20 - Leo: Hi Sarah\nhow are you?');
    expect(r.timed).toBe(true);
    expect(r.lines[1]?.text).toBe('Hi Sarah\nhow are you?');
    const d = new Date(r.lines[0]?.at ?? '');
    expect(d.getDate()).toBe(12);
    expect(d.getMonth()).toBe(2);
    expect(d.getHours()).toBe(21);
  });

  it('detects month-first dates and 12h clocks (iOS format)', () => {
    const r = parseConversation('[3/14/26, 9:05:10 PM] Sam: pi day!\n[3/14/26, 9:07:00 PM] You: nerd');
    const d = new Date(r.lines[0]?.at ?? '');
    expect(d.getMonth()).toBe(2);
    expect(d.getDate()).toBe(14);
    expect(d.getHours()).toBe(21);
    expect(r.guessedMe).toBe('You');
  });

  it('keeps unlabeled text as unknown-speaker lines instead of guessing', () => {
    const r = parseConversation('hey you\nhow was the concert');
    expect(r.speakers).toEqual([]);
    expect(r.lines.every((l) => l.speaker === UNKNOWN_SPEAKER)).toBe(true);
  });

  it('skips system lines and empty input gracefully', () => {
    expect(parseConversation('').lines).toHaveLength(0);
    const r = parseConversation('12/03/2026, 21:14 - Messages and calls are end-to-end encrypted.\n12/03/2026, 21:15 - Ana: <Media omitted>\n12/03/2026, 21:16 - Ana: hola');
    expect(r.lines.map((l) => l.text)).toEqual(['hola']);
  });

  it('does not treat URLs or long sentences as speakers', () => {
    const r = parseConversation('Check this https://example.com/a\nThe thing I wanted to say is this: nothing');
    expect(r.speakers).toEqual([]);
  });
});

describe('toMessages', () => {
  it('maps the chosen speaker to "me" and orders untimed lines', () => {
    const now = new Date('2026-09-30T12:00:00Z');
    const r = parseConversation('A: one\nB: two\nA: three');
    const msgs = toMessages(r.lines, 'B', now);
    expect(msgs.map((m) => m.from)).toEqual(['them', 'me', 'them']);
    expect(msgs.every((m) => !m.timeKnown)).toBe(true);
    expect(new Date(msgs[2]?.at ?? '').getTime()).toBeGreaterThan(new Date(msgs[0]?.at ?? '').getTime());
  });
});
