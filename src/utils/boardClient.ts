import type {
  BoardPatch,
  Scene,
} from '../utils/boardPatch';
import type {
  BoardGroup,
  BoardInfo,
  BoardLayout,
  BoardPayload,
  BoardSummary,
  CallOptions,
  CreateBoardArgs,
  RenameBoardArgs,
} from '../types/boardTypes';
import type {
  HistoryDeletedPage,
  HistoryDiff,
  HistoryEntriesPage,
  HistoryFilter,
  HistoryHint,
  HistoryPage,
  HistoryReadResult,
  HistoryStats,
  RestoreResult,
  TrashPage,
} from '../types/boardHistoryTypes';
import {API_ORIGIN} from './apiOrigin';
import {applyLayoutToBoards, normalizeGroups} from './boardLayout';
import {UNAUTHORIZED_EVENT} from './privateAuth';

const API = `${API_ORIGIN}/docs-api/boards`;

export class ConflictError extends Error {
  readonly rev: number;
  readonly code?: string;

  constructor(rev: number, code?: string) {
    super('这份白板在别处被修改过');
    this.name = 'ConflictError';
    this.rev = rev;
    this.code = code;
  }
}

export class BoardApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'BoardApiError';
    this.status = status;
    this.code = code;
  }
}

async function call(path: string, options: CallOptions = {}): Promise<any> {
  const headers = {...(options.headers || {})};
  if (options.body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API}${path}`, {
    method: options.method || 'GET',
    credentials: 'include',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    if (res.status === 409 && typeof data.rev === 'number') {
      throw new ConflictError(data.rev, data.code);
    }
    throw new BoardApiError(data.error || `HTTP ${res.status}`, res.status, data.code);
  }
  return data;
}

export async function fetchBoards(): Promise<{
  boards: BoardSummary[];
  groups: BoardGroup[];
}> {
  const data = await call('');
  const groups = normalizeGroups(data.groups);
  const rawLayout = data.layout;
  if (!rawLayout) return {boards: data.boards || [], groups};
  const layout: BoardLayout = {
    groups: normalizeGroups(rawLayout.groups),
    members: rawLayout.members || [],
    featured: rawLayout.featured || [],
  };
  return {boards: applyLayoutToBoards(data.boards || [], layout), groups};
}

export function readBoard(path: string, files?: 'ref'): Promise<BoardPayload> {
  const q = new URLSearchParams({path});
  if (files) q.set('files', files);
  return call(`/read?${q.toString()}`);
}

export function fetchBoardInfo(path: string): Promise<BoardInfo> {
  const q = new URLSearchParams({path});
  return call(`/info?${q.toString()}`);
}

export async function fetchBoardKnowledge(path: string): Promise<string> {
  const q = new URLSearchParams({path});
  const res = await fetch(`${API}/describe?${q.toString()}`, {
    credentials: 'include',
  });
  const text = await res.text();
  if (!res.ok) {
    rejectUnauthorized(res.status);
    let message = `HTTP ${res.status}`;
    try {
      const data = JSON.parse(text) as {error?: string};
      if (data.error) message = data.error;
    } catch {
    }
    throw new BoardApiError(message, res.status);
  }
  return text;
}

function rejectUnauthorized(status: number): void {
  if (status !== 401) return;
  window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
}

export async function putBlob(bytes: Uint8Array, mime: string): Promise<string> {
  const res = await fetch(`${API}/blob`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': mime || 'application/octet-stream',
    },
    body: new Blob([bytes.slice()]),
  });
  const data: {error?: string; ref?: string} = await res.json().catch(() => ({}));
  if (!res.ok) {
    rejectUnauthorized(res.status);
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  if (!data.ref) throw new Error('图片上传没有返回引用');
  return data.ref;
}

export async function fetchBlob(name: string): Promise<{mime: string; bytes: ArrayBuffer}> {
  const res = await fetch(`${API}/blob/${encodeURIComponent(name)}?v=2`, {
    credentials: 'include',
  });
  if (!res.ok) {
    rejectUnauthorized(res.status);
    const data: {error?: string} = await res.json().catch(() => ({}));
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  const mime = (res.headers.get('Content-Type') || 'application/octet-stream').split(';')[0].trim();
  return {mime, bytes: await res.arrayBuffer()};
}

export type SaveResult = {
  ok: boolean;
  rev: number;
  updated_at: string;
  size: number;
  unchanged: boolean;
  board_id?: string;
  path?: string;
  group_id?: string;
  warning?: string;
  history_available?: boolean;
};

const GZIP_MIN_BYTES = 1024;

async function encodeBody(
  body: unknown,
  gzip: boolean,
): Promise<{payload: BodyInit; gzipped: boolean}> {
  const json = JSON.stringify(body);
  if (!gzip || json.length < GZIP_MIN_BYTES || typeof CompressionStream === 'undefined') {
    return {payload: json, gzipped: false};
  }
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
  const payload = await new Response(stream).arrayBuffer();
  return {payload, gzipped: true};
}

async function post(path: string, body: unknown): Promise<SaveResult> {
  const {payload, gzipped} = await encodeBody(body, true);
  const url = gzipped ? `${API}${path}?gzip=1` : `${API}${path}`;
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    body: payload,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    rejectUnauthorized(res.status);
    if (res.status === 409 && typeof data.rev === 'number') {
      throw new ConflictError(data.rev, data.code);
    }
    throw new BoardApiError(data.error || `HTTP ${res.status}`, res.status, data.code);
  }
  return data;
}

export function saveBoardPatch(args: {
  path: string;
  title: string;
  baseRev: number;
  patch: BoardPatch;
  boardId?: string;
  requestId?: string;
  history?: HistoryHint;
}): Promise<SaveResult> {
  return post('/save', {
    path: args.path,
    title: args.title,
    base_rev: args.baseRev,
    patch: args.patch,
    board_id: args.boardId || undefined,
    request_id: args.requestId || undefined,
    history: args.history || undefined,
  });
}

export function saveBoardScene(args: {
  path: string;
  title: string;
  baseRev: number;
  scene: Scene;
  boardId?: string;
  requestId?: string;
  history?: HistoryHint;
}): Promise<SaveResult> {
  return post('/save', {
    path: args.path,
    title: args.title,
    base_rev: args.baseRev,
    scene: args.scene,
    board_id: args.boardId || undefined,
    request_id: args.requestId || undefined,
    history: args.history || undefined,
  });
}

export function saveBoardKeepalive(body: unknown): void {
  void fetch(`${API}/save`, {
    method: 'POST',
    credentials: 'include',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => undefined);
}

export function createBoard({
  path,
  title,
  requestId,
  history,
}: CreateBoardArgs): Promise<BoardPayload> {
  return call('/create', {
    method: 'POST',
    body: {path, title, request_id: requestId, history},
  });
}

export function renameBoard({
  path,
  newPath,
  title,
  boardId,
  requestId,
  history,
}: RenameBoardArgs): Promise<{
  ok: boolean;
  path: string;
}> {
  return call('/rename', {
    method: 'POST',
    body: {
      path,
      new_path: newPath,
      title,
      board_id: boardId,
      request_id: requestId,
      history,
    },
  });
}

export function deleteBoard(args: {
  path: string;
  boardId?: string;
  baseRev?: number;
  requestId?: string;
}): Promise<{ok: boolean; board_id?: string}> {
  return call('/delete', {
    method: 'POST',
    body: {
      path: args.path,
      board_id: args.boardId || undefined,
      base_rev: typeof args.baseRev === 'number' ? args.baseRev : undefined,
      request_id: args.requestId || undefined,
    },
  });
}

export function fetchHistory(args: {
  boardId: string;
  cursor?: string;
  limit?: number;
  filter?: HistoryFilter;
}): Promise<HistoryPage> {
  const q = new URLSearchParams({board_id: args.boardId});
  if (args.cursor) q.set('cursor', args.cursor);
  if (args.limit) q.set('limit', String(args.limit));
  if (args.filter) q.set('filter', args.filter);
  return call(`/history?${q.toString()}`);
}

export function fetchHistoryEntries(args: {
  boardId: string;
  groupId: string;
  cursor?: string;
  limit?: number;
}): Promise<HistoryEntriesPage> {
  const q = new URLSearchParams({board_id: args.boardId, group_id: args.groupId});
  if (args.cursor) q.set('cursor', args.cursor);
  if (args.limit) q.set('limit', String(args.limit));
  return call(`/history/entries?${q.toString()}`);
}

export function readHistoryVersion(args: {
  boardId: string;
  rev: number;
  files?: 'ref';
}): Promise<HistoryReadResult> {
  const q = new URLSearchParams({board_id: args.boardId, rev: String(args.rev)});
  if (args.files) q.set('files', args.files);
  return call(`/history/read?${q.toString()}`);
}

export function fetchHistoryDiff(args: {
  boardId: string;
  fromRev: number;
  toRev?: number;
}): Promise<HistoryDiff> {
  const q = new URLSearchParams({
    board_id: args.boardId,
    from_rev: String(args.fromRev),
  });
  if (args.toRev) q.set('to_rev', String(args.toRev));
  return call(`/history/diff?${q.toString()}`);
}

export function fetchDeletedEvents(args: {
  boardId: string;
  cursor?: string;
  limit?: number;
}): Promise<HistoryDeletedPage> {
  const q = new URLSearchParams({board_id: args.boardId});
  if (args.cursor) q.set('cursor', args.cursor);
  if (args.limit) q.set('limit', String(args.limit));
  return call(`/history/deleted?${q.toString()}`);
}

export function setHistoryBookmark(args: {
  boardId: string;
  rev: number;
  name?: string;
  cancel?: boolean;
}): Promise<{ok: boolean; bookmark?: {rev: number; name: string} | null}> {
  return call('/history/bookmark', {
    method: 'POST',
    body: {
      board_id: args.boardId,
      rev: args.rev,
      name: args.name || '',
      cancel: !!args.cancel,
    },
  });
}

export function restoreHistory(args: {
  boardId: string;
  baseRev: number;
  sourceRev: number;
  requestId: string;
  mode: 'full' | 'selected';
  elementIds?: string[];
  conflict?: 'skip' | 'copy';
  history?: HistoryHint;
}): Promise<RestoreResult> {
  return call('/history/restore', {
    method: 'POST',
    body: {
      board_id: args.boardId,
      base_rev: args.baseRev,
      source_rev: args.sourceRev,
      request_id: args.requestId,
      mode: args.mode,
      element_ids: args.elementIds,
      conflict: args.conflict,
      history: args.history,
    },
  });
}

export function copyHistoryVersion(args: {
  boardId: string;
  sourceRev: number;
  title: string;
  path: string;
  requestId: string;
  history?: HistoryHint;
}): Promise<BoardPayload> {
  return call('/history/copy', {
    method: 'POST',
    body: {
      board_id: args.boardId,
      source_rev: args.sourceRev,
      title: args.title,
      path: args.path,
      request_id: args.requestId,
      history: args.history,
    },
  });
}

export function fetchHistoryStats(boardId: string): Promise<HistoryStats> {
  const q = new URLSearchParams({board_id: boardId});
  return call(`/history/stats?${q.toString()}`);
}

export function fetchTrash(cursor?: string, limit = 30): Promise<TrashPage> {
  const q = new URLSearchParams();
  if (cursor) q.set('cursor', cursor);
  q.set('limit', String(limit));
  return call(`/trash?${q.toString()}`);
}

export function restoreTrash(args: {
  boardId: string;
  expectedRev: number;
  requestId: string;
  newPath?: string;
}): Promise<{
  ok: boolean;
  board_id?: string;
  path?: string;
  rev?: number;
}> {
  return call('/trash/restore', {
    method: 'POST',
    body: {
      board_id: args.boardId,
      expected_rev: args.expectedRev,
      request_id: args.requestId,
      new_path: args.newPath || undefined,
    },
  });
}

export async function saveBoardLayout(layout: BoardLayout): Promise<BoardLayout> {
  const data = await call('/layout', {
    method: 'POST',
    body: {groups: layout.groups, members: layout.members, featured: layout.featured || []},
  });
  const groups = normalizeGroups(data.groups);
  const members = data.members || [];
  const featured = data.featured || [];
  return {
    groups,
    members,
    featured,
  };
}
