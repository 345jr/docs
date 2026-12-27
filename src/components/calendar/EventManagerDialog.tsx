import React, {useEffect, useMemo, useState} from 'react';
import {Dialog} from '@base-ui/react/dialog';
import {MotionConfig, motion} from 'motion/react';
import clsx from 'clsx';
import {CalendarPlus, Pencil, Plus, Trash2, X} from 'lucide-react';
import {WEEKDAY_LABELS} from '../../utils/calendarBoard';
import {
  eventMonthDayLabel,
  groupEventsByDate,
  weekdayIndex,
} from '../../utils/calendarEvents';
import type {CalendarEvent} from '../../utils/calendarEvents';
import {EventIcon} from './EventIcon';
import styles from './calendarDialogs.module.css';

type Props = {
  open: boolean;
  events: CalendarEvent[];
  today: string;
  onClose: () => void;
  onEdit: (event: CalendarEvent) => void;
  onDelete: (id: string) => Promise<void>;
  onAdd: () => void;
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function EventManagerDialog({
  open,
  events,
  today,
  onClose,
  onEdit,
  onDelete,
  onAdd,
}: Props): React.ReactNode {
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPendingDeleteId(null);
    setDeletingId(null);
    setError(null);
  }, [open]);

  const groups = useMemo(() => groupEventsByDate(events), [events]);

  const handleDelete = async (event: CalendarEvent) => {
    if (deletingId) return;
    if (pendingDeleteId !== event.id) {
      setPendingDeleteId(event.id);
      setError(null);
      return;
    }
    setDeletingId(event.id);
    setError(null);
    try {
      await onDelete(event.id);
      setPendingDeleteId(null);
    } catch (deleteError) {
      setError(`删除失败：${errorText(deleteError)}`);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next) onClose();
      }}>
      <MotionConfig reducedMotion="user">
        <Dialog.Portal>
          <Dialog.Backdrop
            className={styles.backdrop}
            render={(
              {
                onDrag: _onDrag,
                onDragStart: _onDragStart,
                onDragEnd: _onDragEnd,
                onAnimationStart: _onAnimationStart,
                onAnimationEnd: _onAnimationEnd,
                onAnimationIteration: _onAnimationIteration,
                ...props
              },
              state,
            ) => (
              <motion.div
                {...props}
                initial={{opacity: 0}}
                animate={{opacity: state.open ? 1 : 0}}
                transition={{duration: 0.18, ease: 'easeOut'}}
              />
            )}
          />
          <Dialog.Popup
            className={clsx(styles.popup, styles.managerPopup)}
            render={(
              {
                onDrag: _onDrag,
                onDragStart: _onDragStart,
                onDragEnd: _onDragEnd,
                onAnimationStart: _onAnimationStart,
                onAnimationEnd: _onAnimationEnd,
                onAnimationIteration: _onAnimationIteration,
                ...props
              },
              state,
            ) => (
              <motion.div
                {...props}
                initial={{opacity: 0, scale: 0.96, y: 8}}
                animate={state.open ? {opacity: 1, scale: 1, y: 0} : {opacity: 0, scale: 0.96, y: 8}}
                transition={{
                  opacity: {duration: 0.18, ease: 'easeOut'},
                  scale: {duration: 0.24, ease: [0.22, 1, 0.36, 1]},
                  y: {duration: 0.24, ease: [0.22, 1, 0.36, 1]},
                }}
              />
            )}>
            <div className={styles.head}>
              <div className={styles.headText}>
                <p className={styles.eyebrow}>日历事件</p>
                <Dialog.Title className={styles.title}>
                  管理事件
                  <span className={styles.titleSub}>{events.length} 个</span>
                </Dialog.Title>
              </div>
              <Dialog.Close className={styles.closeButton} aria-label="关闭" title="关闭（Esc）">
                <X size={18} aria-hidden="true" />
              </Dialog.Close>
            </div>
            <Dialog.Description className={styles.description}>
              点击事件可以编辑，也可以在日历里右键任意日期添加事件。
            </Dialog.Description>

            <div className={styles.managerBody}>
              {groups.length === 0 ? (
                <div className={styles.empty}>
                  <span className={styles.emptyIcon}>
                    <CalendarPlus size={26} aria-hidden="true" />
                  </span>
                  <p className={styles.emptyTitle}>还没有事件</p>
                  <p className={styles.emptyText}>在日历里右键任意日期，给那天留一句提醒。</p>
                </div>
              ) : (
                <div className={styles.eventList}>
                  {groups.map((group) => {
                    const isToday = group.date === today;
                    return (
                      <section key={group.date} className={styles.eventGroup}>
                        <h3 className={styles.dateHeading}>
                          <span>
                            {eventMonthDayLabel(group.date)} · {WEEKDAY_LABELS[weekdayIndex(group.date)]}
                          </span>
                          {isToday ? <span className={styles.todayTag}>今天</span> : null}
                        </h3>
                        <ul className={styles.eventRows}>
                          {group.events.map((event) => {
                            const pending = pendingDeleteId === event.id;
                            const deleting = deletingId === event.id;
                            return (
                              <li key={event.id} className={styles.eventRow}>
                                <button
                                  type="button"
                                  className={styles.eventRowMain}
                                  onClick={() => onEdit(event)}
                                  title="编辑事件">
                                  <span className={styles.eventRowIcon}>
                                    <EventIcon name={event.icon} size={19} />
                                  </span>
                                  <span className={styles.eventRowText}>
                                    <span className={styles.eventRowTitle}>{event.title}</span>
                                    {event.text ? (
                                      <span className={styles.eventRowNote}>{event.text}</span>
                                    ) : null}
                                  </span>
                                  <Pencil
                                    size={14}
                                    className={styles.eventRowEdit}
                                    aria-hidden="true"
                                  />
                                </button>
                                <button
                                  type="button"
                                  className={clsx(
                                    styles.rowActionButton,
                                    pending && styles.rowActionConfirm,
                                  )}
                                  aria-label={
                                    pending ? `确认删除 ${event.title}` : `删除 ${event.title}`
                                  }
                                  title={pending ? '再点一次确认删除' : '删除事件'}
                                  disabled={deleting}
                                  onClick={() => handleDelete(event)}>
                                  {pending ? (
                                    '确认删除'
                                  ) : (
                                    <Trash2 size={15} aria-hidden="true" />
                                  )}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>

            {error ? (
              <p className={styles.managerError} role="alert">
                {error}
              </p>
            ) : null}

            <div className={styles.footer}>
              <span className={styles.footerNote}>在日历里右键任意日期可添加事件</span>
              <div className={styles.footerActions}>
                <Dialog.Close className={styles.cancelButton}>关闭</Dialog.Close>
                <button type="button" className={styles.primaryButton} onClick={onAdd}>
                  <Plus size={16} aria-hidden="true" />
                  添加事件
                </button>
              </div>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </MotionConfig>
    </Dialog.Root>
  );
}
