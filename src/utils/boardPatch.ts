
export type SceneElement = {
  id?: unknown;
  version?: unknown;
  versionNonce?: unknown;
  index?: unknown;
  [key: string]: unknown;
};

export type Scene = {
  type?: string;
  version?: number;
  source?: string;
  elements: SceneElement[];
  appState: Record<string, unknown>;
  files: Record<string, unknown>;
};

export type BoardPatch = {
  upserts?: SceneElement[];
  deletes?: string[];
  appState?: Record<string, unknown>;
  files?: Record<string, unknown>;
};

export type SceneBaseline = {
  versions: Map<string, {version: number; versionNonce: number}>;
  appState: string;
  files: string;
};

function asNumber(value: unknown): number {
  return typeof value === 'number' ? value : -1;
}

function asId(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function dataURLLength(file: unknown): number {
  if (!file || typeof file !== 'object') return 0;
  const url = (file as {dataURL?: unknown}).dataURL;
  return typeof url === 'string' ? url.length : 0;
}

export function changeSignature(
  elements: readonly unknown[],
  files: Record<string, unknown>,
): string {
  let sig = '';
  for (const raw of elements) {
    const el = (raw ?? {}) as SceneElement;
    sig += `${asId(el.id)}:${asNumber(el.version)}:${asNumber(el.versionNonce)},`;
  }
  sig += '|';
  for (const key of Object.keys(files ?? {}).sort()) {
    sig += `${key}:${dataURLLength(files[key])},`;
  }
  return sig;
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function parseScene(content: string): Scene | null {
  try {
    const data: unknown = JSON.parse(content);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const raw = data as Record<string, unknown>;
    return {
      type: typeof raw.type === 'string' ? raw.type : undefined,
      version: typeof raw.version === 'number' ? raw.version : undefined,
      source: typeof raw.source === 'string' ? raw.source : undefined,
      elements: Array.isArray(raw.elements) ? (raw.elements as SceneElement[]) : [],
      appState: asObject(raw.appState),
      files: asObject(raw.files),
    };
  } catch {
    return null;
  }
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const src = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(src).sort()) {
      if (src[key] === undefined) continue;
      out[key] = canonicalize(src[key]);
    }
    return out;
  }
  return value;
}

export function isIndexSorted(elements: readonly SceneElement[]): boolean {
  let prev = '';
  for (const el of elements) {
    const index = el.index;
    if (typeof index !== 'string' || !index) return false;
    if (index <= prev) return false;
    prev = index;
  }
  return true;
}

export function createBaseline(scene: Scene): SceneBaseline {
  const versions = new Map<string, {version: number; versionNonce: number}>();
  for (const el of scene.elements) {
    const id = asId(el.id);
    if (!id) continue;
    versions.set(id, {version: asNumber(el.version), versionNonce: asNumber(el.versionNonce)});
  }
  return {
    versions,
    appState: stableStringify(scene.appState ?? {}),
    files: stableStringify(scene.files ?? {}),
  };
}

