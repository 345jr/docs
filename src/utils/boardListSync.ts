import type {BoardGroup, BoardSummary} from '../types/boardTypes';

/**
 * 轮询每几秒就会拿一次全量列表。两份快照完全一致时返回 true，
 * 调用方就能沿用旧引用，避免侧栏白白重渲染。
 */
export function sameBoardList(
  a: readonly BoardSummary[],
  b: readonly BoardSummary[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.path !== y.path ||
      x.title !== y.title ||
      x.size !== y.size ||
      x.updated_at !== y.updated_at ||
      (x.group || '') !== (y.group || '') ||
      !!x.featured !== !!y.featured ||
      x.featuredRank !== y.featuredRank ||
      x.groupRank !== y.groupRank
    ) {
      return false;
    }
  }
  return true;
}

export function sameGroupList(
  a: readonly BoardGroup[],
  b: readonly BoardGroup[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.id !== y.id ||
      x.name !== y.name ||
      x.icon !== y.icon ||
      x.color !== y.color ||
      !!x.builtin !== !!y.builtin
    ) {
      return false;
    }
  }
  return true;
}

/**
 * 新列表里上一份列表没有的 path。可能是新建的白板，也可能是刚改过名的白板。
 */
export function newBoardPaths(
  prev: readonly BoardSummary[] | null,
  next: readonly BoardSummary[],
): string[] {
  if (!prev) return [];
  const known = new Set(prev.map((b) => b.path));
  return next.filter((b) => !known.has(b.path)).map((b) => b.path);
}
