export const EVENT_TITLE_MAX = 24;
export const EVENT_TEXT_MAX = 80;
export const EVENT_ICON_MAX = 40;
export const DEFAULT_EVENT_ICON = 'sparkles';

export type CalendarEvent = {
  id: string;
  date: string;
  title: string;
  text: string;
  icon: string;
};

export type CalendarEventGroup = {
  date: string;
  events: CalendarEvent[];
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isCalendarDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  );
}

export function createEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `event-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeCalendarEvents(value: unknown): CalendarEvent[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const events: CalendarEvent[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const date = typeof item.date === 'string' ? item.date.trim() : '';
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const text = typeof item.text === 'string' ? item.text.trim() : '';
    const icon = typeof item.icon === 'string' ? item.icon.trim() : '';
    if (!id || id.length > 64 || seen.has(id)) continue;
    if (!isCalendarDate(date) || !title || title.length > EVENT_TITLE_MAX) continue;
    if (text.length > EVENT_TEXT_MAX) continue;
    if (icon.length > EVENT_ICON_MAX) continue;
    seen.add(id);
    events.push({id, date, title, text, icon: icon || DEFAULT_EVENT_ICON});
  }
  return events;
}

export function groupEventsByDate(events: CalendarEvent[]): CalendarEventGroup[] {
  const groups = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const list = groups.get(event.date);
    if (list) list.push(event);
    else groups.set(event.date, [event]);
  }
  return Array.from(groups.entries())
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, list]) => ({date, events: list}));
}

export function eventDateLabel(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${year}年${month}月${day}日`;
}

export function eventMonthDayLabel(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return `${month}月${day}日`;
}

export function weekdayIndex(date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  return (new Date(year, month - 1, day).getDay() + 6) % 7;
}
