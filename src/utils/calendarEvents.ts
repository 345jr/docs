export const EVENT_TITLE_MAX = 24;
export const EVENT_TEXT_MAX = 80;
export const EVENT_ICON_MAX = 40;
export const EVENT_PRESETS_MAX = 200;
export const EVENT_ASSIGNMENTS_MAX = 1000;
export const DEFAULT_EVENT_ICON = 'sparkles';

export type CalendarEventPreset = {
  id: string;
  title: string;
  text: string;
  icon: string;
};

export type CalendarEventAssignment = {
  id: string;
  date: string;
  presetId: string;
};

export type CalendarEventData = {
  presets: CalendarEventPreset[];
  assignments: CalendarEventAssignment[];
};

export type CalendarEvent = {
  id: string;
  date: string;
  presetId: string;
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

export function emptyCalendarEventData(): CalendarEventData {
  return {presets: [], assignments: []};
}

function normalizePresets(value: unknown): CalendarEventPreset[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const presets: CalendarEventPreset[] = [];
  for (const raw of value) {
    if (presets.length >= EVENT_PRESETS_MAX) break;
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const text = typeof item.text === 'string' ? item.text.trim() : '';
    const icon = typeof item.icon === 'string' ? item.icon.trim() : '';
    if (!id || id.length > 64 || seen.has(id)) continue;
    if (!title || title.length > EVENT_TITLE_MAX) continue;
    if (text.length > EVENT_TEXT_MAX) continue;
    if (icon.length > EVENT_ICON_MAX) continue;
    seen.add(id);
    presets.push({id, title, text, icon: icon || DEFAULT_EVENT_ICON});
  }
  return presets;
}

function normalizeAssignments(value: unknown, presets: CalendarEventPreset[]): CalendarEventAssignment[] {
  if (!Array.isArray(value)) return [];
  const presetIds = new Set(presets.map((preset) => preset.id));
  const seen = new Set<string>();
  const seenPairs = new Set<string>();
  const assignments: CalendarEventAssignment[] = [];
  for (const raw of value) {
    if (assignments.length >= EVENT_ASSIGNMENTS_MAX) break;
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const date = typeof item.date === 'string' ? item.date.trim() : '';
    const presetId = typeof item.presetId === 'string' ? item.presetId.trim() : '';
    if (!id || id.length > 64 || seen.has(id)) continue;
    if (!isCalendarDate(date) || !presetIds.has(presetId)) continue;
    const pair = `${date}\u0000${presetId}`;
    if (seenPairs.has(pair)) continue;
    seen.add(id);
    seenPairs.add(pair);
    assignments.push({id, date, presetId});
  }
  return assignments;
}

export function normalizeCalendarEventData(value: unknown): CalendarEventData {
  if (!value || typeof value !== 'object') return emptyCalendarEventData();
  const item = value as Record<string, unknown>;
  const presets = normalizePresets(item.presets);
  const assignments = normalizeAssignments(item.assignments, presets);
  return {presets, assignments};
}

export function resolveCalendarEvents(data: CalendarEventData): CalendarEvent[] {
  const presets = new Map(data.presets.map((preset) => [preset.id, preset]));
  const events: CalendarEvent[] = [];
  for (const assignment of data.assignments) {
    const preset = presets.get(assignment.presetId);
    if (!preset) continue;
    events.push({
      id: assignment.id,
      date: assignment.date,
      presetId: preset.id,
      title: preset.title,
      text: preset.text,
      icon: preset.icon,
    });
  }
  return events;
}

export function countPresetUsage(assignments: CalendarEventAssignment[], presetId: string): number {
  let count = 0;
  for (const assignment of assignments) {
    if (assignment.presetId === presetId) count += 1;
  }
  return count;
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
