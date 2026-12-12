import {fetchBlob, putBlob} from './boardClient';

export type SceneFiles = Record<string, unknown>;

const refByDataURL = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();

function decodeDataURL(dataURL: string): {mime: string; bytes: Uint8Array} | null {
  const comma = dataURL.indexOf(',');
  if (!dataURL.startsWith('data:') || comma < 0) return null;
  const meta = dataURL.slice('data:'.length, comma);
  if (!meta.endsWith(';base64')) return null;
  const mime = meta.slice(0, -';base64'.length) || 'application/octet-stream';
  let binary: string;
  try {
    binary = atob(dataURL.slice(comma + 1));
  } catch {
    return null;
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return {mime, bytes};
}

function bytesToDataURL(mime: string, bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

function readJSONString(
  content: string,
  i: number,
): {end: number; value: string | null} | null {
  if (content[i] !== '"') return null;
  let j = i + 1;
  while (j < content.length) {
    const c = content.charCodeAt(j);
    if (content[j] === '\\') {
      if (j + 1 >= content.length) return null;
      j += 2;
      continue;
    }
    if (content[j] === '"') {
      try {
        const value: unknown = JSON.parse(content.slice(i, j + 1));
        if (typeof value !== 'string') return {end: j + 1, value: null};
        return {end: j + 1, value};
      } catch {
        return {end: j + 1, value: null};
      }
    }
    if (c < 0x20) return null;
    j++;
  }
  return null;
}

function replaceJSONStrings(
  content: string,
  replace: (value: string) => string | null,
): string {
  let out = '';
  let changed = false;
  let i = 0;
  while (i < content.length) {
    const quote = content.indexOf('"', i);
    if (quote < 0) {
      return changed ? out + content.slice(i) : content;
    }
    const parsed = readJSONString(content, quote);
    if (!parsed) throw new Error('场景 JSON 字符串未闭合');
    const next = parsed.value === null ? null : replace(parsed.value);
    if (next === null) {
      if (changed) out += content.slice(i, parsed.end);
    } else {
      if (!changed) out += content.slice(0, quote);
      else out += content.slice(i, quote);
      out += JSON.stringify(next);
      changed = true;
    }
    i = parsed.end;
  }
  return changed ? out : content;
}

function isDataURL(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('data:') && value.includes(';base64,');
}

function isRef(value: string): boolean {
  return /^r2:[0-9a-f]{64}\.[a-z0-9]+$/.test(value);
}

function collect(content: string, pred: (value: string) => boolean): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  replaceJSONStrings(content, (value) => {
    if (pred(value) && !seen.has(value)) {
      seen.add(value);
      found.push(value);
    }
    return null;
  });
  return found;
}

async function uploadDataURL(dataURL: string): Promise<string> {
  const cached = refByDataURL.get(dataURL);
  if (cached) return cached;
  const pending = inflight.get(dataURL);
  if (pending) return pending;
  const job = (async () => {
    const decoded = decodeDataURL(dataURL);
    if (!decoded) throw new Error('无法解析图片 data URL');
    const ref = await putBlob(decoded.bytes, decoded.mime);
    refByDataURL.set(dataURL, ref);
    return ref;
  })().finally(() => {
    inflight.delete(dataURL);
  });
  inflight.set(dataURL, job);
  return job;
}

function entriesOf(files: SceneFiles): [string, unknown][] {
  return Object.entries(files ?? {});
}

function dataURLOf(file: unknown): unknown {
  if (!file || typeof file !== 'object') return undefined;
  return (file as {dataURL?: unknown}).dataURL;
}

function withDataURL(file: unknown, dataURL: string): unknown {
  return {...(file as Record<string, unknown>), dataURL};
}

export async function externalizeFiles(files: SceneFiles): Promise<SceneFiles> {
  const entries = entriesOf(files);
  if (!entries.some(([, file]) => isDataURL(dataURLOf(file)))) return files ?? {};
  const next = await Promise.all(
    entries.map(async ([id, file]) => {
      const url = dataURLOf(file);
      if (!isDataURL(url)) return [id, file] as const;
      return [id, withDataURL(file, await uploadDataURL(url))] as const;
    }),
  );
  return Object.fromEntries(next);
}

export function externalizeFilesCached(files: SceneFiles): SceneFiles {
  const entries = entriesOf(files);
  if (!entries.some(([, file]) => isDataURL(dataURLOf(file)))) return files ?? {};
  return Object.fromEntries(
    entries.map(([id, file]) => {
      const url = dataURLOf(file);
      if (!isDataURL(url)) return [id, file] as const;
      const ref = refByDataURL.get(url);
      return [id, ref ? withDataURL(file, ref) : file] as const;
    }),
  );
}

export async function hydrateScene(content: string): Promise<string> {
  const refs = collect(content, isRef);
  if (refs.length === 0) return content;
  const urls = new Map<string, string>();
  await Promise.all(
    refs.map(async (ref) => {
      try {
        const blob = await fetchBlob(ref.slice('r2:'.length));
        const dataURL = bytesToDataURL(blob.mime, new Uint8Array(blob.bytes));
        urls.set(ref, dataURL);
        refByDataURL.set(dataURL, ref);
      } catch {
      }
    }),
  );
  if (urls.size === 0) return content;
  return replaceJSONStrings(content, (value) => urls.get(value) ?? null);
}

export function prefetchFiles(files: SceneFiles): void {
  for (const [, file] of entriesOf(files)) {
    const url = dataURLOf(file);
    if (!isDataURL(url)) continue;
    if (refByDataURL.has(url) || inflight.has(url)) continue;
    void uploadDataURL(url).catch(() => undefined);
  }
}
