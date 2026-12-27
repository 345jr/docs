import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WEEKDAY_LABELS,
  buildMonth,
  daysBetween,
  formatDateKey,
  getCurrentSolarTerm,
  getNextHoliday,
} from '../src/utils/calendarBoard.ts';

const october = buildMonth(2026, 10, '2026-10-01');

function cell(month, date) {
  return month.cells.find((item) => item.date === date);
}

test('日历网格固定 42 天，周一开头，含前后月补齐', () => {
  assert.equal(october.cells.length, 42);
  assert.equal(october.cells[0].date, '2026-09-28');
  assert.equal(october.cells[0].weekday, 0);
  assert.equal(october.cells[0].inMonth, false);
  assert.equal(october.cells[41].date, '2026-11-08');
  assert.equal(october.cells[41].inMonth, false);
  assert.deepEqual(
    october.cells.slice(0, 7).map((item) => item.weekday),
    [0, 1, 2, 3, 4, 5, 6],
  );
  assert.equal(october.cells.filter((item) => item.inMonth).length, 31);
  assert.equal(WEEKDAY_LABELS[0], '周一');
  assert.equal(WEEKDAY_LABELS[6], '周日');
});

test('今天只匹配传入的日期，并在跨月补位格中也能高亮', () => {
  const month = buildMonth(2026, 10, '2026-10-01');
  assert.deepEqual(
    month.cells.filter((item) => item.isToday).map((item) => item.date),
    ['2026-10-01'],
  );
  assert.equal(cell(month, '2026-09-28').isToday, false);
  const outsideToday = buildMonth(2026, 10, '2026-09-28');
  assert.equal(cell(outsideToday, '2026-09-28').isToday, true);
  assert.equal(cell(outsideToday, '2026-10-01').isToday, false);
});

test('法定节假日标休，调休上班标班，普通工作日不标', () => {
  assert.equal(cell(october, '2026-10-01').isRest, true);
  assert.equal(cell(october, '2026-10-01').holiday, '国庆节');
  assert.equal(cell(october, '2026-10-01').label, '国庆节');
  assert.equal(cell(october, '2026-10-01').labelKind, 'holiday');
  assert.equal(cell(october, '2026-10-10').isMakeup, true);
  assert.equal(cell(october, '2026-10-10').isRest, false);
  assert.equal(cell(october, '2026-09-30').isRest, false);
  assert.equal(cell(october, '2026-09-30').isMakeup, false);
  assert.equal(cell(october, '2026-09-30').holiday, null);
  assert.equal(cell(october, '2026-10-01').isWeekend, false);
  assert.equal(cell(october, '2026-10-03').isWeekend, true);
});

test('按月汇总连续假期天数', () => {
  assert.deepEqual(october.holidayRuns, [{name: '国庆节', days: 7}]);
  const september = buildMonth(2026, 9, '2026-10-01');
  assert.ok(september.holidayRuns.some((run) => run.name === '中秋'));
  assert.equal(october.lunarMeta, '农历丙午马年 · 九月');
});

test('节气优先于农历显示，且非假日的节气不标休', () => {
  const december = buildMonth(2026, 12, '2026-12-27');
  const term = cell(december, '2026-12-22');
  assert.equal(term.solarTerm, '冬至');
  assert.equal(term.label, '冬至');
  assert.equal(term.labelKind, 'term');
  assert.equal(term.isRest, false);
  assert.equal(cell(december, '2026-12-07').label, '大雪');
  assert.equal(cell(december, '2026-12-27').labelKind, 'lunar');
  assert.equal(cell(december, '2026-12-27').isToday, true);
  assert.equal(cell(december, '2026-12-27').isWeekend, true);
});

test('农历初一显示月份，其余显示日名', () => {
  assert.equal(cell(october, '2026-10-10').lunar, '九月');
  assert.equal(cell(october, '2026-10-01').lunar, '廿一');
});

test('格式化日期使用本地年月日并补零', () => {
  assert.equal(formatDateKey(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(formatDateKey(new Date(2026, 11, 27)), '2026-12-27');
});

test('当前节气取最近一个已过的节气，并按天计算已过天数', () => {
  assert.deepEqual(getCurrentSolarTerm('2026-12-27'), {
    name: '冬至',
    date: '2026-12-22',
    daysSince: 5,
  });
  assert.equal(getCurrentSolarTerm('2026-12-22').daysSince, 0);
  assert.equal(getCurrentSolarTerm('2027-01-01').name, '冬至');
  assert.equal(getCurrentSolarTerm('2027-01-01').daysSince, 10);
  assert.deepEqual(getCurrentSolarTerm('2027-01-05'), {
    name: '小寒',
    date: '2027-01-05',
    daysSince: 0,
  });
});

test('下一个节日取最近的假期起始日并计算倒计时', () => {
  assert.deepEqual(getNextHoliday('2026-12-27'), {
    name: '元旦',
    date: '2027-01-01',
    daysLeft: 5,
    inHoliday: false,
  });
  assert.equal(getNextHoliday('2027-01-01').daysLeft, 0);
  assert.equal(getNextHoliday('2027-01-01').inHoliday, false);
  assert.deepEqual(getNextHoliday('2027-01-02'), {
    name: '元旦',
    date: '2027-01-01',
    daysLeft: 0,
    inHoliday: true,
  });
  assert.deepEqual(getNextHoliday('2027-01-04'), {
    name: '春节',
    date: '2027-02-05',
    daysLeft: 32,
    inHoliday: false,
  });
  assert.equal(getNextHoliday('2027-12-31'), null);
});

test('日期差按 UTC 天计算，不受夏令时影响', () => {
  assert.equal(daysBetween('2026-12-27', '2027-01-01'), 5);
  assert.equal(daysBetween('2027-02-28', '2027-03-01'), 1);
  assert.equal(daysBetween('2028-02-28', '2028-03-01'), 2);
  assert.equal(daysBetween('2027-01-01', '2026-12-27'), -5);
});
