
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildPatch,
  changeSignature,
  createBaseline,
  isIndexSorted,
  parseScene,
  patchIsWorthwhile,
  stableStringify,
} from '../src/utils/boardPatch.ts';

function el(id, index, version, nonce, extra = {}) {
  return {
    id,
    type: 'rectangle',
    index,
    version,
    versionNonce: nonce,
    x: 0,
    y: 0,
    width: 124.30859375000001,
    height: 91.85156250000001,
    ...extra,
  };
}

function scene(elements, appState = {viewBackgroundColor: '#ffffff'}, files = {}) {
  return {type: 'excalidraw', version: 2, source: 'test', elements, appState, files};
}

function threeElements() {
  return [el('a', 'a1', 1, 11), el('b', 'a2', 2, 22), el('c', 'a3', 3, 33)];
}

test('签名只看元素版本与文件，不受视图状态影响', () => {
  const els = threeElements();
  const before = changeSignature(els, {});
  const after = changeSignature(els, {});
  assert.equal(before, after);
});

test('元素版本变化会改签名', () => {
  const before = changeSignature(threeElements(), {});
  const moved = threeElements();
  moved[1] = el('b', 'a2', 3, 99);
  assert.notEqual(before, changeSignature(moved, {}));
});

test('删除元素（isDeleted）会改签名', () => {
  const before = changeSignature(threeElements(), {});
  const deleted = threeElements();
  deleted[2] = {...deleted[2], isDeleted: true, version: 4, versionNonce: 44};
  assert.notEqual(before, changeSignature(deleted, {}));
});

test('文件变化会改签名', () => {
  const files = {f1: {dataURL: 'data:image/png;base64,AAAA'}};
  const before = changeSignature(threeElements(), files);
  const after = changeSignature(threeElements(), {
    f1: {dataURL: 'data:image/png;base64,AAAAAAAA'},
  });
  assert.notEqual(before, after);
});

test('buildPatch 只带变化的元素', () => {
  const base = scene(threeElements());
  const baseline = createBaseline(base);

  const next = scene([el('a', 'a1', 1, 11), el('b', 'a2', 9, 99), el('c', 'a3', 3, 33)]);
  const patch = buildPatch(next, baseline);

  assert.ok(patch);
  assert.equal(patch.upserts.length, 1);
  assert.equal(patch.upserts[0].id, 'b');
  assert.equal(patch.deletes, undefined);
  assert.equal(patch.appState, undefined);
  assert.equal(patch.files, undefined);
});

test('buildPatch 把消失的元素放进 deletes', () => {
  const baseline = createBaseline(scene(threeElements()));
  const next = scene([el('a', 'a1', 1, 11), el('c', 'a3', 3, 33)]);
  const patch = buildPatch(next, baseline);

  assert.ok(patch);
  assert.deepEqual(patch.deletes, ['b']);
  assert.equal(patch.upserts, undefined);
});

test('buildPatch 新增元素算 upsert，不算 delete', () => {
  const baseline = createBaseline(scene(threeElements()));
  const next = scene([...threeElements(), el('d', 'a4', 1, 44)]);
  const patch = buildPatch(next, baseline);

  assert.ok(patch);
  assert.equal(patch.upserts.length, 1);
  assert.equal(patch.upserts[0].id, 'd');
  assert.equal(patch.deletes, undefined);
});

test('appState 变了才带 appState', () => {
  const baseline = createBaseline(scene(threeElements()));
  const same = buildPatch(scene(threeElements()), baseline);
  assert.equal(same, null);

  const changed = buildPatch(
    scene(threeElements(), {viewBackgroundColor: '#000000'}),
    baseline,
  );
  assert.ok(changed);
  assert.deepEqual(changed.appState, {viewBackgroundColor: '#000000'});
  assert.equal(changed.upserts, undefined);
});

test('files 变了才带 files', () => {
  const baseline = createBaseline(scene(threeElements()));
  const patch = buildPatch(
    scene(threeElements(), undefined, {f1: {dataURL: 'r2:abc'}}),
    baseline,
  );
  assert.ok(patch);
  assert.deepEqual(Object.keys(patch.files), ['f1']);
});

test('没有任何实质改动时返回 null（页面据此不发请求）', () => {
  const base = scene(threeElements());
  const baseline = createBaseline(base);
  assert.equal(buildPatch(scene(threeElements()), baseline), null);
});

