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
  return board.group || (board.featured ? FEATURED_GROUP_ID : '');
}

export function applyLayoutToBoards(
  boards: BoardSummary[],
  layout: BoardLayout,
): BoardSummary[] {
  const rank = new Map<string, number>();
  const groupOf = new Map<string, string>();
  layout.members.forEach((m, i) => {
    rank.set(m.path, i);
    groupOf.set(m.path, m.group);
  });
  return boards
    .map((b) => {
      const group = groupOf.get(b.path) || '';
      return {...b, group, featured: group === FEATURED_GROUP_ID};
    })
    .sort((a, b) => {
      const ia = rank.get(a.path);
      const ib = rank.get(b.path);
      if (ia !== undefined && ib !== undefined) return ia - ib;
      if (ia !== undefined) return -1;
      if (ib !== undefined) return 1;
      if (a.updated_at !== b.updated_at) return a.updated_at < b.updated_at ? 1 : -1;
      return a.path < b.path ? -1 : 1;
    });
}

export function buildLayout(groups: BoardGroup[], boards: BoardSummary[]): BoardLayout {
  const members: BoardMember[] = [];
  for (const group of groups) {
    for (const board of boards) {
      if (groupOf(board) === group.id) {
        members.push({path: board.path, group: group.id});
      }
    }
  }
  return {groups, members};
}

export function ungroupedInsertIndex(list: BoardSummary[]): number {
  const idx = list.findIndex((b) => !groupOf(b));
  return idx === -1 ? list.length : idx;
}

export function newGroupId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `g_${Date.now().toString(36)}${rand}`;
}
