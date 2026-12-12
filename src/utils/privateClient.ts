import type {
  CallOptions,
  FileEntry,
  MoveDocArgs,
  SaveCategoryArgs,
  SaveDocArgs,
  UnlockPayload,
} from '../types/privateTypes';
import {API_ORIGIN} from './apiOrigin';

const API = `${API_ORIGIN}/docs-api/docs-editor/private`;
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
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

export const fetchTree = (): Promise<FileEntry[]> => call('/tree');

export async function readDoc(path: string): Promise<string> {
  const {content} = await call(`/read?path=${encodeURIComponent(path)}`);
  return content;
}

export function saveDoc({path, content}: SaveDocArgs) {
  return call('/save', {method: 'POST', body: {path, content}});
}

export function moveDoc({path, newPath, content}: MoveDocArgs) {
  const body: {path: string; new_path: string; content?: string} = {
    path,
    new_path: newPath,
  };
  if (content != null) body.content = content;
  return call('/move', {method: 'POST', body});
}

export function deleteDoc(path: string) {
  return call('/delete', {method: 'POST', body: {path}});
}

export function saveCategory({path, label, description}: SaveCategoryArgs) {
  return call('/category', {
    method: 'POST',
    body: {path, label, description: description || ''},
  });
}

export function deleteCategory(path: string) {
  return call('/category/delete', {method: 'POST', body: {path}});
}
