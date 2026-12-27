import React, {useCallback, useEffect, useMemo, useState} from 'react';
import Layout from '@theme/Layout';
import clsx from 'clsx';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import toast, {Toaster} from 'react-hot-toast';
import LoginForm from '../components/LoginForm';
import {UNAUTHORIZED_EVENT, probeSession, unlock} from '../utils/privateAuth';
import {
  WEEKDAY_LABELS,
  buildMonth,
  formatDateKey,
  getCurrentSolarTerm,
  getNextHoliday,
} from '../utils/calendarBoard';
import type {CalendarCell} from '../utils/calendarBoard';
import styles from './calendar.module.css';

type MonthView = {year: number; month: number};

function viewFromDate(date: Date): MonthView {
  return {year: date.getFullYear(), month: date.getMonth() + 1};
}

function monthDayLabel(key: string): string {
  const [, month, day] = key.split('-').map(Number);
  return `${month}月${day}日`;
}

function weekdayLabel(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  return WEEKDAY_LABELS[(new Date(year, month - 1, day).getDay() + 6) % 7];
}

function DayCell({cell}: {cell: CalendarCell}): React.ReactNode {
  const description = [
    cell.date,
    cell.isToday ? '今天' : null,
    `农历${cell.lunar}`,
    cell.solarTerm,
    cell.holiday ? `${cell.holiday}${cell.isRest ? '，休息' : '，调休上班'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      role="gridcell"
      className={clsx(
        styles.cell,
        !cell.inMonth && styles.outside,
        cell.isWeekend && styles.weekend,
        cell.isRest && styles.rest,
        cell.isMakeup && styles.makeup,
        cell.isToday && styles.today,
      )}
      aria-label={description}
      aria-current={cell.isToday ? 'date' : undefined}
      title={description}>
      <div className={styles.cellTop}>
        <span className={styles.day}>{cell.day}</span>
        <span className={styles.flags}>
          {cell.isToday ? <span className={styles.todayLabel}>今天</span> : null}
          {cell.isRest ? <span className={clsx(styles.badge, styles.restBadge)}>休</span> : null}
          {cell.isMakeup ? <span className={clsx(styles.badge, styles.makeupBadge)}>班</span> : null}
        </span>
      </div>
      <div className={styles.cellBottom}>
        <span
          className={clsx(
            styles.label,
            cell.labelKind === 'holiday' && styles.holidayLabel,
            cell.labelKind === 'term' && styles.termLabel,
          )}>
          {cell.label}
        </span>
      </div>
    </div>
  );
}

function Almanac({today}: {today: string}): React.ReactNode {
  const term = useMemo(() => getCurrentSolarTerm(today), [today]);
  const holiday = useMemo(() => getNextHoliday(today), [today]);

  return (
    <aside className={styles.almanac} aria-label="节气与节日倒计时">
      <div className={styles.almanacItem}>
        <span className={styles.almanacLabel}>当前节气</span>
        {term ? (
          <>
            <span className={styles.almanacMain}>
              <span className={styles.almanacName}>{term.name}</span>
              <span className={styles.almanacDate}>{monthDayLabel(term.date)}</span>
            </span>
            <span className={styles.almanacSub}>已过 {term.daysSince} 天</span>
          </>
        ) : (
          <span className={styles.almanacSub}>暂无数据</span>
        )}
      </div>
      <span className={styles.almanacDivider} aria-hidden="true" />
      <div className={styles.almanacItem}>
        <span className={styles.almanacLabel}>下一个节日</span>
        {holiday ? (
          <>
            <span className={styles.almanacMain}>
              <span className={styles.almanacName}>{holiday.name}</span>
              <span className={styles.almanacDate}>
                {monthDayLabel(holiday.date)} · {weekdayLabel(holiday.date)}
              </span>
            </span>
            <span className={styles.almanacSub}>
              {holiday.inHoliday ? (
                <span className={styles.almanacToday}>假期中</span>
              ) : holiday.daysLeft === 0 ? (
                <span className={styles.almanacToday}>就是今天</span>
              ) : (
                <>
                  还有 <strong className={styles.almanacDays}>{holiday.daysLeft}</strong> 天
                </>
              )}
            </span>
          </>
        ) : (
          <span className={styles.almanacSub}>暂无数据</span>
        )}
      </div>
    </aside>
  );
}

function CalendarBoard(): React.ReactNode {
  const [view, setView] = useState<MonthView>(() => viewFromDate(new Date()));
  const [today, setToday] = useState<string>(() => formatDateKey(new Date()));

  useEffect(() => {
    const id = window.setInterval(() => {
      const next = formatDateKey(new Date());
      setToday((prev) => (prev === next ? prev : next));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const month = useMemo(() => buildMonth(view.year, view.month, today), [view, today]);

  const shiftMonth = useCallback((delta: number) => {
    setView((current) => {
      const next = new Date(current.year, current.month - 1 + delta, 1);
      return viewFromDate(next);
    });
  }, []);

  const goToToday = useCallback(() => {
    const now = new Date();
    setToday(formatDateKey(now));
    setView(viewFromDate(now));
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        shiftMonth(-1);
      } else if (event.key === 'ArrowRight') {
        shiftMonth(1);
      } else if (event.key.toLowerCase() === 't') {
        goToToday();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shiftMonth, goToToday]);

  const monthKey = `${view.year}-${view.month}`;

  return (
    <main className={styles.page}>
      <div className={styles.inner}>
        <header className={styles.header}>
          <div className={styles.heading}>
            <p className={styles.eyebrow}>日历板</p>
            <div className={styles.titleRow}>
              <h1 className={styles.title} aria-live="polite" aria-atomic="true">
                {view.year}
                <span className={styles.titleUnit}>年</span>
                {view.month}
                <span className={styles.titleUnit}>月</span>
              </h1>
              <div className={styles.controls} role="group" aria-label="切换月份">
                <button
                  type="button"
                  className={styles.navButton}
                  onClick={() => shiftMonth(-1)}
                  aria-label="上个月"
                  title="上个月（←）">
                  <ChevronLeft size={20} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={styles.todayButton}
                  onClick={goToToday}
                  title="回到今天（T）">
                  今天
                </button>
                <button
                  type="button"
                  className={styles.navButton}
                  onClick={() => shiftMonth(1)}
                  aria-label="下个月"
                  title="下个月（→）">
                  <ChevronRight size={20} aria-hidden="true" />
                </button>
              </div>
            </div>
            <p className={styles.meta}>
              <span>{month.lunarMeta}</span>
              {month.holidayRuns.length > 0 ? (
                <>
                  <span className={styles.metaSep} aria-hidden="true">
                    ·
                  </span>
                  <span>假期 {month.holidayRuns.map((run) => `${run.name} ${run.days} 天`).join(' / ')}</span>
                </>
              ) : null}
            </p>
          </div>
          <Almanac today={today} />
        </header>

        <div className={styles.weekdays} aria-hidden="true">
          {WEEKDAY_LABELS.map((label, index) => (
            <div key={label} className={clsx(styles.weekday, index >= 5 && styles.weekend)}>
              {label}
            </div>
          ))}
        </div>

        <div
          key={monthKey}
          className={styles.grid}
          role="grid"
          aria-label={`${view.year}年${view.month}月日历`}>
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <div key={row} className={styles.row} role="row">
              {month.cells.slice(row * 7, row * 7 + 7).map((cell) => (
                <DayCell key={cell.date} cell={cell} />
              ))}
            </div>
          ))}
        </div>

        <footer className={styles.footer}>
          <div className={styles.legend}>
            <span className={styles.legendItem}>
              <span className={styles.legendToday} aria-hidden="true" />
              今天
            </span>
            <span className={styles.legendItem}>
              <span className={clsx(styles.badge, styles.restBadge)} aria-hidden="true">
                休
              </span>
              法定节假日
            </span>
            <span className={styles.legendItem}>
              <span className={clsx(styles.badge, styles.makeupBadge)} aria-hidden="true">
                班
              </span>
              调休上班
            </span>
          </div>
          <div className={styles.footerRight}>
            <span className={styles.hint}>← → 切换月份 · T 回到今天</span>
            <span className={styles.source}>节假日与农历数据：chinese-days</span>
          </div>
        </footer>
      </div>
    </main>
  );
}

export default function CalendarPage(): React.ReactNode {
  const [mounted, setMounted] = useState(false);
  const [checking, setChecking] = useState(true);
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    setMounted(true);
    let cancelled = false;
    probeSession()
      .then((ok) => {
        if (!cancelled) setAuthed(ok);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    const onUnauthorized = () => setAuthed(false);
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      cancelled = true;
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, []);

  return (
    <Layout title="日历板" description="按月查看日期、节假日与农历" noFooter>
      <Toaster position="top-center" toastOptions={{duration: 4000}} />
      {!mounted || checking ? null : !authed ? (
        <LoginForm
          title="日历板"
          onSubmit={async (key) => {
            await unlock(key);
            setAuthed(true);
            toast.success('已解锁');
          }}
        />
      ) : (
        <CalendarBoard />
      )}
    </Layout>
  );
}
