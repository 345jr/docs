import {API_ORIGIN} from './apiOrigin';
import {UNAUTHORIZED_EVENT} from './privateAuth';
import {normalizeCalendarEvents} from './calendarEvents';
import type {CalendarEvent} from './calendarEvents';

const CALENDAR_EVENTS_API = `${API_ORIGIN}/docs-api/calendar/events`;

async function errorMessage(res: Response): Promise<string> {
  const data = await res.json().catch(() => null);
  return data && typeof data.error === 'string' && data.error ? data.error : `HTTP ${res.status}`;
}

function notifyUnauthorized(res: Response): void {
  if (res.status === 401 && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }
}

export async function fetchCalendarEvents(): Promise<CalendarEvent[]> {
  const res = await fetch(CALENDAR_EVENTS_API, {credentials: 'include'});
  notifyUnauthorized(res);
  if (!res.ok) throw new Error(await errorMessage(res));
  const data = await res.json();
  return normalizeCalendarEvents(data?.events);
}

export async function saveCalendarEvents(events: CalendarEvent[]): Promise<CalendarEvent[]> {
  const res = await fetch(CALENDAR_EVENTS_API, {
    method: 'POST',
    credentials: 'include',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({events}),
  });
  notifyUnauthorized(res);
  if (!res.ok) throw new Error(await errorMessage(res));
  const data = await res.json();
  return normalizeCalendarEvents(data?.events);
}
