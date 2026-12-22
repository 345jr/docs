import type {
  ChangeSummary,
  DiffCount,
  DiffElement,
  HistoryDiff,
  HistoryGroup,
  HistoryVersion,
  RestoreResult,
} from '../types/boardHistoryTypes';

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function formatHM(iso: string | number | Date): string {
  const d = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function localDayKey(iso: string | number | Date): string {
  const d = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function dayLabel(dayKey: string, now: Date = new Date()): string {
  const today = localDayKey(now);
  const y = new Date(now.getTime() - 86400000);
  const yesterday = localDayKey(y);
  if (dayKey === today) return '今天';
  if (dayKey === yesterday) return '昨天';
  const parts = dayKey.split('-').map((x) => parseInt(x, 10));
  if (parts.length !== 3 || parts.some((x) => Number.isNaN(x))) return dayKey;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const base = `${parts[0]}年${parts[1]}月${parts[2]}日`;
  if (parts[0] === now.getFullYear()) return `${parts[1]}月${parts[2]}日 ${WEEKDAYS[d.getDay()]}`;
  return `${base} ${WEEKDAYS[d.getDay()]}`;
}

export function groupTimeText(group: HistoryGroup): string {
  const start = formatHM(group.started_at);
  const end = formatHM(group.ended_at || group.started_at);
  if (!end || start === end) return start;
  return `${start}–${end}`;
}

export function sourceLabel(source: string, client?: string): string {
  const name = (client || '').trim();
  if (source === 'ai') return name ? `AI · ${name}` : 'AI';
  if (source === 'manual') {
    if (!name || name === 'web' || name === 'docs' || name === '手绘') return '手绘';
    return `手动 · ${name}`;
  }
  if (source === 'other' || !source) {
    if (!name || name === 'legacy' || name === 'steward') return '其他客户端';
    return `其他客户端 · ${name}`;
  }
  return name || '其他客户端';
}

export function opLabel(op: string): string {
  switch (op) {
    case 'create':
      return '新建';
    case 'rename':
      return '改名';
    case 'restore':
      return '恢复';
    case 'delete':
    case 'erase':
      return '删除';
    case 'redraw':
      return '整板重绘';
    case 'copy':
      return '另存副本';
    case 'baseline':
      return '历史起点';
    case 'undelete':
      return '回收站还原';
    default:
      return '';
  }
}

export function groupHeadline(group: HistoryGroup): string {
  if (group.bookmark?.name) return `★ ${group.bookmark.name}`;
  const op = opLabel(group.op);
  if (op) return op;
  return sourceLabel(group.source, group.client);
}

export function versionHeadline(v: HistoryVersion): string {
  if (v.bookmark) return `★ ${v.bookmark}`;
  const op = opLabel(v.op);
  if (op) return op;
  return sourceLabel(v.source, v.client);
}

const CATEGORY_NOUN: Record<string, string> = {
  stroke: '笔',
  text: '处文字',
  shape: '个图形',
  arrow: '条箭头',
  image: '张图片',
  other: '个元素',
};

export function summaryParts(summary?: ChangeSummary | null): string[] {
  if (!summary) return [];
  const parts: string[] = [];
  const cats = summary.categories || {};
  const order = ['stroke', 'text', 'shape', 'arrow', 'image', 'other'];
  const total = summary.total || {added: 0, removed: 0, moved: 0, modified: 0};
  let matched = 0;
  for (const key of order) {
    const c: DiffCount | undefined = cats[key];
    if (!c) continue;
    const noun = CATEGORY_NOUN[key] || '个元素';
    const bits: string[] = [];
    if (c.added > 0) bits.push(`新增 ${c.added} ${noun}`);
    if (c.removed > 0) bits.push(`删除 ${c.removed} ${noun}`);
    if (c.moved > 0) bits.push(`移动 ${c.moved} ${noun}`);
    if (c.modified > 0) bits.push(`修改 ${c.modified} ${noun}`);
    matched += c.added + c.removed + c.moved + c.modified;
    if (bits.length > 0) parts.push(bits.join('，'));
  }
  const fallbackCount =
    total.added + total.removed + total.moved + total.modified;
  if (matched === 0 && fallbackCount > 0) {
    const bits: string[] = [];
    if (total.added > 0) bits.push(`新增 ${total.added} 个元素`);
    if (total.removed > 0) bits.push(`删除 ${total.removed} 个元素`);
    if (total.moved > 0) bits.push(`移动 ${total.moved} 个元素`);
    if (total.modified > 0) bits.push(`修改 ${total.modified} 个元素`);
    parts.push(bits.join('，'));
  }
  if (summary.reordered && summary.reordered > 0) parts.push('调整图层顺序');
  if (summary.files_changed && summary.files_changed > 0) parts.push('图片资源变化');
  if (summary.background_changed) parts.push('背景色变化');
  if (summary.title_changed) parts.push('标题变化');
  return parts;
}

export function summaryText(
  summary?: ChangeSummary | null,
  message?: string,
): string {
  const msg = (message || '').trim();
  const stat = summaryParts(summary).join('，');
  if (msg && stat) return `${msg}（${stat}）`;
  if (msg) return msg;
  if (stat) return stat;
  return summary?.meaningful === false ? '无内容变化' : '';
}

export function changeCount(summary?: ChangeSummary | null): number {
  if (!summary) return 0;
  const t = summary.total || {added: 0, removed: 0, moved: 0, modified: 0};
  return (
    t.added +
    t.removed +
    t.moved +
    t.modified +
    (summary.reordered || 0) +
    (summary.files_changed || 0) +
    (summary.background_changed ? 1 : 0) +
    (summary.title_changed ? 1 : 0)
  );
}

export type TimelineSection = {
  key: string;
  label: string;
  groups: HistoryGroup[];
};

export function groupTimeline(
  groups: HistoryGroup[],
  now: Date = new Date(),
): TimelineSection[] {
  const sections: TimelineSection[] = [];
  const index = new Map<string, number>();
  for (const g of groups) {
    const key = localDayKey(g.ended_at || g.started_at);
    let pos = index.get(key);
    if (pos === undefined) {
      pos = sections.length;
      index.set(key, pos);
      sections.push({key, label: dayLabel(key, now), groups: []});
    }
    sections[pos].groups.push(g);
  }
  return sections;
}

export type OverlayKind = 'added' | 'removed' | 'moved' | 'modified';

export type OverlayItem = {
  kind: OverlayKind;
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  toX?: number;
  toY?: number;
  label: string;
};

function sizeOf(el: DiffElement): {w: number; h: number} {
  const w = Math.max(8, Math.abs(el.w ?? 0) || (el.type === 'text' ? 24 : 12));
  const h = Math.max(8, Math.abs(el.h ?? 0) || (el.type === 'text' ? 24 : 12));
  return {w, h};
}

export function buildOverlayItems(diff: HistoryDiff): OverlayItem[] {
  const items: OverlayItem[] = [];
  for (const el of diff.added || []) {
    const {w, h} = sizeOf(el);
    items.push({kind: 'added', id: el.id, x: el.x, y: el.y, w, h, label: '新增'});
  }
  for (const el of diff.removed || []) {
    const {w, h} = sizeOf(el);
    items.push({
      kind: 'removed',
      id: el.id,
      x: el.x,
      y: el.y,
      w,
      h,
      label: '删除',
    });
  }
  for (const el of diff.moved || []) {
    const {w, h} = sizeOf(el);
    items.push({
      kind: 'moved',
      id: el.id,
      x: el.x,
      y: el.y,
      w,
      h,
      toX: el.to_x ?? el.x,
      toY: el.to_y ?? el.y,
      label: '移动',
    });
  }
  for (const el of diff.modified || []) {
    const {w, h} = sizeOf(el);
    items.push({
      kind: 'modified',
      id: el.id,
      x: el.x,
      y: el.y,
      w,
      h,
      label: '修改',
    });
  }
  return items;
}

export function remainingFileRefs(content: string): number {
  const found = content.match(/"r2:[0-9a-f]{64}\.[a-z0-9]+"/g);
  return found ? found.length : 0;
}

export function historyErrorText(err: unknown): string {
  const e = err as {message?: string; code?: string; status?: number} | null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return '网络已断开，恢复网络后重试';
  }
  if (e?.code === 'history_corrupt') {
    return '历史版本数据损坏，已拒绝读取；当前白板未受影响';
  }
  if (e?.status === 401) return '登录已过期，请重新登录';
  if (e?.status === 503) return '版本历史暂时不可用，请稍后重试';
  if (e?.code === 'request_reuse') return '请求编号冲突，请重试';
  if (e?.code === 'path_taken') return '目标路径已被占用，请换一个名称';
  if (e?.status === 409) return '白板已有更新版本，请重新比较后再操作';
  return e?.message || '请求失败，请重试';
}

export function restoreResultText(res: RestoreResult): string {
  const bits: string[] = [];
  if (res.unchanged) bits.push('当前内容与所选版本一致，无需恢复');
  else if (res.message) bits.push(res.message);
  else bits.push(`已恢复到 V${res.rev}`);
  if (res.restored > 0) bits.push(`恢复 ${res.restored} 个元素`);
  if (res.skipped > 0) bits.push(`跳过 ${res.skipped} 个`);
  return bits.join('；');
}

export function groupAffectedCount(group: HistoryGroup): number {
  return changeCount(group.summary);
}

export function versionSummaryTotal(v: HistoryVersion): number {
  return changeCount(v.summary);
}

export function mockElementBounds(el: Record<string, unknown>): {
  x: number;
  y: number;
  w: number;
  h: number;
} | null {
  const x = typeof el.x === 'number' && Number.isFinite(el.x) ? el.x : null;
  const y = typeof el.y === 'number' && Number.isFinite(el.y) ? el.y : null;
  if (x === null || y === null) return null;
  if (el.isDeleted === true) return null;
  let minX = x;
  let minY = y;
  let maxX = x + (typeof el.width === 'number' ? el.width : 0);
  let maxY = y + (typeof el.height === 'number' ? el.height : 0);
  if (Array.isArray(el.points)) {
    for (const p of el.points) {
      if (Array.isArray(p) && p.length >= 2) {
        const px = x + Number(p[0] || 0);
        const py = y + Number(p[1] || 0);
        minX = Math.min(minX, px);
        minY = Math.min(minY, py);
        maxX = Math.max(maxX, px);
        maxY = Math.max(maxY, py);
      }
    }
  }
  return {x: minX, y: minY, w: Math.max(4, maxX - minX), h: Math.max(4, maxY - minY)};
}

export function selectionHitTest(
  elements: Record<string, unknown>[],
  sceneX: number,
  sceneY: number,
  padding = 8,
): string | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (el.isDeleted === true) continue;
    if (el.type === 'selection' || el.type === 'frame') continue;
    const b = mockElementBounds(el);
    if (!b) continue;
    if (
      sceneX >= b.x - padding &&
      sceneX <= b.x + b.w + padding &&
      sceneY >= b.y - padding &&
      sceneY <= b.y + b.h + padding
    ) {
      const id = typeof el.id === 'string' ? el.id : '';
      if (id) return id;
    }
  }
  return null;
}

export function selectionBoxIds(
  elements: Record<string, unknown>[],
  box: {x1: number; y1: number; x2: number; y2: number},
): string[] {
  const minX = Math.min(box.x1, box.x2);
  const maxX = Math.max(box.x1, box.x2);
  const minY = Math.min(box.y1, box.y2);
  const maxY = Math.max(box.y1, box.y2);
  const out: string[] = [];
  for (const el of elements) {
    if (el.isDeleted === true) continue;
    if (el.type === 'selection' || el.type === 'frame') continue;
    const b = mockElementBounds(el);
    if (!b) continue;
    const overlaps =
      b.x <= maxX && b.x + b.w >= minX && b.y <= maxY && b.y + b.h >= minY;
    if (overlaps) {
      const id = typeof el.id === 'string' ? el.id : '';
      if (id) out.push(id);
    }
  }
  return out;
}