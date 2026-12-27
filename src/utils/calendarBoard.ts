import chineseDays from 'chinese-days/dist/index.min.js';

const {getDayDetail, getHolidaysInRange, getLunarDate, getSolarTerms} = chineseDays;

export const WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export type CalendarLabelKind = 'holiday' | 'term' | 'lunar';

export type CalendarCell = {
  date: string;
  day: number;
  inMonth: boolean;
  weekday: number;
  isWeekend: boolean;
  isToday: boolean;
  isRest: boolean;
  isMakeup: boolean;
  holiday: string | null;
  lunar: string;
  solarTerm: string | null;
  label: string;
  labelKind: CalendarLabelKind;
};

export type HolidayRun = {
  name: string;
  days: number;
};

export type CalendarMonth = {
  year: number;
  month: number;
  cells: CalendarCell[];
  lunarMeta: string;
  holidayRuns: HolidayRun[];
};

export type SolarTermSummary = {
  name: string;
  date: string;
  daysSince: number;
};

export type HolidayCountdown = {
  name: string;
  date: string;
  daysLeft: number;
  inHoliday: boolean;
};

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function dateKeyToUtc(key: string): number {
  const [year, month, day] = key.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((dateKeyToUtc(to) - dateKeyToUtc(from)) / 86_400_000);
}

function parseHolidayName(name: string): string | null {
  const part = name
    .split(',')
    .map((item) => item.trim())
    .find((item) => /[\u4e00-\u9fff]/.test(item));
  return part ?? null;
}

function lunarDayLabel(date: string): string {
  const lunar = getLunarDate(date);
  return lunar.lunarDay === 1 ? lunar.lunarMonCN : lunar.lunarDayCN;
}

export function buildMonth(year: number, month: number, today: string): CalendarMonth {
  const first = new Date(year, month - 1, 1);
  const offset = (first.getDay() + 6) % 7;
  const dates: Date[] = [];
  for (let index = 0; index < 42; index += 1) {
    dates.push(new Date(year, month - 1, 1 - offset + index));
  }

  const keys = dates.map(formatDateKey);
  const terms = new Map(
    getSolarTerms(keys[0], keys[keys.length - 1]).map((term) => [term.date, term.name]),
  );

  const cells = dates.map((date, index) => {
    const key = keys[index];
    const detail = getDayDetail(key);
    const holiday = parseHolidayName(detail.name);
    const isRest = holiday !== null && !detail.work;
    const isMakeup = holiday !== null && detail.work;
    const lunar = lunarDayLabel(key);
    const solarTerm = terms.get(key) ?? null;
    const weekday = (date.getDay() + 6) % 7;
    const labelKind: CalendarLabelKind = holiday ? 'holiday' : solarTerm ? 'term' : 'lunar';
    return {
      date: key,
      day: date.getDate(),
      inMonth: date.getMonth() === month - 1,
      weekday,
      isWeekend: weekday >= 5,
      isToday: key === today,
      isRest,
      isMakeup,
      holiday,
      lunar,
      solarTerm,
      label: holiday ?? solarTerm ?? lunar,
      labelKind,
    };
  });

  const holidayRuns: HolidayRun[] = [];
  let run: HolidayRun | null = null;
  for (const cell of cells) {
    if (cell.inMonth && cell.isRest && cell.holiday) {
      if (run && run.name === cell.holiday) {
        run.days += 1;
      } else {
        run = {name: cell.holiday, days: 1};
        holidayRuns.push(run);
      }
    } else {
      run = null;
    }
  }

  const mid = getLunarDate(`${year}-${pad2(month)}-15`);
  const lunarMeta = `农历${mid.yearCyl}${mid.zodiac}年 · ${mid.lunarMonCN}`;

  return {year, month, cells, lunarMeta, holidayRuns};
}

export function getCurrentSolarTerm(today: string): SolarTermSummary | null {
  const year = Number(today.slice(0, 4));
  const terms = getSolarTerms(`${year - 1}-01-01`, today).sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const current = terms[terms.length - 1];
  if (!current) return null;
  return {name: current.name, date: current.date, daysSince: daysBetween(current.date, today)};
}

export function getNextHoliday(today: string): HolidayCountdown | null {
  const year = Number(today.slice(0, 4));
  const dates = getHolidaysInRange(`${year - 1}-12-01`, `${year + 1}-12-31`, false);
  const runs: {name: string; start: string; end: string}[] = [];
  for (const date of dates) {
    const detail = getDayDetail(date);
    const name = parseHolidayName(detail.name);
    if (!name || detail.work) continue;
    const last = runs[runs.length - 1];
    if (last && last.name === name && daysBetween(last.end, date) === 1) {
      last.end = date;
    } else {
      runs.push({name, start: date, end: date});
    }
  }
  for (const run of runs) {
    if (run.end < today) continue;
    return {
      name: run.name,
      date: run.start,
      daysLeft: Math.max(0, daysBetween(today, run.start)),
      inHoliday: run.start < today,
    };
  }
  return null;
}
