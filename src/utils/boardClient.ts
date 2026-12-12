import type {
  BoardPatch,
  Scene,
} from '../utils/boardPatch';
import type {
  BoardGroup,
  BoardLayout,
  BoardPayload,
  BoardSummary,
  CallOptions,
  CreateBoardArgs,
  RenameBoardArgs,
} from '../types/boardTypes';
import {API_ORIGIN} from './apiOrigin';
import {normalizeGroups} from './boardLayout';

const API = `${API_ORIGIN}/docs-api/boards`;
const TOKEN_KEY = 'docs-editor-token';

export const UNAUTHORIZED_EVENT = 'docs-editor:unauthorized';

export function getToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export async function unlock(key: string): Promise<string> {
  const res = await fetch(`${API_ORIGIN}/docs-api/docs-editor/unlock`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({key}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  sessionStorage.setItem(TOKEN_KEY, data.token);
  return data.token;
}

export class ConflictError extends Error {
  readonly rev: number;

  constructor(rev: number) {
    super('这份白板在别处被修改过');
    this.name = 'ConflictError';
    this.rev = rev;
  }
}

async function call(path: string, options: CallOptions = {}): Promise<any> {
  const headers = {...(options.headers || {})};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) {
      sessionStorage.removeItem(TOKEN_KEY);
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    if (res.status === 409 && typeof data.rev === 'number') {
      throw new ConflictError(data.rev);
    }
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

export async function fetchBoards(): Promise<{
  boards: BoardSummary[];
  groups: BoardGroup[];
}> {
  const data = await call('');
  return {boards: data.boards || [], groups: normalizeGroups(data.groups)};
}

export function readBoard(path: string, files?: 'ref'): Promise<BoardPayload> {
  const q = new URLSearchParams({path});
  if (files) q.set('files', files);
  return call(`/read?${q.toString()}`);
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function rejectUnauthorized(status: number): void {
  if (status !== 401) return;
  sessionStorage.removeItem(TOKEN_KEY);
  window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
}

export async function putBlob(bytes: Uint8Array, mime: string): Promise<string> {
  const res = await fetch(`${API}/blob`, {
    method: 'POST',
    headers: {
      ...authHeaders(),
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
  const res = await fetch(`${API}/blob/${encodeURIComponent(name)}`, {
    headers: authHeaders(),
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
    headers: {
      ...authHeaders(),
      'Content-Type': 'application/json',
    },
    body: payload,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    rejectUnauthorized(res.status);
    if (res.status === 409 && typeof data.rev === 'number') {
      throw new ConflictError(data.rev);
    }
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

export function saveBoardPatch(args: {
  path: string;
  title: string;
  baseRev: number;
  patch: BoardPatch;
}): Promise<SaveResult> {
  return post('/save', {
    path: args.path,
    title: args.title,
    base_rev: args.baseRev,
    patch: args.patch,
  });
}

export function saveBoardScene(args: {
  path: string;
  title: string;
  baseRev: number;
  scene: Scene;
}): Promise<SaveResult> {
  return post('/save', {
    path: args.path,
    title: args.title,
    base_rev: args.baseRev,
    scene: args.scene,
  });
}

export function saveBoardKeepalive(body: unknown): void {
  void fetch(`${API}/save`, {
    method: 'POST',
    headers: {...authHeaders(), 'Content-Type': 'application/json'},
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => undefined);
}

export function createBoard({path, title}: CreateBoardArgs): Promise<BoardPayload> {
  return call('/create', {method: 'POST', body: {path, title}});
}

export function renameBoard({path, newPath, title}: RenameBoardArgs): Promise<{
  ok: boolean;
  path: string;
}> {
  return call('/rename', {
    method: 'POST',
    body: {path, new_path: newPath, title},
  });
}

export function deleteBoard(path: string): Promise<{ok: boolean}> {
  return call('/delete', {method: 'POST', body: {path}});
}

export async function saveBoardLayout(layout: BoardLayout): Promise<BoardLayout> {
  const data = await call('/layout', {
    method: 'POST',
    body: {groups: layout.groups, members: layout.members},
  });
  return {groups: normalizeGroups(data.groups), members: data.members || []};
}
