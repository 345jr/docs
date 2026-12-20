import type {BoardSummary} from '../types/boardTypes';
import {readBoard} from './boardClient';
import {findSceneIssue} from './boardValidate';

const STORAGE_KEY = 'docs-whiteboard-health-v1';

type HealthEntry = {
  stamp: string;
  issue: string | null;
};

type HealthCache = Record<string, HealthEntry>;

function stampOf(board: BoardSummary): string {
  return `${board.updated_at}|${board.size}`;
}

function loadCache(): HealthCache {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
    const cache: HealthCache = {};
    for (const [path, entry] of Object.entries(data)) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const {stamp, issue} = entry as {stamp?: unknown; issue?: unknown};
      if (typeof stamp !== 'string') continue;
      if (issue !== null && typeof issue !== 'string') continue;
      cache[path] = {stamp, issue: issue ?? null};
    }
    return cache;
  } catch {
    return {};
  }
}

function saveCache(cache: HealthCache): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {}
}

export function boardHealthSnapshot(boards: readonly BoardSummary[]): {
  issues: Record<string, string>;
  stale: BoardSummary[];
} {
  const cache = loadCache();
  const issues: Record<string, string> = {};
  const stale: BoardSummary[] = [];
  const known = new Set<string>();
  for (const board of boards) {
    known.add(board.path);
    const entry = cache[board.path];
    if (entry && entry.stamp === stampOf(board)) {
      if (entry.issue) issues[board.path] = entry.issue;
    } else {
      stale.push(board);
    }
  }
  let pruned = false;
  for (const path of Object.keys(cache)) {
    if (!known.has(path)) {
      delete cache[path];
      pruned = true;
    }
  }
  if (pruned) saveCache(cache);
  return {issues, stale};
}

export async function checkBoardHealth(board: BoardSummary): Promise<string | null> {
  const payload = await readBoard(board.path, 'ref');
  const issue = findSceneIssue(payload.content);
  const value = issue ? `${issue.message}：${issue.detail}` : null;
  const cache = loadCache();
  cache[board.path] = {stamp: stampOf(board), issue: value};
  saveCache(cache);
  return value;
}
