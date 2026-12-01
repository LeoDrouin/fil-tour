import { Platform } from 'react-native';
import * as Calendar from 'expo-calendar';
import { t } from '@/i18n';
import { choose } from '@/ui/Confirm';
import { openOutside } from './share';

export interface CalendarEvent {
  title: string;
  start: Date;
  end: Date;
  location?: string;
  notes?: string;
}

/**
 * Opens the phone's own "new event" screen, prefilled. No calendar permission
 * is needed: the user confirms (or cancels) in the system UI.
 *
 * 'unknown' on Android: its calendar screen never says whether the event was
 * saved or cancelled, so the caller has to ask the user.
 */
export async function addToCalendar(event: CalendarEvent): Promise<'saved' | 'canceled' | 'unknown' | 'error'> {
  if (Platform.OS === 'web') return addOnComputer(event);
  try {
    const result = await Calendar.createEventInCalendarAsync(
      {
        title: event.title,
        startDate: event.start,
        endDate: event.end,
        location: event.location || undefined,
        notes: event.notes || undefined,
      },
      // Wait until the calendar screen closes (by default Android answers at once).
      { startNewActivityTask: false },
    );
    if (result.action === 'canceled') return 'canceled';
    return Platform.OS === 'android' ? 'unknown' : 'saved';
  } catch {
    return 'error';
  }
}

/* ------------------------------------------------------------ computer */

/** 20261205T180000Z */
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Text escaped for an .ics field. */
const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');

export function icsFile(event: CalendarEvent, now = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Fil//Fil//FR',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${utc(event.start)}-${Math.random().toString(36).slice(2, 10)}@fil.app`,
    `DTSTAMP:${utc(now)}`,
    `DTSTART:${utc(event.start)}`,
    `DTEND:${utc(event.end)}`,
    `SUMMARY:${icsText(event.title)}`,
    ...(event.location ? [`LOCATION:${icsText(event.location)}`] : []),
    ...(event.notes ? [`DESCRIPTION:${icsText(event.notes)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.join('\r\n') + '\r\n';
}

export function googleCalendarUrl(event: CalendarEvent): string {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: event.title, dates: `${utc(event.start)}/${utc(event.end)}` });
  if (event.location) q.set('location', event.location);
  if (event.notes) q.set('details', event.notes);
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

export function outlookCalendarUrl(event: CalendarEvent): string {
  const q = new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: event.title, startdt: event.start.toISOString(), enddt: event.end.toISOString() });
  if (event.location) q.set('location', event.location);
  if (event.notes) q.set('body', event.notes);
  return `https://outlook.live.com/calendar/0/deeplink/compose?${q.toString()}`;
}

/**
 * A computer: the user's calendar is a website (Google, Outlook) or an app
 * that opens .ics files (Apple Calendar, Outlook for Windows). Whether they
 * then saved it can't be known: 'unknown', so the caller asks.
 */
async function addOnComputer(event: CalendarEvent): Promise<'unknown' | 'canceled' | 'error'> {
  const pick = await choose({
    title: t('calendar.webTitle'),
    message: t('calendar.webBody'),
    options: [
      { value: 'google', label: t('calendar.webGoogle'), icon: 'calendar' },
      { value: 'outlook', label: t('calendar.webOutlook'), icon: 'calendar' },
      { value: 'ics', label: t('calendar.webFile'), icon: 'download' },
    ],
  });
  if (!pick) return 'canceled';
  try {
    if (pick === 'google') openOutside(googleCalendarUrl(event));
    else if (pick === 'outlook') openOutside(outlookCalendarUrl(event));
    else {
      const blob = new Blob([icsFile(event)], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'fil-date.ics';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
    return 'unknown';
  } catch {
    return 'error';
  }
}
