import { googleCalendarUrl, icsFile, outlookCalendarUrl } from '../calendar';

const event = {
  title: 'Date avec Maya',
  start: new Date('2026-12-05T18:00:00.000Z'),
  end: new Date('2026-12-05T20:00:00.000Z'),
  location: 'Le Petit Bar, 10e',
  notes: 'Un verre\npuis une balade; on verra',
};

describe('calendar on a computer', () => {
  it('writes a valid .ics event, special characters escaped', () => {
    const ics = icsFile(event, new Date('2026-12-01T10:00:00.000Z'));
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('DTSTART:20261205T180000Z\r\n');
    expect(ics).toContain('DTEND:20261205T200000Z\r\n');
    expect(ics).toContain('DTSTAMP:20261201T100000Z\r\n');
    expect(ics).toContain('SUMMARY:Date avec Maya\r\n');
    expect(ics).toContain('LOCATION:Le Petit Bar\\, 10e\r\n');
    expect(ics).toContain('DESCRIPTION:Un verre\\npuis une balade\\; on verra\r\n');
    expect(ics).toMatch(/UID:20261205T180000Z-[a-z0-9]+@fil\.app/);
  });

  it('leaves out what is empty', () => {
    const ics = icsFile({ title: 'Date', start: event.start, end: event.end });
    expect(ics).not.toContain('LOCATION');
    expect(ics).not.toContain('DESCRIPTION');
  });

  it('prefills Google Calendar and Outlook', () => {
    const g = new URL(googleCalendarUrl(event));
    expect(g.host).toBe('calendar.google.com');
    expect(g.searchParams.get('action')).toBe('TEMPLATE');
    expect(g.searchParams.get('dates')).toBe('20261205T180000Z/20261205T200000Z');
    expect(g.searchParams.get('location')).toBe('Le Petit Bar, 10e');
    expect(g.searchParams.get('details')).toBe(event.notes);
    const o = new URL(outlookCalendarUrl(event));
    expect(o.host).toBe('outlook.live.com');
    expect(o.searchParams.get('subject')).toBe('Date avec Maya');
    expect(o.searchParams.get('startdt')).toBe('2026-12-05T18:00:00.000Z');
  });
});
