import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildOverlayItems,
  changeCount,
  dayLabel,
  formatHM,
  groupHeadline,
  groupTimeText,
  groupTimeline,
  historyErrorText,
  mockElementBounds,
  remainingFileRefs,
  restoreResultText,
  selectionBoxIds,
  selectionHitTest,
  sourceLabel,
  summaryText,
  versionHeadline,
} from '../src/utils/boardHistory.ts';

function sceneEl(id, extra = {}) {
  return {id, type: 'rectangle', x: 0, y: 0, width: 100, height: 50, ...extra};
}

test('summaryText 合并消息与结构变化', () => {
  const summary = {
    total: {added: 2, removed: 1, moved: 1, modified: 0},
    categories: {
      stroke: {added: 2, removed: 1, moved: 1, modified: 0},
    },
    meaningful: true,
  };
  assert.equal(summaryText(summary), '新增 2 笔，删除 1 笔，移动 1 笔');
  assert.equal(
    summaryText(summary, '补了两笔'),
    '补了两笔（新增 2 笔，删除 1 笔，移动 1 笔）',
  );
  assert.equal(summaryText({meaningful: false}), '无内容变化');
  assert.equal(summaryText(null, '说明'), '说明');
  assert.equal(changeCount(summary), 4);
  assert.equal(changeCount({total: {added: 0, removed: 0, moved: 0, modified: 0}, reordered: 2}), 2);
});

test('groupTimeline 按本地日期分组并保留顺序', () => {
  const now = new Date(2026, 11, 23, 12, 0, 0);
  const groups = [
    {group_id: 'c', started_at: new Date(2026, 11, 23, 9, 0).toISOString(), ended_at: new Date(2026, 11, 23, 9, 5).toISOString()},
    {group_id: 'b', started_at: new Date(2026, 11, 22, 23, 50).toISOString(), ended_at: new Date(2026, 11, 22, 23, 55).toISOString()},
    {group_id: 'a', started_at: new Date(2026, 11, 22, 10, 0).toISOString(), ended_at: new Date(2026, 11, 22, 10, 0).toISOString()},
  ];
  const sections = groupTimeline(groups, now);
  assert.equal(sections.length, 2);
  assert.equal(sections[0].label, '今天');
  assert.deepEqual(sections[0].groups.map((g) => g.group_id), ['c']);
  assert.equal(sections[1].label, '昨天');
  assert.deepEqual(sections[1].groups.map((g) => g.group_id), ['b', 'a']);
  assert.equal(dayLabel('2026-12-20', now).includes('12月20日'), true);
  assert.equal(formatHM(new Date(2026, 11, 23, 8, 5)), '08:05');
  assert.equal(groupTimeText(groups[0]), '09:00–09:05');
  assert.equal(groupTimeText(groups[2]), '10:00');
});

test('标题与来源标签', () => {
  assert.equal(groupHeadline({bookmark: {name: '初稿'}, op: 'edit', source: 'manual'}), '★ 初稿');
  assert.equal(groupHeadline({op: 'restore', source: 'manual'}), '恢复');
  assert.equal(groupHeadline({op: '', source: 'ai', client: 'claude'}), 'AI · claude');
  assert.equal(versionHeadline({bookmark: '定版', op: '', source: 'manual'}), '★ 定版');
  assert.equal(versionHeadline({op: 'copy', source: 'manual'}), '另存副本');
  assert.equal(sourceLabel('manual', 'web'), '手绘');
  assert.equal(sourceLabel('other', 'some-tool'), '其他客户端 · some-tool');
});

