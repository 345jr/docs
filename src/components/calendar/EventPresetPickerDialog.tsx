import React, {useEffect, useMemo, useState} from 'react';
import {Dialog} from '@base-ui/react/dialog';
import {MotionConfig, motion} from 'motion/react';
import clsx from 'clsx';
import {CalendarPlus, Check, Plus, Search, Settings2, X} from 'lucide-react';
import {WEEKDAY_LABELS} from '../../utils/calendarBoard';
import {eventDateLabel, weekdayIndex} from '../../utils/calendarEvents';
import type {CalendarEventPreset} from '../../utils/calendarEvents';
import {EventIcon} from './EventIcon';
import styles from './calendarDialogs.module.css';

type Props = {
  open: boolean;
  date: string;
  presets: CalendarEventPreset[];
  assignedPresetIds: string[];
  onClose: () => void;
  onPick: (presetId: string) => Promise<void>;
  onManage: () => void;
  onCreate: () => void;
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function EventPresetPickerDialog({
  open,
  date,
  presets,
  assignedPresetIds,
  onClose,
  onPick,
  onManage,
  onCreate,
}: Props): React.ReactNode {
  const [query, setQuery] = useState('');
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setPickingId(null);
    setError(null);
  }, [open, date]);

  const assigned = useMemo(() => new Set(assignedPresetIds), [assignedPresetIds]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return presets;
    return presets.filter(
      (preset) =>
        preset.title.toLowerCase().includes(keyword) || preset.text.toLowerCase().includes(keyword),
    );
  }, [presets, query]);

  const handlePick = async (preset: CalendarEventPreset) => {
    if (pickingId || assigned.has(preset.id)) return;
    setPickingId(preset.id);
    setError(null);
    try {
      await onPick(preset.id);
      onClose();
    } catch (pickError) {
      setError(`添加失败：${errorText(pickError)}`);
    } finally {
      setPickingId(null);
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next && !pickingId) onClose();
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
            className={clsx(styles.popup, styles.pickerPopup)}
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
                <p className={styles.eyebrow}>添加事件</p>
                <Dialog.Title className={styles.title}>
                  {eventDateLabel(date)}
                  <span className={styles.titleSub}>{WEEKDAY_LABELS[weekdayIndex(date)]}</span>
                </Dialog.Title>
              </div>
              <Dialog.Close className={styles.closeButton} aria-label="关闭" title="关闭（Esc）">
                <X size={18} aria-hidden="true" />
              </Dialog.Close>
            </div>
            <Dialog.Description className={styles.description}>
              从事件库里选一个，添加到这一天。
            </Dialog.Description>

            <div className={styles.pickerBody}>
              {presets.length === 0 ? (
                <div className={styles.empty}>
                  <span className={styles.emptyIcon}>
                    <CalendarPlus size={26} aria-hidden="true" />
                  </span>
                  <p className={styles.emptyTitle}>事件库还是空的</p>
                  <p className={styles.emptyText}>先创建一些常用事件，之后右键日期就能直接选用。</p>
                </div>
              ) : (
                <>
                  <div className={styles.listSearch}>
                    <Search size={15} aria-hidden="true" />
                    <input
                      type="text"
                      value={query}
                      placeholder="搜索事件库"
                      aria-label="搜索事件库"
                      onChange={(changeEvent) => setQuery(changeEvent.target.value)}
                    />
                  </div>
                  {filtered.length === 0 ? (
                    <p className={styles.pickerEmpty}>没有匹配的事件，换个词试试</p>
                  ) : (
                    <ul className={styles.pickerList}>
                      {filtered.map((preset) => {
                        const added = assigned.has(preset.id);
                        const busy = pickingId === preset.id;
                        return (
                          <li key={preset.id}>
                            <button
                              type="button"
                              className={clsx(
                                styles.pickerOption,
                                added && styles.pickerOptionAdded,
                              )}
                              style={{'--event-color': preset.color} as React.CSSProperties}
                              disabled={added || pickingId !== null}
                              aria-label={added ? `${preset.title}，已添加` : `添加 ${preset.title}`}
                              onClick={() => handlePick(preset)}>
                              <span className={styles.pickerIcon}>
                                <EventIcon name={preset.icon} size={19} />
                              </span>
                              <span className={styles.eventRowText}>
                                <span className={styles.eventRowTitle}>{preset.title}</span>
                                {preset.text ? (
                                  <span className={styles.eventRowNote}>{preset.text}</span>
                                ) : null}
                              </span>
                              <span className={styles.pickerAction}>
                                {added ? (
                                  <>
                                    <Check size={15} aria-hidden="true" />
                                    已添加
                                  </>
                                ) : busy ? (
                                  '添加中…'
                                ) : (
                                  <>
                                    <Plus size={16} aria-hidden="true" />
                                    添加
                                  </>
                                )}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
            </div>

            {error ? (
              <p className={styles.managerError} role="alert">
                {error}
              </p>
            ) : null}

            <div className={styles.footer}>
              <button
                type="button"
                className={styles.footerLink}
                disabled={pickingId !== null}
                onClick={onManage}>
                <Settings2 size={14} aria-hidden="true" />
                管理事件库
              </button>
              <div className={styles.footerActions}>
                <Dialog.Close className={styles.cancelButton} disabled={pickingId !== null}>
                  关闭
                </Dialog.Close>
                <button
                  type="button"
                  className={styles.primaryButton}
                  disabled={pickingId !== null}
                  onClick={onCreate}>
                  <Plus size={15} aria-hidden="true" />
                  新建事件
                </button>
              </div>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </MotionConfig>
    </Dialog.Root>
  );
}
