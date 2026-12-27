import React, {useEffect, useId, useMemo, useState} from 'react';
import {Dialog} from '@base-ui/react/dialog';
import {MotionConfig, motion} from 'motion/react';
import clsx from 'clsx';
import {CalendarDays, Search, Trash2, X} from 'lucide-react';
import {
  DEFAULT_EVENT_ICON,
  EVENT_TEXT_MAX,
  EVENT_TITLE_MAX,
  createEventId,
} from '../../utils/calendarEvents';
import type {CalendarEventPreset} from '../../utils/calendarEvents';
import {EVENT_ICONS, findEventIcon} from './eventIcons';
import {EventIcon} from './EventIcon';
import styles from './calendarDialogs.module.css';

type Props = {
  open: boolean;
  preset: CalendarEventPreset | null;
  usageCount: number;
  onClose: () => void;
  onSave: (preset: CalendarEventPreset) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function EventEditorDialog({
  open,
  preset,
  usageCount,
  onClose,
  onSave,
  onDelete,
}: Props): React.ReactNode {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [icon, setIcon] = useState(DEFAULT_EVENT_ICON);
  const [query, setQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pickerId = useId();
  const titleId = useId();
  const textId = useId();

  useEffect(() => {
    if (!open) return;
    setTitle(preset?.title ?? '');
    setText(preset?.text ?? '');
    setIcon(preset?.icon ?? DEFAULT_EVENT_ICON);
    setQuery('');
    setPickerOpen(false);
    setError(null);
    setSaving(false);
    setConfirmDelete(false);
  }, [open, preset]);

  const filteredIcons = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return EVENT_ICONS;
    return EVENT_ICONS.filter(
      (option) => option.label.toLowerCase().includes(keyword) || option.name.includes(keyword),
    );
  }, [query]);

  const selectedIcon = findEventIcon(icon);

  const handleSubmit = async (submitEvent: React.FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    if (saving) return;
    const nextTitle = title.trim();
    const nextText = text.trim();
    if (!nextTitle) {
      setError('给事件起个名字吧');
      return;
    }
    if (nextTitle.length > EVENT_TITLE_MAX) {
      setError(`名称最多 ${EVENT_TITLE_MAX} 个字`);
      return;
    }
    if (nextText.length > EVENT_TEXT_MAX) {
      setError(`一句话最多 ${EVENT_TEXT_MAX} 个字`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        id: preset?.id ?? createEventId(),
        title: nextTitle,
        text: nextText,
        icon,
      });
      onClose();
    } catch (saveError) {
      setError(`保存失败：${errorText(saveError)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!preset || saving) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onDelete(preset.id);
      onClose();
    } catch (deleteError) {
      setError(`删除失败：${errorText(deleteError)}`);
      setConfirmDelete(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next && !saving) onClose();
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
            className={styles.popup}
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
            <form className={styles.form} onSubmit={handleSubmit}>
              <div className={styles.head}>
                <div className={styles.headText}>
                  <p className={styles.eyebrow}>事件库</p>
                  <Dialog.Title className={styles.title}>
                    {preset ? '编辑事件' : '新建事件'}
                  </Dialog.Title>
                </div>
                <Dialog.Close className={styles.closeButton} aria-label="关闭" title="关闭（Esc）">
                  <X size={18} aria-hidden="true" />
                </Dialog.Close>
              </div>
              <Dialog.Description className={styles.description}>
                预先创建常用事件，右键日期时就能快速选用。
              </Dialog.Description>

              <div className={styles.body}>
                <div className={styles.field}>
                  <span className={styles.labelRow}>
                    <span className={styles.label} id={`${titleId}-label`}>
                      事件名称
                    </span>
                    <span className={styles.count}>
                      {title.length}/{EVENT_TITLE_MAX}
                    </span>
                  </span>
                  <input
                    id={titleId}
                    className={styles.input}
                    value={title}
                    maxLength={EVENT_TITLE_MAX}
                    placeholder="例如：发工资、朋友生日"
                    aria-labelledby={`${titleId}-label`}
                    autoFocus
                    onChange={(changeEvent) => {
                      setTitle(changeEvent.target.value);
                      setError(null);
                      setConfirmDelete(false);
                    }}
                  />
                </div>

                <div className={styles.field}>
                  <span className={styles.labelRow}>
                    <span className={styles.label} id={`${textId}-label`}>
                      一句话
                    </span>
                    <span className={styles.count}>
                      {text.length}/{EVENT_TEXT_MAX}
                    </span>
                  </span>
                  <textarea
                    id={textId}
                    className={styles.textarea}
                    value={text}
                    maxLength={EVENT_TEXT_MAX}
                    rows={2}
                    placeholder="写一句提醒自己的话，可留空"
                    aria-labelledby={`${textId}-label`}
                    onChange={(changeEvent) => {
                      setText(changeEvent.target.value);
                      setError(null);
                      setConfirmDelete(false);
                    }}
                  />
                </div>

                <div className={styles.field}>
                  <span className={styles.label}>图标</span>
                  <button
                    type="button"
                    className={styles.iconTrigger}
                    aria-expanded={pickerOpen}
                    aria-controls={pickerId}
                    onClick={() => setPickerOpen((openPicker) => !openPicker)}>
                    <span className={styles.iconPreview}>
                      <EventIcon name={icon} size={20} />
                    </span>
                    <span className={styles.iconTriggerText}>{selectedIcon?.label ?? icon}</span>
                    <span className={styles.iconTriggerHint}>
                      {pickerOpen ? '收起' : '更换图标'}
                    </span>
                  </button>
                  {pickerOpen ? (
                    <div className={styles.iconPicker} id={pickerId}>
                      <div className={styles.iconSearch}>
                        <Search size={15} aria-hidden="true" />
                        <input
                          type="text"
                          value={query}
                          placeholder="搜索图标，如 生日、咖啡"
                          aria-label="搜索图标"
                          onChange={(changeEvent) => setQuery(changeEvent.target.value)}
                        />
                      </div>
                      <div className={styles.iconGrid} role="group" aria-label="选择图标">
                        {filteredIcons.map((option) => {
                          const Icon = option.Icon;
                          const selected = option.name === icon;
                          return (
                            <button
                              key={option.name}
                              type="button"
                              className={clsx(
                                styles.iconOption,
                                selected && styles.iconOptionActive,
                              )}
                              aria-label={option.label}
                              aria-pressed={selected}
                              title={option.label}
                              onClick={() => {
                                setIcon(option.name);
                                setPickerOpen(false);
                              }}>
                              <Icon size={20} aria-hidden="true" />
                            </button>
                          );
                        })}
                        {filteredIcons.length === 0 ? (
                          <p className={styles.iconEmpty}>没有匹配的图标，换个词试试</p>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>

                {error ? (
                  <p className={styles.error} role="alert">
                    {error}
                  </p>
                ) : null}
              </div>

              <div className={styles.footer}>
                {preset ? (
                  <button
                    type="button"
                    className={clsx(styles.deleteButton, confirmDelete && styles.deleteConfirm)}
                    disabled={saving}
                    onClick={handleDelete}>
                    <Trash2 size={15} aria-hidden="true" />
                    {confirmDelete ? '再点一次确认删除' : '删除事件'}
                  </button>
                ) : null}
                {confirmDelete && usageCount > 0 ? (
                  <span className={clsx(styles.footerNote, styles.footerNoteWarn)}>
                    删除后，已安排的 {usageCount} 个日期也会移除这条事件
                  </span>
                ) : preset ? (
                  <span className={styles.footerNote}>
                    <CalendarDays size={14} aria-hidden="true" />
                    {usageCount > 0 ? `已安排 ${usageCount} 天` : '还没有安排到日期'}
                  </span>
                ) : (
                  <span className={styles.footerNote}>
                    <CalendarDays size={14} aria-hidden="true" />
                    保存后可在日历里右键日期选用
                  </span>
                )}
                <div className={styles.footerActions}>
                  <Dialog.Close className={styles.cancelButton} disabled={saving}>
                    取消
                  </Dialog.Close>
                  <button type="submit" className={styles.primaryButton} disabled={saving}>
                    {saving ? '保存中…' : '保存'}
                  </button>
                </div>
              </div>
            </form>
          </Dialog.Popup>
        </Dialog.Portal>
      </MotionConfig>
    </Dialog.Root>
  );
}
