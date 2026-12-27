import React, {useEffect, useMemo, useState} from 'react';
import {Dialog} from '@base-ui/react/dialog';
import {MotionConfig, motion} from 'motion/react';
import clsx from 'clsx';
import {CalendarPlus, Pencil, Plus, Search, Trash2, X} from 'lucide-react';
import type {CalendarEventPreset} from '../../utils/calendarEvents';
import {eventMonthDayLabel} from '../../utils/calendarEvents';
import {EventIcon} from './EventIcon';
import styles from './calendarDialogs.module.css';

type Props = {
  open: boolean;
  presets: CalendarEventPreset[];
  usageByPreset: Map<string, number>;
  datesByPreset: Map<string, string[]>;
  onClose: () => void;
  onEdit: (preset: CalendarEventPreset) => void;
  onDelete: (id: string) => Promise<void>;
  onAdd: () => void;
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function EventManagerDialog({
  open,
  presets,
  usageByPreset,
  datesByPreset,
  onClose,
  onEdit,
  onDelete,
  onAdd,
}: Props): React.ReactNode {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedId(presets[0]?.id ?? null);
    setPendingDeleteId(null);
    setDeletingId(null);
    setError(null);
  }, [open]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return presets;
    return presets.filter(
      (preset) =>
        preset.title.toLowerCase().includes(keyword) || preset.text.toLowerCase().includes(keyword),
    );
  }, [presets, query]);

  useEffect(() => {
    if (!open) return;
    if (selectedId && filtered.some((preset) => preset.id === selectedId)) return;
    setSelectedId(filtered[0]?.id ?? null);
  }, [filtered, open, selectedId]);

  const selected = filtered.find((preset) => preset.id === selectedId) ?? null;
  const selectedDates = selected ? (datesByPreset.get(selected.id) ?? []) : [];
  const pendingDelete = selected !== null && pendingDeleteId === selected.id;
  const deletingSelected = selected !== null && deletingId === selected.id;

  const handleDelete = async (preset: CalendarEventPreset) => {
    if (deletingId) return;
    if (pendingDeleteId !== preset.id) {
      setPendingDeleteId(preset.id);
      setError(null);
      return;
    }
    setDeletingId(preset.id);
    setError(null);
    try {
      await onDelete(preset.id);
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
                  事件库
                  <span className={styles.countBadge}>{presets.length} 个</span>
                </Dialog.Title>
              </div>
              <Dialog.Close className={styles.closeButton} aria-label="关闭" title="关闭（Esc）">
                <X size={18} aria-hidden="true" />
              </Dialog.Close>
            </div>
            <Dialog.Description className={styles.description}>
              预先创建常用事件，在日历里右键任意日期就能选用。
            </Dialog.Description>

            {presets.length === 0 ? (
              <div className={styles.managerBody}>
                <div className={styles.empty}>
                  <span className={styles.emptyIcon}>
                    <CalendarPlus size={26} aria-hidden="true" />
                  </span>
                  <p className={styles.emptyTitle}>事件库还是空的</p>
                  <p className={styles.emptyText}>先创建一些常用事件，之后在日历里右键日期选用。</p>
                </div>
              </div>
            ) : (
              <div className={styles.managerLayout}>
                <aside className={styles.managerSidebar} aria-label="事件列表">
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
                  <div className={styles.sidebarList}>
                    {filtered.length === 0 ? (
                      <p className={styles.pickerEmpty}>没有匹配的事件，换个词试试</p>
                    ) : (
                      <ul className={styles.eventRows}>
                        {filtered.map((preset) => {
                          const isSelected = selected?.id === preset.id;
                          const usage = usageByPreset.get(preset.id) ?? 0;
                          return (
                            <li key={preset.id}>
                              <button
                                type="button"
                                className={clsx(
                                  styles.presetItem,
                                  isSelected && styles.presetItemActive,
                                )}
                                aria-pressed={isSelected}
                                onClick={() => {
                                  setSelectedId(preset.id);
                                  setPendingDeleteId(null);
                                  setError(null);
                                }}>
                                <span className={styles.eventRowIcon}>
                                  <EventIcon name={preset.icon} size={18} />
                                </span>
                                <span className={styles.eventRowText}>
                                  <span className={styles.eventRowTitle}>{preset.title}</span>
                                  {preset.text ? (
                                    <span className={styles.eventRowNote}>{preset.text}</span>
                                  ) : null}
                                </span>
                                <span className={styles.usageTag}>
                                  {usage > 0 ? `${usage} 天` : '未安排'}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </aside>
                <section className={styles.detailPane} aria-label="事件管理">
                  {selected ? (
                    <>
                      <div className={styles.detailHero}>
                        <span className={styles.detailIcon}>
                          <EventIcon name={selected.icon} size={26} />
                        </span>
                        <div className={styles.detailHead}>
                          <h3 className={styles.detailTitle}>{selected.title}</h3>
                          {selected.text ? (
                            <p className={styles.detailText}>{selected.text}</p>
                          ) : null}
                        </div>
                      </div>
                      <div className={styles.detailSection}>
                        <p className={styles.detailLabel}>已安排日期</p>
                        {selectedDates.length > 0 ? (
                          <div className={styles.dateChips}>
                            {selectedDates.map((date) => (
                              <span key={date} className={styles.dateChip}>
                                {eventMonthDayLabel(date)}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className={styles.detailEmpty}>还没有安排到日历里</p>
                        )}
                      </div>
                      <div className={styles.detailActions}>
                        <button
                          type="button"
                          className={styles.editButton}
                          onClick={() => onEdit(selected)}>
                          <Pencil size={14} aria-hidden="true" />
                          编辑事件
                        </button>
                        <button
                          type="button"
                          className={clsx(
                            styles.deleteButton,
                            pendingDelete && styles.deleteConfirm,
                          )}
                          aria-label={
                            pendingDelete ? `确认删除 ${selected.title}` : `删除 ${selected.title}`
                          }
                          title={pendingDelete ? '再点一次确认删除' : '删除事件'}
                          disabled={deletingSelected}
                          onClick={() => void handleDelete(selected)}>
                          <Trash2 size={14} aria-hidden="true" />
                          {pendingDelete ? '确认删除' : '删除事件'}
                        </button>
                      </div>
                      <p className={styles.detailHint}>
                        在日历里右键任意日期，即可选用这个事件。
                      </p>
                    </>
                  ) : (
                    <div className={styles.detailPlaceholder}>
                      <span className={styles.detailPlaceholderIcon}>
                        <CalendarPlus size={22} aria-hidden="true" />
                      </span>
                      <p className={styles.detailPlaceholderTitle}>从左侧选择一个事件</p>
                      <p className={styles.detailPlaceholderText}>
                        查看已安排的日期，或编辑、删除它。
                      </p>
                    </div>
                  )}
                </section>
              </div>
            )}

            {error ? (
              <p className={styles.managerError} role="alert">
                {error}
              </p>
            ) : null}

            <div className={styles.footer}>
              <span className={styles.footerNote}>改动会立即保存到日历</span>
              <div className={styles.footerActions}>
                <Dialog.Close className={styles.cancelButton}>关闭</Dialog.Close>
                <button type="button" className={styles.primaryButton} onClick={onAdd}>
                  <Plus size={16} aria-hidden="true" />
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
