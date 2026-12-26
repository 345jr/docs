import type {
  BoardGroup,
  BoardLayout,
  BoardMember,
  BoardSummary,
} from '../types/boardTypes';

export const FEATURED_GROUP_ID = 'featured';

export const DEFAULT_FEATURED_GROUP: BoardGroup = {
  id: FEATURED_GROUP_ID,
  name: '精选',
  icon: 'crown',
  color: '#c9971a',
  builtin: true,
};

export function normalizeGroups(groups: BoardGroup[] | null | undefined): BoardGroup[] {
  const list = (groups || []).filter((g) => g && typeof g.id === 'string' && g.id);
  if (!list.some((g) => g.id === FEATURED_GROUP_ID)) {
    return [DEFAULT_FEATURED_GROUP, ...list];
  }
  return list.map((g) => (g.id === FEATURED_GROUP_ID ? {...DEFAULT_FEATURED_GROUP} : g));
}

export function groupOf(board: BoardSummary): string {
  return board.group || '';
}

export function applyLayoutToBoards(
  boards: BoardSummary[],
  layout: BoardLayout,
): BoardSummary[] {
  const memberGroup = new Map<string, string>();
  const groupRank = new Map<string, number>();
  layout.members.forEach((m, i) => {
    memberGroup.set(m.path, m.group);
    groupRank.set(m.path, i);
  });
  const featuredRank = new Map<string, number>();
  (layout.featured || []).forEach((p, i) => featuredRank.set(p, i));
  return boards
    .map((b) => ({
      ...b,
      group: memberGroup.get(b.path) || '',
      featured: featuredRank.has(b.path),
      featuredRank: featuredRank.get(b.path),
      groupRank: groupRank.get(b.path),
    }))
    .sort((a, b) => {
      if (a.updated_at !== b.updated_at) return a.updated_at < b.updated_at ? 1 : -1;
      return a.path < b.path ? -1 : 1;
    });
}

export function buildLayout(groups: BoardGroup[], boards: BoardSummary[]): BoardLayout {
  const featured: string[] = [];
  const members: BoardMember[] = [];
  const byFeatured = boards
    .filter((b) => b.featured)
    .sort((a, b) => (a.featuredRank ?? Infinity) - (b.featuredRank ?? Infinity));
  for (const b of byFeatured) featured.push(b.path);
  for (const group of groups) {
    if (group.id === FEATURED_GROUP_ID) continue;
    const list = boards
      .filter((b) => groupOf(b) === group.id)
      .sort((a, b) => (a.groupRank ?? Infinity) - (b.groupRank ?? Infinity));
    for (const b of list) members.push({path: b.path, group: group.id});
  }
  return {groups, members, featured};
}

export function buildLayoutFromSections(
  groups: BoardGroup[],
  sections: {id: string; boards: BoardSummary[]}[],
): BoardLayout {
  const featuredSection = sections.find((s) => s.id === FEATURED_GROUP_ID);
  const featured = (featuredSection?.boards || []).map((b) => b.path);
  const members: BoardMember[] = [];
  for (const section of sections) {
    if (!section.id || section.id === FEATURED_GROUP_ID) continue;
    for (const b of section.boards) members.push({path: b.path, group: section.id});
  }
  return {groups, members, featured};
}

export function ungroupedInsertIndex(list: BoardSummary[]): number {
  const idx = list.findIndex((b) => !groupOf(b));
  return idx === -1 ? list.length : idx;
}

export function newGroupId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `g_${Date.now().toString(36)}${rand}`;
}
