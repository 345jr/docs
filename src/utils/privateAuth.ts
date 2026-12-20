import {API_ORIGIN} from './apiOrigin';

export const UNAUTHORIZED_EVENT = 'docs-private:unauthorized';

const AUTH_API = `${API_ORIGIN}/docs-api/docs-editor`;

async function errorMessage(res: Response): Promise<string> {
  const data = await res.json().catch(() => ({}));
  return data.error || `HTTP ${res.status}`;
}

export async function unlock(key: string): Promise<void> {
  const res = await fetch(`${AUTH_API}/unlock`, {
    method: 'POST',
    credentials: 'include',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({key}),
  });
  if (!res.ok) throw new Error(await errorMessage(res));
}

export async function probeSession(): Promise<boolean> {
  const res = await fetch(`${AUTH_API}/me`, {credentials: 'include'});
  return res.ok;
}

export async function logout(): Promise<void> {
  const res = await fetch(`${AUTH_API}/logout`, {method: 'POST', credentials: 'include'});
  if (!res.ok) throw new Error(await errorMessage(res));
}
