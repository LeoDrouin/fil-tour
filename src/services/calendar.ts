import { Platform } from 'react-native';
import * as Calendar from 'expo-calendar';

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
  if (Platform.OS === 'web') return 'error';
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
