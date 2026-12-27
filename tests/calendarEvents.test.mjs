import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_EVENT_ICON,
  EVENT_ASSIGNMENTS_MAX,
  EVENT_PRESETS_MAX,
  EVENT_TEXT_MAX,
  EVENT_TITLE_MAX,
  countPresetUsage,
  emptyCalendarEventData,
  eventDateLabel,
  eventMonthDayLabel,
  groupEventsByDate,
  isCalendarDate,
  normalizeCalendarEventData,
  resolveCalendarEvents,
  weekdayIndex,
} from '../src/utils/calendarEvents.ts';

test('isCalendarDate 校验格式与真实日期', () => {
  assert.equal(isCalendarDate('2026-12-27'), true);
  assert.equal(isCalendarDate('2028-02-29'), true);
  assert.equal(isCalendarDate('2026-02-29'), false);
  assert.equal(isCalendarDate('2026-13-01'), false);
  assert.equal(isCalendarDate('2026-12-32'), false);
  assert.equal(isCalendarDate('20261227'), false);
  assert.equal(isCalendarDate(''), false);
});

test('normalizeCalendarEventData 过滤脏数据并补齐默认图标', () => {
  const data = normalizeCalendarEventData({
    presets: [
      {id: ' a ', title: ' 发工资 ', text: ' 记得看 ', icon: 'banknote'},
      {id: 'b', title: '没图标', text: '', icon: ''},
      {id: 'b', title: '重复 id', text: '', icon: 'cake'},
      {id: '', title: '无 id', text: '', icon: 'cake'},
      {id: 'd', title: '  ', text: '', icon: 'cake'},
      {id: 'e', title: 'x'.repeat(EVENT_TITLE_MAX + 1), text: '', icon: 'cake'},
      {id: 'f', title: '文案过长', text: '字'.repeat(EVENT_TEXT_MAX + 1), icon: 'cake'},
      null,
      'nope',
    ],
    assignments: [
      {id: 'a1', date: '2026-12-27', presetId: 'a'},
      {id: 'a2', date: '2026-12-27', presetId: ' a '},
      {id: 'a3', date: '2026-02-30', presetId: 'a'},
      {id: 'a4', date: '2026-12-28', presetId: 'missing'},
      {id: 'a5', date: '2026-12-28', presetId: 'b'},
      {id: 'a1', date: '2026-12-29', presetId: 'b'},
      {id: '', date: '2026-12-29', presetId: 'b'},
      {id: 'a6', date: '2026-12-29', presetId: 'b', extra: 'ignored'},
    ],
  });
  assert.deepEqual(data, {
    presets: [
      {id: 'a', title: '发工资', text: '记得看', icon: 'banknote'},
      {id: 'b', title: '没图标', text: '', icon: DEFAULT_EVENT_ICON},
    ],
    assignments: [
      {id: 'a1', date: '2026-12-27', presetId: 'a'},
      {id: 'a5', date: '2026-12-28', presetId: 'b'},
      {id: 'a6', date: '2026-12-29', presetId: 'b'},
    ],
  });
  assert.deepEqual(normalizeCalendarEventData(null), emptyCalendarEventData());
  assert.deepEqual(normalizeCalendarEventData({events: []}), emptyCalendarEventData());
  assert.deepEqual(normalizeCalendarEventData({presets: [], assignments: []}), emptyCalendarEventData());
});

test('normalizeCalendarEventData 允许边界长度', () => {
  const data = normalizeCalendarEventData({
    presets: [
      {
        id: 'a',
        title: '标'.repeat(EVENT_TITLE_MAX),
        text: '文'.repeat(EVENT_TEXT_MAX),
        icon: 'cake',
      },
    ],
    assignments: [{id: 'x', date: '2026-12-27', presetId: 'a'}],
  });
  assert.equal(data.presets.length, 1);
  assert.equal(data.assignments.length, 1);
});

test('normalizeCalendarEventData 截断超出上限的预设与安排', () => {
  const presets = Array.from({length: EVENT_PRESETS_MAX + 5}, (_, index) => ({
    id: `p${index}`,
    title: `事件 ${index}`,
    text: '',
    icon: 'sparkles',
  }));
  const assignments = Array.from({length: EVENT_ASSIGNMENTS_MAX + 5}, (_, index) => ({
    id: `a${index}`,
    date: new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
    presetId: 'p0',
  }));
  const data = normalizeCalendarEventData({presets, assignments});
  assert.equal(data.presets.length, EVENT_PRESETS_MAX);
  assert.equal(data.assignments.length, EVENT_ASSIGNMENTS_MAX);
});

test('resolveCalendarEvents 按引用解析预设并跳过不存在的预设', () => {
  const data = {
    presets: [{id: 'p1', title: '交房租', text: '别忘了转账', icon: 'wallet'}],
    assignments: [
      {id: 'x', date: '2026-12-27', presetId: 'p1'},
      {id: 'y', date: '2026-12-28', presetId: 'missing'},
    ],
  };
  assert.deepEqual(resolveCalendarEvents(data), [
    {
      id: 'x',
      date: '2026-12-27',
      presetId: 'p1',
      title: '交房租',
      text: '别忘了转账',
      icon: 'wallet',
    },
  ]);
  assert.equal(countPresetUsage(data.assignments, 'p1'), 1);
  assert.equal(countPresetUsage(data.assignments, 'nope'), 0);
  assert.deepEqual(resolveCalendarEvents(emptyCalendarEventData()), []);
});

test('修改预设后，已安排的日期都会拿到新的内容', () => {
  const data = {
    presets: [{id: 'p1', title: '旧标题', text: '', icon: 'sparkles'}],
    assignments: [
      {id: 'x', date: '2026-12-27', presetId: 'p1'},
      {id: 'y', date: '2027-01-01', presetId: 'p1'},
    ],
  };
  data.presets[0].title = '新标题';
  data.presets[0].icon = 'cake';
  assert.deepEqual(
    resolveCalendarEvents(data).map((event) => [event.id, event.title, event.icon]),
    [
      ['x', '新标题', 'cake'],
      ['y', '新标题', 'cake'],
    ],
  );
  assert.equal(countPresetUsage(data.assignments, 'p1'), 2);
});

test('groupEventsByDate 按日期升序，同一天保持原顺序', () => {
  const groups = groupEventsByDate([
    {id: 'c', date: '2027-01-01', presetId: 'p3', title: '元旦', text: '', icon: 'sparkles'},
    {id: 'a', date: '2026-12-27', presetId: 'p1', title: '第一件', text: '', icon: 'cake'},
    {id: 'b', date: '2026-12-27', presetId: 'p2', title: '第二件', text: '', icon: 'gift'},
  ]);
  assert.deepEqual(
    groups.map((group) => group.date),
    ['2026-12-27', '2027-01-01'],
  );
  assert.deepEqual(
    groups[0].events.map((event) => event.id),
    ['a', 'b'],
  );
  assert.deepEqual(groupEventsByDate([]), []);
});

test('日期展示与星期索引', () => {
  assert.equal(eventDateLabel('2026-12-27'), '2026年12月27日');
  assert.equal(eventMonthDayLabel('2026-12-27'), '12月27日');
  assert.equal(weekdayIndex('2026-12-27'), 6);
  assert.equal(weekdayIndex('2026-12-28'), 0);
  assert.equal(weekdayIndex('2027-01-01'), 4);
});