test('buildOverlayItems 生成叠加层坐标与移动目标', () => {
  const diff = {
    from_rev: 3,
    to_rev: 4,
    summary: {total: {added: 0, removed: 0, moved: 0, modified: 0}},
    added: [{id: 'a', type: 'rectangle', x: 10, y: 20, w: 30, h: 40}],
    removed: [{id: 'r', type: 'rectangle', x: 1, y: 2, w: 3, h: 4}],
    moved: [{id: 'm', type: 'rectangle', x: 5, y: 6, w: 7, h: 8, to_x: 50, to_y: 60}],
    modified: [{id: 'f', type: 'text', x: 9, y: 9}],
    ids_mismatch: false,
    full_redraw: false,
    recommended: 'overlay',
  };
  const items = buildOverlayItems(diff);
  assert.equal(items.length, 4);
  const byKind = Object.fromEntries(items.map((i) => [i.kind, i]));
  assert.deepEqual(
    {x: byKind.added.x, y: byKind.added.y, w: byKind.added.w, h: byKind.added.h},
    {x: 10, y: 20, w: 30, h: 40},
  );
  assert.equal(byKind.moved.x, 5);
  assert.equal(byKind.moved.toX, 50);
  assert.equal(byKind.moved.toY, 60);
  assert.ok(byKind.modified.w >= 8 && byKind.modified.h >= 8);
  assert.equal(new Set(items.map((i) => i.kind)).size, 4);
});

test('remainingFileRefs 统计残留的外置图片引用', () => {
  const hash = 'a'.repeat(64);
  const key = `r2:${hash}.png`;
  const content = JSON.stringify({
    files: {[key]: 'x'},
    note: key,
  });
  assert.equal(remainingFileRefs(content), 2);
  assert.equal(remainingFileRefs('{"files":{}}'), 0);
  assert.equal(remainingFileRefs('not json'), 0);
});

test('错误与恢复结果文案', () => {
  assert.equal(historyErrorText({code: 'history_corrupt'}).includes('损坏'), true);
  assert.equal(historyErrorText({status: 401}), '登录已过期，请重新登录');
  assert.equal(historyErrorText({status: 503}).includes('暂时不可用'), true);
  assert.equal(historyErrorText({status: 409}), '白板已有更新版本，请重新比较后再操作');
  assert.equal(
    restoreResultText({unchanged: false, rev: 9, restored: 3, skipped: 1}),
    '已恢复到 V9；恢复 3 个元素；跳过 1 个',
  );
  assert.equal(
    restoreResultText({unchanged: true, rev: 9, restored: 0, skipped: 0}).includes('无需恢复'),
    true,
  );
});

test('mockElementBounds 支持多点折线', () => {
  const stroke = {
    id: 's',
    type: 'freedraw',
    x: 10,
    y: 10,
    width: 100,
    height: 20,
    points: [
      [0, 0],
      [80, 60],
      [40, 80],
    ],
  };
  const b = mockElementBounds(stroke);
  assert.deepEqual(b, {x: 10, y: 10, w: 100, h: 80});
  assert.equal(mockElementBounds({id: 'd', x: 0, y: 0, isDeleted: true}), null);
  assert.equal(mockElementBounds({id: 'bad'}), null);
});

test('selectionHitTest 命中顶层元素并跳过 deleted/frame', () => {
  const elements = [
    sceneEl('bottom', {x: 0, y: 0, width: 200, height: 200}),
    sceneEl('top', {x: 50, y: 50, width: 40, height: 40}),
    sceneEl('frame', {x: 0, y: 0, width: 300, height: 300, type: 'frame'}),
    sceneEl('deleted', {x: 50, y: 50, width: 40, height: 40, isDeleted: true}),
  ];
  assert.equal(selectionHitTest(elements, 60, 60, 0), 'top');
  assert.equal(selectionHitTest(elements, 10, 10, 0), 'bottom');
  assert.equal(selectionHitTest(elements, 500, 500, 0), null);
  assert.equal(selectionHitTest([sceneEl('tiny', {x: 0, y: 0, width: 5, height: 5})], 10, 10, 2), null);
});

test('selectionBoxIds 框选相交元素', () => {
  const elements = [
    sceneEl('a', {x: 0, y: 0, width: 50, height: 50}),
    sceneEl('b', {x: 100, y: 100, width: 50, height: 50}),
    sceneEl('c', {x: 300, y: 300, width: 10, height: 10, isDeleted: true}),
  ];
  const ids = selectionBoxIds(elements, {x1: -10, y1: -10, x2: 60, y2: 60});
  assert.deepEqual(ids, ['a']);
  const both = selectionBoxIds(elements, {x1: 25, y1: 25, x2: 140, y2: 140});
  assert.deepEqual(both, ['a', 'b']);
  assert.deepEqual(selectionBoxIds(elements, {x1: 500, y1: 500, x2: 600, y2: 600}), []);
});