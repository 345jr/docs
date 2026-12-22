import type {LocalDraft} from '../types/boardHistoryTypes';

const DB_NAME = 'steward-board-drafts';
const STORE = 'drafts';
const TAB_KEY = 'steward-board-tab-id';
const SESSION_KEY = 'steward-board-edit-session';

function randomId(prefix: string): string {
  const c = typeof crypto !== 'undefined' ? crypto : null;
  if (c && typeof c.randomUUID === 'function') return `${prefix}_${c.randomUUID()}`;
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function newRequestId(): string {
  return randomId('req');
}

export function tabId(): string {
  try {
    const existing = window.sessionStorage.getItem(TAB_KEY);
    if (existing) return existing;
    const next = randomId('tab');
    window.sessionStorage.setItem(TAB_KEY, next);
    return next;
  } catch {
    return randomId('tab');
  }
}

export function editSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const next = randomId('ses');
    window.sessionStorage.setItem(SESSION_KEY, next);
    return next;
  } catch {
    return randomId('ses');
  }
}

export function resetEditSession(): void {
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
  }
}

export function draftKey(boardId: string, tab: string): string {
  return `${boardId}|${tab}`;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('当前浏览器不支持本地草稿保护'));
      return;
    }
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NAME, 1);
    } catch (e) {
      reject(e instanceof Error ? e : new Error('本地草稿保护不可用'));
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const os = db.createObjectStore(STORE, {keyPath: 'key'});
        os.createIndex('boardId', 'boardId', {unique: false});
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('本地草稿保护不可用'));
    req.onblocked = () => reject(new Error('本地草稿保护被其他标签页阻塞'));
  });
}

export async function saveDraft(draft: LocalDraft): Promise<void> {
  const db = await openDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(draft);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('写入本地草稿失败'));
      tx.onabort = () => reject(tx.error || new Error('写入本地草稿被中止'));
    });
  } finally {
    db.close();
  }
}

export async function deleteDraft(key: string): Promise<void> {
  const db = await openDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('清理本地草稿失败'));
      tx.onabort = () => reject(tx.error || new Error('清理本地草稿被中止'));
    });
  } finally {
    db.close();
  }
}

export async function listDrafts(boardId: string): Promise<LocalDraft[]> {
  const db = await openDB();
  try {
    return await new Promise<LocalDraft[]>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const idx = tx.objectStore(STORE).index('boardId');
      const req = idx.getAll(boardId);
      req.onsuccess = () => {
        const rows = (req.result as LocalDraft[]) || [];
        resolve(rows.filter((r) => r && r.boardId === boardId));
      };
      req.onerror = () => reject(req.error || new Error('读取本地草稿失败'));
    });
  } finally {
    db.close();
  }
}

export async function listAllDrafts(): Promise<LocalDraft[]> {
  const db = await openDB();
  try {
    return await new Promise<LocalDraft[]>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve((req.result as LocalDraft[]) || []);
      req.onerror = () => reject(req.error || new Error('读取本地草稿失败'));
    });
  } finally {
    db.close();
  }
}

export async function deleteDraftsExcept(boardId: string, tab: string): Promise<void> {
  const rows = await listDrafts(boardId);
  const keep = draftKey(boardId, tab);
  for (const r of rows) {
    if (r.key !== keep) {
      try {
        await deleteDraft(r.key);
      } catch {
      }
    }
  }
}