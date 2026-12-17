import test from 'node:test';
import assert from 'node:assert/strict';

import {
  newBoardPaths,
  sameBoardList,
  sameGroupList,
} from '../src/utils/boardListSync.ts';

function row(path, extra = {}) {
  return {
    path,
    title: path.replace(/\.excalidraw$/, ''),
    size: 100,
    updated_at: '2026-12-17T00:00:00Z',
    group: '',
    featured: false,
    ...extra,
  };
}

test('sameBoardList：字段全同才算一致', () => {
  const a = [row('甲.excalidraw'), row('乙.excalidraw')];
  assert.equal(sameBoardList(a, a.map((b) => ({...b}))), true);
  assert.equal(sameBoardList(a, a), true);
  assert.equal(sameBoardList(a, [a[1], a[0]]), false);
  assert.equal(sameBoardList(a, [a[0]]), false);
  assert.equal(sameBoardList(a, [a[0], {...a[1], title: '改了' }]), false);
  assert.equal(sameBoardList(a, [a[0], {...a[1], size: 101}]), false);
  assert.equal(sameBoardList(a, [a[0], {...a[1], updated_at: '2026-12-17T00:00:01Z'}]), false);
  assert.equal(sameBoardList(a, [a[0], {...a[1], group: 'g_1'}]), false);
  assert.equal(sameBoardList(a, [a[0], {...a[1], featured: true}]), false);
});

test('sameBoardList：分组缺省与空串等价', () => {
  const a = [row('甲.excalidraw', {group: ''})];
  const b = [{path: '甲.excalidraw', title: '甲', size: 100, updated_at: '2026-12-17T00:00:00Z'}];
  assert.equal(sameBoardList(a, b), true);
});

test('sameGroupList：分组顺序与字段都要一致', () => {
  const g = {id: 'g_1', name: '工作', icon: 'briefcase', color: '#3b82f6'};
  const featured = {id: 'featured', name: '精选', icon: 'crown', color: '#c9971a', builtin: true};
  assert.equal(sameGroupList([featured, g], [featured, {...g}]), true);
  assert.equal(sameGroupList([featured, g], [g, featured]), false);
  assert.equal(sameGroupList([featured, g], [featured, {...g, name: '杂项'}]), false);
  assert.equal(sameGroupList([featured, g], [featured, {...g, color: '#000000'}]), false);
  assert.equal(sameGroupList([featured], [featured, g]), false);
  assert.equal(sameGroupList([featured], [{...featured, builtin: false}]), false);
});

test('newBoardPaths：只报新出现的 path', () => {
  const prev = [row('甲.excalidraw'), row('乙.excalidraw')];
  assert.deepEqual(newBoardPaths(prev, [row('甲.excalidraw'), row('乙.excalidraw'), row('丙.excalidraw')]), ['丙.excalidraw']);
  assert.deepEqual(newBoardPaths(prev, [row('甲.excalidraw'), row('乙改.excalidraw')]), ['乙改.excalidraw']);
  assert.deepEqual(newBoardPaths(prev, prev), []);
  assert.deepEqual(newBoardPaths(null, prev), []);
});
