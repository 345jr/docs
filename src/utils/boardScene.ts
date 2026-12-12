export const TITLE_KEY = '_title';

export const BOARD_EXT = '.excalidraw';

export const MAX_BOARD_BYTES = 16 * 1024 * 1024;

type Scene = Record<string, unknown>;

function parseScene(content: string): Scene | null {
  try {
    const data: unknown = JSON.parse(content);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    return data as Scene;
  } catch {
    return null;
  }
}

export function readTitle(content: string): string | null {
  const scene = parseScene(content);
  const t = scene?.[TITLE_KEY];
  return typeof t === 'string' && t.trim() ? t.trim() : null;
}

export function writeTitle(content: string, title: string): string {
  const scene = parseScene(content);
  if (!scene) return content;
  const clean = title.trim();
  if (clean) scene[TITLE_KEY] = clean;
  else delete scene[TITLE_KEY];
  return JSON.stringify(scene, null, 2);
}

export function titleToFileName(title: string): string {
  const base = title
    .replace(/[/\\:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 80)
    .trim();
  return base || '未命名白板';
}

export function pathToTitle(path: string): string {
  const file = path.split('/').pop() || path;
  return file.endsWith(BOARD_EXT) ? file.slice(0, -BOARD_EXT.length) : file;
}

export function titleToPath(title: string): string {
  return `${titleToFileName(title)}${BOARD_EXT}`;
}

export function ensureScene(content: string): string {
  if (parseScene(content)) return content;
  return emptyScene();
}

export function emptyScene(): string {
  return JSON.stringify(
    {
      type: 'excalidraw',
      version: 2,
      source: 'docs.lopop.top',
      elements: [],
      appState: {gridSize: null, viewBackgroundColor: '#ffffff'},
      files: {},
    },
    null,
    2,
  );
}

export function byteSize(content: string): number {
  return new TextEncoder().encode(content).length;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
