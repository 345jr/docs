import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_EVENT_ICON,
  EVENT_TEXT_MAX,
  EVENT_TITLE_MAX,
  eventDateLabel,
  eventMonthDayLabel,
  groupEventsByDate,
  isCalendarDate,
  normalizeCalendarEvents,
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

test('normalizeCalendarEvents 过滤脏数据并补齐默认图标', () => {
  const events = normalizeCalendarEvents([
    {id: ' a ', date: '2026-12-27', title: ' 发工资 ', text: ' 记得看 ', icon: 'banknote'},
    {id: 'b', date: '2026-12-28', title: '没图标', text: '', icon: ''},
    {id: 'b', date: '2026-12-29', title: '重复 id', text: '', icon: 'cake'},
    {id: '', date: '2026-12-30', title: '无 id', text: '', icon: 'cake'},
    {id: 'c', date: '2026-02-30', title: '坏日期', text: '', icon: 'cake'},
    {id: 'd', date: '2026-12-30', title: '  ', text: '', icon: 'cake'},
    {id: 'e', date: '2026-12-30', title: 'x'.repeat(EVENT_TITLE_MAX + 1), text: '', icon: 'cake'},
    {id: 'f', date: '2026-12-30', title: '文案过长', text: '字'.repeat(EVENT_TEXT_MAX + 1), icon: 'cake'},
    null,
    'nope',
  ]);
  assert.deepEqual(events, [
    {id: 'a', date: '2026-12-27', title: '发工资', text: '记得看', icon: 'banknote'},
    {id: 'b', date: '2026-12-28', title: '没图标', text: '', icon: DEFAULT_EVENT_ICON},
  ]);
  assert.deepEqual(normalizeCalendarEvents(null), []);
  assert.deepEqual(normalizeCalendarEvents({events: []}), []);
});

test('normalizeCalendarEvents 允许边界长度', () => {
  const events = normalizeCalendarEvents([
    {id: 'a', date: '2026-12-27', title: '标'.repeat(EVENT_TITLE_MAX), text: '文'.repeat(EVENT_TEXT_MAX), icon: 'cake'},
  ]);
  assert.equal(events.length, 1);
});

test('groupEventsByDate 按日期升序，同一天保持原顺序', () => {
  const groups = groupEventsByDate([
    {id: 'c', date: '2027-01-01', title: '元旦', text: '', icon: 'sparkles'},
    {id: 'a', date: '2026-12-27', title: '第一件', text: '', icon: 'cake'},
    {id: 'b', date: '2026-12-27', title: '第二件', text: '', icon: 'gift'},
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
