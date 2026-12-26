import test from 'node:test';
import assert from 'node:assert/strict';

import {
  readCollapsedGroups,
  writeCollapsedGroups,
} from '../src/utils/boardGroupCollapse.ts';

function stubStorage(initial = {}) {
  const store = {...initial};
  globalThis.localStorage = {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => {
      store[key] = String(value);
    },
  };
  return store;
}

test('writeCollapsedGroups 写入后 readCollapsedGroups 能读回', () => {
  const store = stubStorage();
  writeCollapsedGroups(new Set(['featured', 'g_work']));
  assert.deepEqual([...readCollapsedGroups()].sort(), ['featured', 'g_work']);
  const [saved] = Object.values(store);
  assert.deepEqual(JSON.parse(saved).sort(), ['featured', 'g_work']);
});

test('readCollapsedGroups 忽略非数组、非字符串项和坏 JSON', () => {
  stubStorage({'docs-whiteboard-collapsed-groups-v1': '{"bad":true}'});
  assert.deepEqual([...readCollapsedGroups()], []);
  stubStorage({'docs-whiteboard-collapsed-groups-v1': 'not json'});
  assert.deepEqual([...readCollapsedGroups()], []);
  stubStorage({'docs-whiteboard-collapsed-groups-v1': '["g_work", 1, null, "featured"]'});
  assert.deepEqual([...readCollapsedGroups()].sort(), ['featured', 'g_work']);
});

test('localStorage 不可用时读写不抛错', () => {
  globalThis.localStorage = {
    getItem: () => {
      throw new Error('denied');
    },
    setItem: () => {
      throw new Error('denied');
    },
  };
  assert.deepEqual([...readCollapsedGroups()], []);
  assert.doesNotThrow(() => writeCollapsedGroups(new Set(['g_work'])));
});
