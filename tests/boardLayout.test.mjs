import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FEATURED_GROUP_ID,
  UNGROUPED_GROUP,
  applyLayoutToBoards,
  bucketize,
  buildLayoutFromSections,
} from '../src/utils/boardLayout.ts';

const GROUPS = [
  {id: FEATURED_GROUP_ID, name: '精选', icon: 'crown', color: '#c9971a', builtin: true},
  {id: 'g_work', name: '工作', icon: 'folder', color: '#3366ff'},
];

function row(path, extra = {}) {
  return {
    path,
    title: path.replace(/\.excalidraw$/, ''),
    size: 100,
    updated_at: '2026-12-17T00:00:00Z',
    ...extra,
  };
}

function paths(sections, id) {
  return (sections.find((s) => s.id === id)?.boards || []).map((b) => b.path);
}

test('bucketize：精选白板不再进入分组和未分组', () => {
  const boards = [
    row('甲.excalidraw', {featured: true, featuredRank: 0, group: 'g_work'}),
    row('乙.excalidraw', {group: 'g_work'}),
    row('丙.excalidraw'),
  ];
  const sections = bucketize(boards, GROUPS);
  assert.deepEqual(paths(sections, FEATURED_GROUP_ID), ['甲.excalidraw']);
  assert.deepEqual(paths(sections, 'g_work'), ['乙.excalidraw']);
  assert.deepEqual(paths(sections, ''), ['丙.excalidraw']);
});

test('bucketize：精选和组内各按自己的 rank 排序', () => {
  const boards = [
    row('甲.excalidraw', {featured: true, featuredRank: 1}),
    row('乙.excalidraw', {featured: true, featuredRank: 0}),
    row('丙.excalidraw', {group: 'g_work', groupRank: 1}),
    row('丁.excalidraw', {group: 'g_work', groupRank: 0}),
  ];
  const sections = bucketize(boards, GROUPS);
  assert.deepEqual(paths(sections, FEATURED_GROUP_ID), ['乙.excalidraw', '甲.excalidraw']);
  assert.deepEqual(paths(sections, 'g_work'), ['丁.excalidraw', '丙.excalidraw']);
});

test('applyLayoutToBoards：精选白板清掉分组归属', () => {
  const layout = {
    groups: GROUPS,
    members: [{path: '甲.excalidraw', group: 'g_work'}],
    featured: ['甲.excalidraw'],
  };
  const [board] = applyLayoutToBoards([row('甲.excalidraw')], layout);
  assert.equal(board.featured, true);
  assert.equal(board.group, '');
});

test('applyLayoutToBoards：非精选白板保留分组归属', () => {
  const layout = {
    groups: GROUPS,
    members: [{path: '乙.excalidraw', group: 'g_work'}],
    featured: ['甲.excalidraw'],
  };
  const boards = applyLayoutToBoards(
    [row('甲.excalidraw'), row('乙.excalidraw')],
    layout,
  );
  const byPath = Object.fromEntries(boards.map((b) => [b.path, b]));
  assert.equal(byPath['甲.excalidraw'].group, '');
  assert.equal(byPath['乙.excalidraw'].group, 'g_work');
});

test('buildLayoutFromSections：精选白板只写进 featured，不再写进 members', () => {
  const boards = [
    row('甲.excalidraw', {featured: true}),
    row('乙.excalidraw', {group: 'g_work'}),
  ];
  const layout = buildLayoutFromSections(GROUPS, bucketize(boards, GROUPS));
  assert.deepEqual(layout.featured, ['甲.excalidraw']);
  assert.deepEqual(layout.members, [{path: '乙.excalidraw', group: 'g_work'}]);
});

test('未分类：有默认名称、图标和颜色', () => {
  assert.equal(UNGROUPED_GROUP.name, '未分类');
  assert.equal(UNGROUPED_GROUP.icon, 'inbox');
  assert.equal(UNGROUPED_GROUP.color, '#64748b');
});
