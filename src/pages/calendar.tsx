import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import Layout from '@theme/Layout';
import clsx from 'clsx';
import {
  ChartColumn,
  Check,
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
import {
  createEventId,
  emptyCalendarEventData,
  resolveCalendarEvents,
} from '../utils/calendarEvents';
import type {CalendarEvent, CalendarEventData, CalendarEventPreset} from '../utils/calendarEvents';
import EventManagerDialog from '../components/calendar/EventManagerDialog';
import UsageStatsDialog from '../components/calendar/UsageStatsDialog';
import {calendarMagnet} from '../components/calendar/calendarMagnets';
import {calendarOccasionColor} from '../components/calendar/calendarOccasions';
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
  presets: CalendarEventPreset[];
  compact: boolean;
  onAssignEvent: (date: string, presetId: string) => Promise<void>;
  onCreateEvent: (date: string) => void;
  onRemoveEvent: (event: CalendarEvent) => void;
  onManageEvents: () => void;
};

function DayCell({
  cell,
  events,
  presets,
  compact,
  onAssignEvent,
  onCreateEvent,
  onRemoveEvent,
  onManageEvents,
}: DayCellProps): React.ReactNode {
  const areaRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(events.length);

  useEffect(() => {
    const area = areaRef.current;
    const list = listRef.current;
    if (!area || !list) return;
    const chips = Array.from(list.children) as HTMLElement[];
    const observer = new ResizeObserver(() => {
      const available = area.clientHeight;
      const end = chips.findIndex((chip) => chip.offsetTop + chip.offsetHeight > available);
      setVisible(end < 0 ? chips.length : Math.max(1, end));
    });
    observer.observe(area);
    observer.observe(list);
    chips.forEach((chip) => observer.observe(chip));
    return () => observer.disconnect();
  }, [events]);

  const magnet = calendarMagnet(cell.occasion);
  const labelColor = cell.labelKind === 'lunar' ? null : calendarOccasionColor(cell.label);
  const labelClass = labelColor
    ? styles.occasionLabel
    : cell.labelKind === 'holiday'
      ? styles.holidayLabel
      : cell.labelKind === 'festival'
        ? styles.festivalLabel
        : cell.labelKind === 'term'
          ? styles.termLabel
          : undefined;
  const description = [
    cell.date,
    cell.isToday ? '今天' : null,
    `农历${cell.lunar}`,
    cell.festival !== cell.holiday ? cell.festival : null,
    cell.solarTerm,
    cell.holiday ? `${cell.holiday}${cell.isRest ? '，休息' : '，调休上班'}` : null,
    events.length > 0 ? `事件：${events.map((item) => item.title).join('、')}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const [addingPresetId, setAddingPresetId] = useState<string | null>(null);
  const assignedPresetIds = new Set(events.map((item) => item.presetId));

  const handleAssignPreset = (presetId: string) => {
    if (addingPresetId) return;
    setAddingPresetId(presetId);
    onAssignEvent(cell.date, presetId)
      .catch((error) => {
        toast.error(`添加失败：${error instanceof Error ? error.message : String(error)}`);
      })
      .finally(() => setAddingPresetId(null));
  };

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger
        role="gridcell"
        className={clsx(
          styles.cell,
          magnet && styles.decorated,
          !cell.inMonth && styles.outside,
          cell.isWeekend && styles.weekend,
          cell.isRest && styles.rest,
          cell.isMakeup && styles.makeup,
          cell.isToday && styles.today,
        )}
        style={magnet ? ({'--magnet-color': magnet.color} as React.CSSProperties) : undefined}
        aria-label={description}
        aria-current={cell.isToday ? 'date' : undefined}
        title={description}>
        <div className={styles.cellTop}>
          <span className={styles.day}>{cell.day}</span>
          <span className={styles.flags}>
            {events.length > visible && (
              <span
                className={styles.eventMore}
                title={events
                  .slice(visible)
                  .map((item) => item.title)
                  .join('、')}>
                +{events.length - visible}
              </span>
            )}
            {magnet ? (
              <img className={styles.magnet} src={magnet.src} alt="" draggable={false} />
            ) : cell.isToday ? (
              <span className={styles.todayLabel}>今天</span>
            ) : null}
            {cell.isRest ? <span className={clsx(styles.badge, styles.restBadge)}>休</span> : null}
            {cell.isMakeup ? (
              <span className={clsx(styles.badge, styles.makeupBadge)}>班</span>
            ) : null}
          </span>
        </div>
        {events.length ? (
          <div ref={areaRef} className={styles.eventArea}>
            <div
              ref={listRef}
              className={clsx(styles.cellEvents, events.length > 1 && styles.cellEventsCompact)}>
              {events.map((item, index) => (
                <span
                  key={item.id}
                  className={styles.eventChip}
                  style={
                    {
                      '--event-color': item.color,
                      visibility: index < visible ? 'visible' : 'hidden',
                    } as React.CSSProperties
                  }
                  title={item.text ? `${item.title} · ${item.text}` : item.title}>
                  {events.length === 1 && (
                    <span className={styles.eventChipIcon}>
                      <EventIcon name={item.icon} size={12} />
                    </span>
                  )}
                  <span className={styles.eventChipTitle}>{item.title}</span>
                </span>
              ))}
            </div>
          </div>
        ) : (
          <div className={styles.cellBottom}>
            <span
              className={clsx(styles.label, labelClass)}
              style={labelColor ? ({'--occasion-color': labelColor} as React.CSSProperties) : undefined}>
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
              <ContextMenu.SubmenuRoot>
                <ContextMenu.SubmenuTrigger className={dialogStyles.dayMenuItem}>
                  <span className={dialogStyles.dayMenuIcon}>
                    <Plus size={16} aria-hidden="true" />
                  </span>
                  <span className={dialogStyles.dayMenuText}>添加事件</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </ContextMenu.SubmenuTrigger>
                <ContextMenu.Portal>
                  <ContextMenu.Positioner
                    className={clsx(
                      dialogStyles.dayMenuPositioner,
                      compact && dialogStyles.dayMenuPositionerCompact,
                    )}
                    sideOffset={12}
                    collisionPadding={8}
                    collisionAvoidance={{
                      side: 'flip',
                      align: 'shift',
                      fallbackAxisSide: 'end',
                    }}>
                    <ContextMenu.Popup
                      className={clsx(dialogStyles.dayMenu, dialogStyles.dayMenuSubmenu)}>
                      {presets.length === 0 ? (
                        <p className={dialogStyles.dayMenuEmpty}>事件库还是空的</p>
                      ) : (
                        <ContextMenu.Group className={dialogStyles.dayMenuGroup}>
                          {presets.map((preset) => {
                            const added = assignedPresetIds.has(preset.id);
                            return (
                              <ContextMenu.Item
                                key={preset.id}
                                className={dialogStyles.dayMenuItem}
                                disabled={added || addingPresetId !== null}
                                onClick={() => handleAssignPreset(preset.id)}>
                                <span
                                  className={clsx(
                                    dialogStyles.dayMenuIcon,
                                    dialogStyles.dayMenuPresetIcon,
                                  )}
                                  style={{'--event-color': preset.color} as React.CSSProperties}>
                                  <EventIcon name={preset.icon} size={16} />
                                </span>
                                <span className={dialogStyles.dayMenuText}>{preset.title}</span>
                                {added ? (
                                  <span className={dialogStyles.dayMenuAdded}>
                                    <Check size={12} aria-hidden="true" />
                                    已添加
                                  </span>
                                ) : null}
                              </ContextMenu.Item>
                            );
                          })}
                        </ContextMenu.Group>
                      )}
                      <ContextMenu.Separator className={dialogStyles.dayMenuSeparator} />
                      <ContextMenu.Item
                        className={dialogStyles.dayMenuItem}
                        onClick={() => onCreateEvent(cell.date)}>
                        <span className={dialogStyles.dayMenuIcon}>
                          <Plus size={16} aria-hidden="true" />
                        </span>
                        <span className={dialogStyles.dayMenuText}>新建事件…</span>
                      </ContextMenu.Item>
                    </ContextMenu.Popup>
                  </ContextMenu.Positioner>
                </ContextMenu.Portal>
              </ContextMenu.SubmenuRoot>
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
                        className={clsx(
                          dialogStyles.dayMenuPositioner,
                          compact && dialogStyles.dayMenuPositionerCompact,
                        )}
                        sideOffset={12}
                        collisionPadding={8}
                        collisionAvoidance={{
                          side: 'flip',
                          align: 'shift',
                          fallbackAxisSide: 'end',
                        }}>
                        <ContextMenu.Popup
                          className={clsx(dialogStyles.dayMenu, dialogStyles.dayMenuSubmenu)}>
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

function useCompactCalendar(): boolean {
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 820px)');
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  return compact;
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
  const compact = useCompactCalendar();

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
  const [manager, setManager] = useState<{
    initialCreate: boolean;
    assignDate: string | null;
  } | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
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

  const commitEventData = useCallback(async (next: CalendarEventData) => {
    setEventData(await saveCalendarEvents(next));
  }, []);

  const savePreset = useCallback(
    async (preset: CalendarEventPreset, assignDate: string | null = null) => {
      const exists = eventData.presets.some((item) => item.id === preset.id);
      const presets = exists
        ? eventData.presets.map((item) => (item.id === preset.id ? preset : item))
        : [...eventData.presets, preset];
      let assignments = eventData.assignments;
      if (
        !exists &&
        assignDate &&
        !assignments.some((item) => item.date === assignDate && item.presetId === preset.id)
      ) {
        assignments = [
          ...assignments,
          {id: createEventId(), date: assignDate, presetId: preset.id},
        ];
      }
      await commitEventData({presets, assignments});
    },
    [commitEventData, eventData],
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
      if (eventData.assignments.some((item) => item.date === date && item.presetId === presetId)) {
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

  const openManager = useCallback(() => setManager({initialCreate: false, assignDate: null}), []);

  const openCreateManager = useCallback(
    (date: string) => setManager({initialCreate: true, assignDate: date}),
    [],
  );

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
      if (
        target &&
        (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
      ) {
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

  const holidaySummary = month.holidayRuns.map((run) => `${run.name} ${run.days} 天`).join(' / ');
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
                {String(view.month).padStart(2, '0')}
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
                </button>
                <button
                  type="button"
                  className={styles.eventsButton}
                  onClick={() => setStatsOpen(true)}
                  title="查看使用统计"
                  aria-label="查看使用统计">
                  <ChartColumn size={16} aria-hidden="true" />
                  统计
                </button>
              </div>
            </div>
            <p className={styles.meta}>
              <span>{month.lunarMeta}</span>
              {holidaySummary && (
                <span className={styles.holidaySummary} title={holidaySummary}>
                  · 假期 {holidaySummary}
                </span>
              )}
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
                  presets={eventData.presets}
                  compact={compact}
                  onAssignEvent={assignPreset}
                  onCreateEvent={openCreateManager}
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
            <span className={styles.legendItem}>
              <span className={styles.legendOccasion} aria-hidden="true" />
              节日 / 节气
            </span>
          </div>
          <div className={styles.hint}>
            <span className={styles.hintItem}>
              <kbd className={styles.key}>←</kbd>
              <kbd className={styles.key}>→</kbd>
              切换月份
            </span>
            <span className={styles.hintItem}>
              <kbd className={styles.key}>T</kbd>
              回到今天
            </span>
            <span className={styles.hintItem}>
              <kbd className={styles.key}>右键</kbd>
              日期添加事件
            </span>
          </div>
        </footer>
      </div>
      <UsageStatsDialog
        open={statsOpen}
        presets={eventData.presets}
        events={events}
        onClose={() => setStatsOpen(false)}
      />
      <EventManagerDialog
        open={manager !== null}
        presets={eventData.presets}
        usageByPreset={usageByPreset}
        initialCreate={manager?.initialCreate ?? false}
        assignDate={manager?.assignDate ?? null}
        onClose={() => setManager(null)}
        onSave={savePreset}
        onDelete={deletePreset}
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
