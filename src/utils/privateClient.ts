import type {
  CallOptions,
  FileEntry,
  MoveDocArgs,
  SaveCategoryArgs,
  SaveDocArgs,
} from '../types/privateTypes';
import {API_ORIGIN} from './apiOrigin';
import {UNAUTHORIZED_EVENT} from './privateAuth';

const API = `${API_ORIGIN}/docs-api/docs-editor/private`;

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