test('保存后重建基线，再算 patch 必然为 null', () => {
  const next = scene([el('a', 'a1', 5, 55), el('b', 'a2', 2, 22), el('c', 'a3', 3, 33)]);
  const baseline = createBaseline(scene(threeElements()));
  assert.ok(buildPatch(next, baseline));

  const after = createBaseline(next);
  assert.equal(buildPatch(next, after), null);
});

test('撤销回原样后 patch 为 null（不会白发一次请求）', () => {
  const original = scene(threeElements());
  const baseline = createBaseline(original);
  const edited = scene([el('a', 'a1', 7, 77), el('b', 'a2', 2, 22), el('c', 'a3', 3, 33)]);
  assert.ok(buildPatch(edited, baseline));
  assert.equal(buildPatch(original, baseline), null);
});

test('isIndexSorted：严格升序才算', () => {
  assert.equal(isIndexSorted(threeElements()), true);
  assert.equal(isIndexSorted([el('a', 'a2', 1, 1), el('b', 'a1', 1, 1)]), false);
  assert.equal(isIndexSorted([el('a', 'a1', 1, 1), el('b', 'a1', 1, 1)]), false);
  assert.equal(isIndexSorted([el('a', undefined, 1, 1)]), false);
  assert.equal(isIndexSorted([]), true);
});

test('patchIsWorthwhile：小改动走增量，大改动退回整份', () => {
  const small = {upserts: [el('a', 'a1', 1, 1)]};
  const fullBytes = new TextEncoder().encode(JSON.stringify(scene(threeElements()))).length;
  assert.equal(patchIsWorthwhile(small, fullBytes), true);

  const huge = {upserts: threeElements(), appState: {a: 1}, files: {f: {}}};
  assert.equal(patchIsWorthwhile(huge, fullBytes), false);
});

test('stableStringify 与键顺序无关', () => {
  assert.equal(
    stableStringify({b: 1, a: {d: 2, c: 3}}),
    stableStringify({a: {c: 3, d: 2}, b: 1}),
  );
  assert.notEqual(stableStringify({a: 1}), stableStringify({a: 2}));
});

test('parseScene：结构归一，坏数据返回 null', () => {
  const parsed = parseScene(
    JSON.stringify({type: 'excalidraw', elements: [{id: 'a'}], appState: {}, files: {}}),
  );
  assert.ok(parsed);
  assert.equal(parsed.elements.length, 1);
  assert.deepEqual(parsed.appState, {});

  assert.equal(parseScene('这不是 JSON'), null);
  assert.equal(parseScene('[]'), null);
  assert.equal(parseScene('null'), null);

  const noElements = parseScene('{"type":"excalidraw"}');
  assert.ok(noElements);
  assert.deepEqual(noElements.elements, []);
});

test('真实规模：117 个元素里拖动一个，增量只有 1 个元素', () => {
  const many = [];
  for (let i = 0; i < 117; i += 1) {
    many.push(el(`el${i}`, `a${i}`, 1 + i, 1000 + i, {text: '节点'.repeat(10)}));
  }
  const base = scene(many);
  const baseline = createBaseline(base);

  const moved = many.map((item, i) => (i === 42 ? {...item, version: 999, versionNonce: 1} : item));
  const next = scene(moved);
  const patch = buildPatch(next, baseline);

  assert.ok(patch);
  assert.equal(patch.upserts.length, 1);

  const patchBytes = new TextEncoder().encode(JSON.stringify(patch)).length;
  const fullBytes = new TextEncoder().encode(JSON.stringify(next)).length;
  assert.ok(
    patchBytes < fullBytes * 0.05,
    `增量 ${patchBytes} 字节应当远小于整份 ${fullBytes} 字节`,
  );
  assert.equal(patchIsWorthwhile(patch, fullBytes), true);
});

test('整份重排（导入/粘贴）时退回整份保存', () => {
  const many = [];
  for (let i = 0; i < 40; i += 1) {
    many.push(el(`el${i}`, `a${i}`, 1, 1));
  }
  const baseline = createBaseline(scene(many));
  const replaced = many.map((item) => ({...item, version: 2, versionNonce: 2}));
  const patch = buildPatch(scene(replaced), baseline);

  assert.ok(patch);
  const fullBytes = new TextEncoder().encode(JSON.stringify(scene(replaced))).length;
  assert.equal(patchIsWorthwhile(patch, fullBytes), false);
});
