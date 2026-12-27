import React, {useCallback, useEffect, useMemo, useState} from 'react';
import Layout from '@theme/Layout';
import clsx from 'clsx';
import {ChevronLeft, ChevronRight, ListChecks, Plus, Settings2} from 'lucide-react';
import {ContextMenu} from '@base-ui/react/context-menu';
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
import {fetchCalendarEvents, saveCalendarEvents} from '../utils/calendarEventsClient';
import type {CalendarEvent} from '../utils/calendarEvents';
import EventEditorDialog from '../components/calendar/EventEditorDialog';
import EventManagerDialog from '../components/calendar/EventManagerDialog';
import {EventIcon} from '../components/calendar/EventIcon';
import styles from './calendar.module.css';
import dialogStyles from '../components/calendar/calendarDialogs.module.css';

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

type DayCellProps = {
  cell: CalendarCell;
  events: CalendarEvent[];
  onAddEvent: (date: string) => void;
  onEditEvent: (event: CalendarEvent) => void;
  onManageEvents: () => void;
};

function DayCell({
  cell,
  events,
  onAddEvent,
  onEditEvent,
  onManageEvents,
}: DayCellProps): React.ReactNode {
  const description = [
    cell.date,
    cell.isToday ? '今天' : null,
    `农历${cell.lunar}`,
    cell.solarTerm,
    cell.holiday ? `${cell.holiday}${cell.isRest ? '，休息' : '，调休上班'}` : null,
    events.length > 0 ? `事件：${events.map((item) => item.title).join('、')}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const firstEvent = events[0];
  const moreCount = events.length - 1;

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger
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
            {cell.isMakeup ? (
              <span className={clsx(styles.badge, styles.makeupBadge)}>班</span>
            ) : null}
          </span>
        </div>
        {firstEvent ? (
          <div className={styles.cellEvents}>
            <button
              type="button"
              className={styles.eventChip}
              title={firstEvent.text ? `${firstEvent.title} · ${firstEvent.text}` : firstEvent.title}
              onClick={() => onEditEvent(firstEvent)}>
              <span className={styles.eventChipIcon}>
                <EventIcon name={firstEvent.icon} size={12} />
              </span>
              <span className={styles.eventChipTitle}>{firstEvent.title}</span>
            </button>
            {moreCount > 0 ? (
              <span className={styles.eventMore} title={`还有 ${moreCount} 个事件，右键查看`}>
                +{moreCount}
              </span>
            ) : null}
          </div>
        ) : (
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
        )}
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Positioner className={dialogStyles.dayMenuPositioner}>
          <ContextMenu.Popup className={dialogStyles.dayMenu}>
            <ContextMenu.Group className={dialogStyles.dayMenuGroup}>
              <ContextMenu.GroupLabel className={dialogStyles.dayMenuLabel}>
                <span>{monthDayLabel(cell.date)}</span>
                <span className={dialogStyles.dayMenuWeekday}>{weekdayLabel(cell.date)}</span>
                {cell.isToday ? <span className={dialogStyles.dayMenuToday}>今天</span> : null}
              </ContextMenu.GroupLabel>
              <ContextMenu.Item
                className={dialogStyles.dayMenuItem}
                onClick={() => onAddEvent(cell.date)}>
                <span className={dialogStyles.dayMenuIcon}>
                  <Plus size={16} aria-hidden="true" />
                </span>
                <span className={dialogStyles.dayMenuText}>添加事件</span>
              </ContextMenu.Item>
              {events.length > 0 ? (
                <>
                  <ContextMenu.Separator className={dialogStyles.dayMenuSeparator} />
                  {events.map((item) => (
                    <ContextMenu.Item
                      key={item.id}
                      className={dialogStyles.dayMenuItem}
                      onClick={() => onEditEvent(item)}>
                      <span className={dialogStyles.dayMenuIcon}>
                        <EventIcon name={item.icon} size={16} />
                      </span>
                      <span className={dialogStyles.dayMenuText}>{item.title}</span>
                      {item.text ? (
                        <span className={dialogStyles.dayMenuSub}>{item.text}</span>
                      ) : null}
                    </ContextMenu.Item>
                  ))}
                </>
              ) : null}
              <ContextMenu.Separator className={dialogStyles.dayMenuSeparator} />
              <ContextMenu.Item className={dialogStyles.dayMenuItem} onClick={onManageEvents}>
                <span className={dialogStyles.dayMenuIcon}>
                  <Settings2 size={16} aria-hidden="true" />
                </span>
                <span className={dialogStyles.dayMenuText}>管理事件</span>
              </ContextMenu.Item>
            </ContextMenu.Group>
          </ContextMenu.Popup>
        </ContextMenu.Positioner>
      </ContextMenu.Portal>
    </ContextMenu.Root>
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

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [editor, setEditor] = useState<{date: string; event: CalendarEvent | null} | null>(null);
  const [managerOpen, setManagerOpen] = useState(false);

  const loadEvents = useCallback(async () => {
    setEventsLoading(true);
    try {
      setEvents(await fetchCalendarEvents());
      setEventsError(null);
    } catch (error) {
      setEventsError(error instanceof Error ? error.message : String(error));
    } finally {
      setEventsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const item of events) {
      const list = map.get(item.date);
      if (list) list.push(item);
      else map.set(item.date, [item]);
    }
    return map;
  }, [events]);

  const saveEvent = useCallback(
    async (next: CalendarEvent) => {
      const exists = events.some((item) => item.id === next.id);
      const candidate = exists
        ? events.map((item) => (item.id === next.id ? next : item))
        : [...events, next];
      setEvents(await saveCalendarEvents(candidate));
    },
    [events],
  );

  const deleteEvent = useCallback(
    async (id: string) => {
      setEvents(await saveCalendarEvents(events.filter((item) => item.id !== id)));
    },
    [events],
  );

  const openAddEvent = useCallback((date: string) => {
    setEditor({date, event: null});
  }, []);

  const openEditEvent = useCallback((event: CalendarEvent) => {
    setEditor({date: event.date, event});
  }, []);

  const openManager = useCallback(() => setManagerOpen(true), []);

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
                <button
                  type="button"
                  className={styles.eventsButton}
                  onClick={openManager}
                  title="管理事件"
                  aria-label={events.length > 0 ? `管理事件，共 ${events.length} 个` : '管理事件'}>
                  <ListChecks size={16} aria-hidden="true" />
                  事件
                  {events.length > 0 ? (
                    <span className={styles.eventCount}>{events.length}</span>
                  ) : null}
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
                <DayCell
                  key={cell.date}
                  cell={cell}
                  events={eventsByDate.get(cell.date) ?? []}
                  onAddEvent={openAddEvent}
                  onEditEvent={openEditEvent}
                  onManageEvents={openManager}
                />
              ))}
            </div>
          ))}
        </div>

        {eventsError ? (
          <div className={styles.eventsAlert} role="alert">
            <span>事件加载失败：{eventsError}</span>
            <button
              type="button"
              className={styles.eventsRetry}
              disabled={eventsLoading}
              onClick={() => void loadEvents()}>
              {eventsLoading ? '重试中…' : '重试'}
            </button>
          </div>
        ) : null}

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
            <span className={styles.hint}>← → 切换月份 · T 回到今天 · 右键日期添加事件</span>
            <span className={styles.source}>节假日与农历数据：chinese-days</span>
          </div>
        </footer>
      </div>
      <EventEditorDialog
        open={editor !== null}
        date={editor?.date ?? today}
        event={editor?.event ?? null}
        onClose={() => setEditor(null)}
        onSave={saveEvent}
        onDelete={deleteEvent}
      />
      <EventManagerDialog
        open={managerOpen}
        events={events}
        today={today}
        onClose={() => setManagerOpen(false)}
        onEdit={(event) => {
          setManagerOpen(false);
          setEditor({date: event.date, event});
        }}
        onDelete={deleteEvent}
        onAdd={() => {
          setManagerOpen(false);
          setEditor({date: today, event: null});
        }}
      />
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