export function buildPatch(scene: Scene, baseline: SceneBaseline): BoardPatch | null {
  const upserts: SceneElement[] = [];
  const seen = new Set<string>();
  for (const el of scene.elements) {
    const id = asId(el.id);
    if (!id) continue;
    seen.add(id);
    const prev = baseline.versions.get(id);
    if (
      !prev ||
      prev.version !== asNumber(el.version) ||
      prev.versionNonce !== asNumber(el.versionNonce)
    ) {
      upserts.push(el);
    }
  }
  const deletes: string[] = [];
  for (const id of baseline.versions.keys()) {
    if (!seen.has(id)) deletes.push(id);
  }

  const patch: BoardPatch = {};
  if (upserts.length > 0) patch.upserts = upserts;
  if (deletes.length > 0) patch.deletes = deletes;
  if (stableStringify(scene.appState ?? {}) !== baseline.appState) {
    patch.appState = scene.appState ?? {};
  }
  if (stableStringify(scene.files ?? {}) !== baseline.files) {
    patch.files = scene.files ?? {};
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

export function patchIsWorthwhile(patch: BoardPatch, fullBytes: number): boolean {
  const patchBytes = new TextEncoder().encode(JSON.stringify(patch)).length;
  return patchBytes < fullBytes * 0.6;
}

/** 只比元素的 id / version / versionNonce，不看 appState 与 files。 */
export function sameVersions(a: SceneBaseline, b: SceneBaseline): boolean {
  if (a.versions.size !== b.versions.size) return false;
  for (const [id, va] of a.versions) {
    const vb = b.versions.get(id);
    if (!vb || vb.version !== va.version || vb.versionNonce !== va.versionNonce) {
      return false;
    }
  }
  return true;
}

export function sameBaseline(a: SceneBaseline, b: SceneBaseline): boolean {
  if (a.appState !== b.appState || a.files !== b.files) return false;
  return sameVersions(a, b);
}

export type MergeResult = {
  scene: Scene;
  conflicts: string[];
  localChanged: boolean;
};

function orderByIndex(elements: SceneElement[]): SceneElement[] {
  for (const el of elements) {
    if (typeof el.index !== 'string' || !el.index) return elements;
  }
  return [...elements].sort((a, b) => {
    const ia = a.index as string;
    const ib = b.index as string;
    if (ia === ib) return 0;
    return ia < ib ? -1 : 1;
  });
}

function versionOf(el: SceneElement): {version: number; versionNonce: number} {
  return {version: asNumber(el.version), versionNonce: asNumber(el.versionNonce)};
}

/**
 * 把本地未保存的改动重放到远端新版本上：
 * 本地没碰过的元素一律跟随远端，本地改过的元素保留本地版本。
 * conflicts 是「两边都改过同一个元素」的 id，本地胜出，调用方据此提示。
 */
export function mergeRemote(
  remote: Scene,
  baseline: SceneBaseline,
  local: Scene,
): MergeResult {
  const patch = buildPatch(local, baseline);
  if (!patch) return {scene: remote, conflicts: [], localChanged: false};

  const remoteVersions = new Map<string, {version: number; versionNonce: number}>();
  for (const el of remote.elements) {
    const id = asId(el.id);
    if (id) remoteVersions.set(id, versionOf(el));
  }

  const deletes = new Set(patch.deletes ?? []);
  const upserts = new Map<string, SceneElement>();
  for (const el of patch.upserts ?? []) {
    const id = asId(el.id);
    if (id) upserts.set(id, el);
  }

  const conflicts: string[] = [];
  for (const id of upserts.keys()) {
    const base = baseline.versions.get(id);
    const rem = remoteVersions.get(id);
    if (!base) {
      if (rem) conflicts.push(id);
      continue;
    }
    if (!rem || rem.version !== base.version || rem.versionNonce !== base.versionNonce) {
      conflicts.push(id);
    }
  }
  for (const id of deletes) {
    const base = baseline.versions.get(id);
    const rem = remoteVersions.get(id);
    if (!base || !rem) continue;
    if (rem.version !== base.version || rem.versionNonce !== base.versionNonce) {
      conflicts.push(id);
    }
  }

  const merged: SceneElement[] = [];
  for (const el of remote.elements) {
    const id = asId(el.id);
    if (id && deletes.has(id)) continue;
    const mine = id ? upserts.get(id) : undefined;
    if (mine) {
      merged.push(mine);
      upserts.delete(id);
      continue;
    }
    merged.push(el);
  }
  for (const el of upserts.values()) {
    merged.push(el);
  }

  const scene: Scene = {
    type: remote.type,
    version: remote.version,
    source: remote.source,
    elements: orderByIndex(merged),
    appState: patch.appState ?? remote.appState,
    files: patch.files ? {...remote.files, ...patch.files} : remote.files,
  };
  return {scene, conflicts, localChanged: true};
}
