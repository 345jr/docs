/**
 * 私有白板 API 客户端。
 *
 * 与私有文档/在线编辑共用同一个 session token（`docs-editor-token`），
 * 没有第二套解锁。请求打到 api.lopop.top，路径与 Go 一致：
 *
 *   GET    /docs-api/boards            列表（白板 + 分组）
 *   GET    /docs-api/boards/read       读单个白板（?files=ref 不展开图片）
 *   POST   /docs-api/boards/blob       上传一张图片，返回 r2: 引用
 *   GET    /docs-api/boards/blob/<name> 按内容哈希取回图片字节
 *   POST   /docs-api/boards/save       保存（带 base_rev 做并发检测）
 *   POST   /docs-api/boards/create     新建（空场景）
 *   POST   /docs-api/boards/rename     改名 / 移动
 *   POST   /docs-api/boards/pin        加进 / 移出精选（旧接口）
 *   POST   /docs-api/boards/pins       整体重写精选顺序（旧接口）
 *   POST   /docs-api/boards/layout     整表重写侧栏布局（分组 + 成员顺序）
 *   POST   /docs-api/boards/delete     删除
 *
 * 接口约定详见 docs/project-iteration/private-whiteboard-api.md。
 */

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

// 与私有文档/编辑器同名事件：401 时整站一起回登录页。
export const UNAUTHORIZED_EVENT = 'docs-editor:unauthorized';

export function getToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

/**
 * 用密钥解锁（与在线编辑器、私有文档完全相同的接口与 token）。
 * @returns session token
 */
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

/**
 * 保存冲突：服务端 rev 与客户端 base_rev 不一致，说明另一个标签页/设备
 * 已经改过这份白板。调用方据此暂停自动保存并提示用户选择覆盖或重载。
 */
export class ConflictError extends Error {
  readonly rev: number;

  constructor(rev: number) {
    super('这份白板在别处被修改过');
    this.name = 'ConflictError';
    this.rev = rev;
  }
}

// 返回值形状由后端决定，调用点各取所需（同 privateClient 的处理方式）。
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

/** 白板列表 + 分组。顺序即侧栏顺序：有分组的在前（按分组与组内顺序），其余按 `updated_at` 降序。 */
export async function fetchBoards(): Promise<{
  boards: BoardSummary[];
  groups: BoardGroup[];
}> {
  const data = await call('');
  return {boards: data.boards || [], groups: normalizeGroups(data.groups)};
}

/**
 * 读取单个白板的场景 JSON。
 * files='ref' 时 content 里的图片是 r2: 引用，调用方自己拉字节再还原成 data URL。
 */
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

/** 上传一张图片的原始字节，返回场景里要写的 r2: 引用。 */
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

/** 按 r2: 引用里的文件名取回图片字节。 */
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

/** 新建一块空白白板。 */
export function createBoard({path, title}: CreateBoardArgs): Promise<BoardPayload> {
  return call('/create', {method: 'POST', body: {path, title}});
}

/** 改名 / 移动白板（`new_path` 与 `path` 相同则只改标题）。 */
export function renameBoard({path, newPath, title}: RenameBoardArgs): Promise<{
  ok: boolean;
  path: string;
}> {
  return call('/rename', {
    method: 'POST',
    body: {path, new_path: newPath, title},
  });
}

/** 删除白板。 */
export function deleteBoard(path: string): Promise<{ok: boolean}> {
  return call('/delete', {method: 'POST', body: {path}});
}

/**
 * 整表重写侧栏布局：分组（增删改 + 排序）与每块板的归属、组内顺序。
 * 被删掉的分组里的板自动散成「无分组」，不存在的板会被丢掉；返回值是落盘后的布局。
 */
export async function saveBoardLayout(layout: BoardLayout): Promise<BoardLayout> {
  const data = await call('/layout', {
    method: 'POST',
    body: {groups: layout.groups, members: layout.members},
  });
  return {groups: normalizeGroups(data.groups), members: data.members || []};
}
