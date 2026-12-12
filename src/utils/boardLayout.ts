/**
 * 侧栏布局的纯逻辑：分组顺序、成员归属与组内顺序。
 *
 * 侧栏的展示顺序只有一份权威——服务端 `GET /boards` 返回的列表顺序。
 * 这里的函数负责在「列表」与「布局（分组 + 成员）」之间互相换算，
 * 拖拽 / 右键移动 / 分组管理都只是产出新的 `BoardLayout`，再由页面整表提交。
 */

import type {
  BoardGroup,
  BoardLayout,
  BoardMember,
  BoardSummary,
} from '../types/boardTypes';

/** 内置的「精选」分组 id，与后端 `privateboards.FeaturedGroupID` 一致。 */
export const FEATURED_GROUP_ID = 'featured';

/** 后端没返回 `groups`（旧版本）时的兜底分组。 */
export const DEFAULT_FEATURED_GROUP: BoardGroup = {
  id: FEATURED_GROUP_ID,
  name: '精选',
  icon: 'crown',
  color: '#c9971a',
  builtin: true,
};

/**
 * 规范化分组列表：保证精选一定在，且它的名称/图标/颜色用内置默认值
 * （后端同样强制内置分组不可改，这里只是让前端不必到处兜底）。
 */
export function normalizeGroups(groups: BoardGroup[] | null | undefined): BoardGroup[] {
  const list = (groups || []).filter((g) => g && typeof g.id === 'string' && g.id);
  if (!list.some((g) => g.id === FEATURED_GROUP_ID)) {
    return [DEFAULT_FEATURED_GROUP, ...list];
  }
  return list.map((g) => (g.id === FEATURED_GROUP_ID ? {...DEFAULT_FEATURED_GROUP} : g));
}

/** 某块板所属的分组 id；老后端只给 `featured`，没有 `group`。 */
export function groupOf(board: BoardSummary): string {
  return board.group || (board.featured ? FEATURED_GROUP_ID : '');
}

/**
 * 把布局落到列表上：返回按「分组顺序 → 组内顺序 → 无分组（按更新时间倒序）」
 * 排好、并且每块板都带上最新归属的数组。
 */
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

/** 从「分组 + 当前列表顺序」反推布局；无分组的板不进成员表。 */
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

/** 无分组白板在列表里的插入点：排在所有分组之后的第一位。 */
export function ungroupedInsertIndex(list: BoardSummary[]): number {
  const idx = list.findIndex((b) => !groupOf(b));
  return idx === -1 ? list.length : idx;
}

/** 自定义分组 id：`g_` + 随机串，够短且不会和内置的 `featured` 撞。 */
export function newGroupId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `g_${Date.now().toString(36)}${rand}`;
}
