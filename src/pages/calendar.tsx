import React, {useCallback, useEffect, useMemo, useState} from 'react';
import Layout from '@theme/Layout';
import clsx from 'clsx';
import {
  ChevronLeft,
  ChevronRight,
  CircleMinus,
  ListChecks,
  Plus,
  Settings2,
} from 'lucide-react';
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
import {createEventId, emptyCalendarEventData, resolveCalendarEvents} from '../utils/calendarEvents';
import type {CalendarEvent, CalendarEventData, CalendarEventPreset} from '../utils/calendarEvents';
import EventEditorDialog from '../components/calendar/EventEditorDialog';
import EventManagerDialog from '../components/calendar/EventManagerDialog';
import EventPresetPickerDialog from '../components/calendar/EventPresetPickerDialog';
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
  onRemoveEvent: (event: CalendarEvent) => void;
  onManageEvents: () => void;
};

function DayCell({
  cell,
  events,
  onAddEvent,
  onRemoveEvent,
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
              onClick={() => onAddEvent(cell.date)}>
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
                  <ContextMenu.SubmenuRoot>
                    <ContextMenu.SubmenuTrigger className={dialogStyles.dayMenuItem}>
                      <span className={dialogStyles.dayMenuIcon}>
                        <CircleMinus size={16} aria-hidden="true" />
                      </span>
                      <span className={dialogStyles.dayMenuText}>移除事件</span>
                      <ChevronRight size={14} aria-hidden="true" />
                    </ContextMenu.SubmenuTrigger>
                    <ContextMenu.Portal>
                      <ContextMenu.Positioner
                        className={dialogStyles.dayMenuPositioner}
                        sideOffset={4}>
                        <ContextMenu.Popup className={dialogStyles.dayMenu}>
                          {events.map((item) => (
                            <ContextMenu.Item
                              key={item.id}
                              className={dialogStyles.dayMenuItem}
                              onClick={() => onRemoveEvent(item)}>
                              <span className={dialogStyles.dayMenuIcon}>
                                <EventIcon name={item.icon} size={16} />
                              </span>
                              <span className={dialogStyles.dayMenuText}>{item.title}</span>
                            </ContextMenu.Item>
                          ))}
                        </ContextMenu.Popup>
                      </ContextMenu.Positioner>
                    </ContextMenu.Portal>
                  </ContextMenu.SubmenuRoot>
                </>
              ) : null}
              <ContextMenu.Separator className={dialogStyles.dayMenuSeparator} />
              <ContextMenu.Item className={dialogStyles.dayMenuItem} onClick={onManageEvents}>
                <span className={dialogStyles.dayMenuIcon}>
                  <Settings2 size={16} aria-hidden="true" />
                </span>
                <span className={dialogStyles.dayMenuText}>管理事件库</span>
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

  const [eventData, setEventData] = useState<CalendarEventData>(() => emptyCalendarEventData());
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [editor, setEditor] = useState<{
    preset: CalendarEventPreset | null;
    assignDate: string | null;
  } | null>(null);
  const [pickerDate, setPickerDate] = useState<string | null>(null);
  const [managerOpen, setManagerOpen] = useState(false);

  const loadEvents = useCallback(async () => {
    setEventsLoading(true);
    try {
      setEventData(await fetchCalendarEvents());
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

  const events = useMemo(() => resolveCalendarEvents(eventData), [eventData]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const item of events) {
      const list = map.get(item.date);
      if (list) list.push(item);
      else map.set(item.date, [item]);
    }
    return map;
  }, [events]);

  const usageByPreset = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of eventData.assignments) {
      map.set(item.presetId, (map.get(item.presetId) ?? 0) + 1);
    }
    return map;
  }, [eventData.assignments]);

  const datesByPreset = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const item of eventData.assignments) {
      const list = map.get(item.presetId);
      if (list) list.push(item.date);
      else map.set(item.presetId, [item.date]);
    }
    for (const list of map.values()) list.sort((a, b) => a.localeCompare(b));
    return map;
  }, [eventData.assignments]);

  const commitEventData = useCallback(async (next: CalendarEventData) => {
    setEventData(await saveCalendarEvents(next));
  }, []);

  const savePreset = useCallback(
    async (preset: CalendarEventPreset) => {
      const exists = eventData.presets.some((item) => item.id === preset.id);
      const presets = exists
        ? eventData.presets.map((item) => (item.id === preset.id ? preset : item))
        : [...eventData.presets, preset];
      let assignments = eventData.assignments;
      const assignDate = editor?.assignDate;
      if (
        !exists &&
        assignDate &&
        !assignments.some((item) => item.date === assignDate && item.presetId === preset.id)
      ) {
        assignments = [...assignments, {id: createEventId(), date: assignDate, presetId: preset.id}];
      }
      await commitEventData({presets, assignments});
    },
    [commitEventData, editor?.assignDate, eventData],
  );

  const deletePreset = useCallback(
    async (id: string) => {
      await commitEventData({
        presets: eventData.presets.filter((item) => item.id !== id),
        assignments: eventData.assignments.filter((item) => item.presetId !== id),
      });
    },
    [commitEventData, eventData],
  );

  const assignPreset = useCallback(
    async (date: string, presetId: string) => {
      if (
        eventData.assignments.some((item) => item.date === date && item.presetId === presetId)
      ) {
        return;
      }
      await commitEventData({
        ...eventData,
        assignments: [...eventData.assignments, {id: createEventId(), date, presetId}],
      });
    },
    [commitEventData, eventData],
  );

  const removeAssignment = useCallback(
    async (id: string) => {
      await commitEventData({
        ...eventData,
        assignments: eventData.assignments.filter((item) => item.id !== id),
      });
    },
    [commitEventData, eventData],
  );

  const handleRemoveEvent = useCallback(
    (event: CalendarEvent) => {
      void removeAssignment(event.id).catch((error) => {
        toast.error(`移除失败：${error instanceof Error ? error.message : String(error)}`);
      });
    },
    [removeAssignment],
  );

  const openPicker = useCallback((date: string) => setPickerDate(date), []);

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
                  title="管理事件库"
                  aria-label={
                    eventData.presets.length > 0
                      ? `管理事件库，共 ${eventData.presets.length} 个`
                      : '管理事件库'
                  }>
                  <ListChecks size={16} aria-hidden="true" />
                  事件库
                  {eventData.presets.length > 0 ? (
                    <span className={styles.eventCount}>{eventData.presets.length}</span>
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
                  onAddEvent={openPicker}
                  onRemoveEvent={handleRemoveEvent}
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
      <EventPresetPickerDialog
        open={pickerDate !== null}
        date={pickerDate ?? today}
        presets={eventData.presets}
        assignedPresetIds={(eventsByDate.get(pickerDate ?? '') ?? []).map((item) => item.presetId)}
        onClose={() => setPickerDate(null)}
        onPick={(presetId) =>
          pickerDate ? assignPreset(pickerDate, presetId) : Promise.resolve()
        }
        onManage={() => {
          setPickerDate(null);
          setManagerOpen(true);
        }}
        onCreate={() => {
          const date = pickerDate;
          setPickerDate(null);
          setEditor({preset: null, assignDate: date});
        }}
      />
      <EventEditorDialog
        open={editor !== null}
        preset={editor?.preset ?? null}
        usageCount={editor?.preset ? (usageByPreset.get(editor.preset.id) ?? 0) : 0}
        onClose={() => setEditor(null)}
        onSave={savePreset}
        onDelete={deletePreset}
      />
      <EventManagerDialog
        open={managerOpen}
        presets={eventData.presets}
        usageByPreset={usageByPreset}
        datesByPreset={datesByPreset}
        onClose={() => setManagerOpen(false)}
        onEdit={(preset) => {
          setManagerOpen(false);
          setEditor({preset, assignDate: null});
        }}
        onDelete={deletePreset}
        onAdd={() => {
          setManagerOpen(false);
          setEditor({preset: null, assignDate: null});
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
