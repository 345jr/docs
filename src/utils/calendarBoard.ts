import chineseDays from 'chinese-days/dist/index.min.js';

const {getDayDetail, getHolidaysInRange, getLunarDate, getSolarTerms} = chineseDays;

export const WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export type CalendarLabelKind = 'holiday' | 'festival' | 'term' | 'lunar';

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
  occasion: string | null;
  festival: string | null;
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

const FIXED_FESTIVALS: Record<string, string> = {
  '02-14': '情人节',
  '03-08': '妇女节',
  '04-01': '愚人节',
  '06-01': '儿童节',
  '09-10': '教师节',
  '10-31': '万圣夜',
  '11-01': '万圣节',
  '12-24': '平安夜',
  '12-25': '圣诞节',
};

export function getFestival(dateKey: string): string | null {
  const fixed = FIXED_FESTIVALS[dateKey.slice(5)];
  if (fixed) return fixed;
  const [year, month, day] = dateKey.split('-').map(Number);
  if (month !== 5 && month !== 6 && month !== 11) return null;
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const occurrence = Math.floor((day - 1) / 7) + 1;
  if (month === 5 && weekday === 0 && occurrence === 2) return '母亲节';
  if (month === 6 && weekday === 0 && occurrence === 3) return '父亲节';
  if (month === 11 && weekday === 4 && occurrence === 4) return '感恩节';
  return null;
}

function festivalsOfYear(year: number): {name: string; date: string}[] {
  const list: {name: string; date: string}[] = [];
  for (let index = 0; index < 366; index += 1) {
    const date = new Date(Date.UTC(year, 0, 1 + index));
    if (date.getUTCFullYear() !== year) break;
    const key = `${year}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
    const name = getFestival(key);
    if (name) list.push({name, date: key});
  }
  return list;
}

const SOLAR_HOLIDAYS: Record<string, string> = {
  '01-01': '元旦',
  '05-01': '劳动节',
  '10-01': '国庆节',
};

const LUNAR_FESTIVALS: Record<string, string> = {
  '1-1': '春节',
  '1-15': '元宵节',
  '5-5': '端午',
  '7-7': '七夕',
  '8-15': '中秋',
  '9-9': '重阳节',
  '12-8': '腊八节',
};

function lunarFestival(date: ReturnType<typeof getLunarDate>, day: Date): string | null {
  if (date.lunarMon === 12 && date.lunarDay >= 29) {
    const tomorrow = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    if (getLunarDate(formatDateKey(tomorrow)).lunarDay === 1) return '除夕';
  }
  if (date.isLeap) return null;
  return LUNAR_FESTIVALS[`${date.lunarMon}-${date.lunarDay}`] ?? null;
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
    const lunarDate = getLunarDate(key);
    const festival =
      SOLAR_HOLIDAYS[key.slice(5)] ??
      lunarFestival(lunarDate, date) ??
      getFestival(key);
    const isRest = holiday !== null && !detail.work;
    const isMakeup = holiday !== null && detail.work;
    const lunar = lunarDate.lunarDay === 1 ? lunarDate.lunarMonCN : lunarDate.lunarDayCN;
    const solarTerm = terms.get(key) ?? null;
    const weekday = (date.getDay() + 6) % 7;
    const labelKind: CalendarLabelKind = holiday
      ? 'holiday'
      : festival
        ? 'festival'
        : solarTerm
          ? 'term'
          : 'lunar';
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
      occasion: festival ?? (solarTerm === '清明' && isRest ? '清明节' : solarTerm),
      festival,
      lunar,
      solarTerm,
      label: festival ?? solarTerm ?? holiday ?? lunar,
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
    if (run.start <= today && today <= run.end) {
      return {
        name: run.name,
        date: run.start,
        daysLeft: Math.max(0, daysBetween(today, run.start)),
        inHoliday: run.start < today,
      };
    }
  }
  const candidates: HolidayCountdown[] = [];
  for (const run of runs) {
    if (run.start <= today) continue;
    candidates.push({
      name: run.name,
      date: run.start,
      daysLeft: daysBetween(today, run.start),
      inHoliday: false,
    });
  }
  for (const targetYear of [year, year + 1]) {
    for (const item of festivalsOfYear(targetYear)) {
      if (item.date < today) continue;
      candidates.push({
        name: item.name,
        date: item.date,
        daysLeft: daysBetween(today, item.date),
        inHoliday: false,
      });
    }
  }
  candidates.sort((a, b) => a.date.localeCompare(b.date));
  return candidates[0] ?? null;
}
