import React, {useMemo} from 'react';
import {Dialog} from '@base-ui/react/dialog';
import {MotionConfig, motion} from 'motion/react';
import clsx from 'clsx';
import {X} from 'lucide-react';
import type {CalendarEvent, CalendarEventPreset} from '../../utils/calendarEvents';
import {EventIcon} from './EventIcon';
import styles from './calendarDialogs.module.css';

type Props = {
  open: boolean;
  presets: CalendarEventPreset[];
  events: CalendarEvent[];
  onClose: () => void;
};

export default function UsageStatsDialog({
  open,
  presets,
  events,
  onClose,
}: Props): React.ReactNode {
  const stats = useMemo(() => {
    const counts = new Map<string, number>();
    const days = new Set<string>();
    for (const item of events) {
      counts.set(item.presetId, (counts.get(item.presetId) ?? 0) + 1);
      days.add(item.date);
    }
    const rows = presets
      .map((preset) => ({preset, count: counts.get(preset.id) ?? 0}))
      .sort((a, b) => b.count - a.count || a.preset.title.localeCompare(b.preset.title, 'zh-Hans'));
    const max = Math.max(1, ...rows.map((row) => row.count));
    return {
      rows,
      max,
      activeDays: days.size,
      usedCount: rows.filter((row) => row.count > 0).length,
    };
  }, [presets, events]);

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
            className={clsx(styles.popup, styles.statsPopup)}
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
                animate={
                  state.open ? {opacity: 1, scale: 1, y: 0} : {opacity: 0, scale: 0.96, y: 8}
                }
                transition={{
                  opacity: {duration: 0.18, ease: 'easeOut'},
                  scale: {duration: 0.24, ease: [0.22, 1, 0.36, 1]},
                  y: {duration: 0.24, ease: [0.22, 1, 0.36, 1]},
                }}
              />
            )}>
            <div className={styles.head}>
              <Dialog.Title className={styles.title}>使用统计</Dialog.Title>
              <Dialog.Close className={styles.closeButton} aria-label="关闭" title="关闭（Esc）">
                <X size={18} aria-hidden="true" />
              </Dialog.Close>
            </div>
            <div className={styles.statsBody}>
              <div className={styles.statsSummary}>
                <div className={styles.statTile}>
                  <span className={styles.statValue}>{stats.activeDays}</span>
                  <span className={styles.statLabel}>已安排天数</span>
                </div>
                <div className={styles.statTile}>
                  <span className={styles.statValue}>{events.length}</span>
                  <span className={styles.statLabel}>安排次数</span>
                </div>
                <div className={styles.statTile}>
                  <span className={styles.statValue}>
                    {stats.usedCount}/{presets.length}
                  </span>
                  <span className={styles.statLabel}>用过的标签</span>
                </div>
              </div>
              <div className={styles.statsSectionHead}>
                <span>各标签使用情况</span>
                {presets.length > 0 ? <span>按安排天数排序</span> : null}
              </div>
              {stats.rows.length === 0 ? (
                <p className={styles.pickerEmpty}>事件库还是空的</p>
              ) : (
                <ul className={styles.statsList}>
                  {stats.rows.map(({preset, count}) => (
                    <li
                      key={preset.id}
                      className={styles.statRow}
                      style={{'--event-color': preset.color} as React.CSSProperties}>
                      <span className={styles.eventRowIcon}>
                        <EventIcon name={preset.icon} size={18} />
                      </span>
                      <div className={styles.statRowMain}>
                        <div className={styles.statRowTop}>
                          <span className={styles.statRowTitle}>{preset.title}</span>
                          <span
                            className={clsx(
                              styles.statRowCount,
                              count === 0 && styles.statRowCountZero,
                            )}>
                            {count > 0 ? `${count} 天` : '未安排'}
                          </span>
                        </div>
                        <div className={styles.statTrack}>
                          <div
                            className={styles.statFill}
                            style={{
                              width: count > 0 ? `${Math.max(6, (count / stats.max) * 100)}%` : 0,
                            }}
                          />
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </MotionConfig>
    </Dialog.Root>
  );
}