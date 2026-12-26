const STORAGE_KEY = 'docs-whiteboard-collapsed-groups-v1';

export function readCollapsedGroups(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return new Set();
    return new Set(data.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set();
  }
}

export function writeCollapsedGroups(ids: Set<string>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
  } catch {}
}
