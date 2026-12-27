import React, {useEffect, useId, useMemo, useRef, useState} from 'react';
import {Dialog} from '@base-ui/react/dialog';
import {MotionConfig, motion} from 'motion/react';
import clsx from 'clsx';
import {CalendarPlus, Check, Plus, Search, Trash2, X} from 'lucide-react';
import {
  DEFAULT_EVENT_COLOR,
  DEFAULT_EVENT_ICON,
  EVENT_COLOR_OPTIONS,
  EVENT_TEXT_MAX,
  EVENT_TITLE_MAX,
  createEventId,
  eventDateLabel,
} from '../../utils/calendarEvents';
import type {CalendarEventPreset} from '../../utils/calendarEvents';
import {EVENT_ICONS, findEventIcon} from './eventIcons';
import {EventIcon} from './EventIcon';
import styles from './calendarDialogs.module.css';

type Props = {
  open: boolean;
  presets: CalendarEventPreset[];
  usageByPreset: Map<string, number>;
  initialCreate: boolean;
  assignDate: string | null;
  onClose: () => void;
  onSave: (preset: CalendarEventPreset, assignDate: string | null) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function EventManagerDialog({
  open,
  presets,
  usageByPreset,
  initialCreate,
  assignDate,
  onClose,
  onSave,
  onDelete,
}: Props): React.ReactNode {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [icon, setIcon] = useState(DEFAULT_EVENT_ICON);
  const [color, setColor] = useState(DEFAULT_EVENT_COLOR);
  const [iconQuery, setIconQuery] = useState('');
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const iconPickerId = useId();
  const titleId = useId();
  const textId = useId();

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSaving(false);
    setDeletingId(null);
    setPendingDeleteId(null);
    setError(null);
    setIconQuery('');
    setIconPickerOpen(false);
    if (initialCreate || presets.length === 0) {
      setSelectedId(null);
      setCreating(initialCreate);
      setTitle('');
      setText('');
      setIcon(DEFAULT_EVENT_ICON);
      setColor(DEFAULT_EVENT_COLOR);
    } else {
      setSelectedId(presets[0].id);
      setCreating(false);
      setTitle(presets[0].title);
      setText(presets[0].text);
      setIcon(presets[0].icon);
      setColor(presets[0].color);
    }
  }, [open]);

  useEffect(() => {
    if (open && creating) titleInputRef.current?.focus();
  }, [open, creating]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return presets;
    return presets.filter(
      (preset) =>
        preset.title.toLowerCase().includes(keyword) || preset.text.toLowerCase().includes(keyword),
    );
  }, [presets, query]);

  const filteredIcons = useMemo(() => {
    const keyword = iconQuery.trim().toLowerCase();
    if (!keyword) return EVENT_ICONS;
    return EVENT_ICONS.filter(
      (option) => option.label.toLowerCase().includes(keyword) || option.name.includes(keyword),
    );
  }, [iconQuery]);

  const selected = creating ? null : (presets.find((preset) => preset.id === selectedId) ?? null);
  const selectedIcon = findEventIcon(icon);
  const selectedColor = EVENT_COLOR_OPTIONS.find((option) => option.value === color);
  const usageCount = selected ? (usageByPreset.get(selected.id) ?? 0) : 0;
  const pendingDelete = selected !== null && pendingDeleteId === selected.id;
  const deletingSelected = selected !== null && deletingId === selected.id;

  const selectPreset = (preset: CalendarEventPreset) => {
    setSelectedId(preset.id);
    setCreating(false);
    setTitle(preset.title);
    setText(preset.text);
    setIcon(preset.icon);
    setColor(preset.color);
    setIconQuery('');
    setIconPickerOpen(false);
    setError(null);
    setPendingDeleteId(null);
  };

  const startCreate = () => {
    setQuery('');
    setSelectedId(null);
    setCreating(true);
    setTitle('');
    setText('');
    setIcon(DEFAULT_EVENT_ICON);
    setColor(DEFAULT_EVENT_COLOR);
    setIconQuery('');
    setIconPickerOpen(false);
    setError(null);
    setPendingDeleteId(null);
  };

  const cancelCreate = () => {
    const fallback = presets[0] ?? null;
    if (fallback) {
      selectPreset(fallback);
      return;
    }
    setCreating(false);
    setTitle('');
    setText('');
    setIcon(DEFAULT_EVENT_ICON);
    setColor(DEFAULT_EVENT_COLOR);
    setIconQuery('');
    setIconPickerOpen(false);
    setError(null);
  };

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
    const preset: CalendarEventPreset = {
      id: creating || !selected ? createEventId() : selected.id,
      title: nextTitle,
      text: nextText,
      icon,
      color,
    };
    try {
      await onSave(preset, creating ? assignDate : null);
      setTitle(nextTitle);
      setText(nextText);
      setPendingDeleteId(null);
      if (creating) {
        setSelectedId(preset.id);
        setCreating(false);
      }
      if (assignDate) onClose();
    } catch (saveError) {
      setError(`保存失败：${errorText(saveError)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (preset: CalendarEventPreset) => {
    if (deletingId || saving) return;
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
      const remaining = presets.filter((item) => item.id !== preset.id);
      if (remaining.length > 0) {
        selectPreset(remaining[0]);
      } else {
        setSelectedId(null);
        setCreating(false);
        setTitle('');
        setText('');
        setIcon(DEFAULT_EVENT_ICON);
        setColor(DEFAULT_EVENT_COLOR);
        setIconQuery('');
        setIconPickerOpen(false);
      }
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
              {assignDate
                ? `新建的事件会添加到 ${eventDateLabel(assignDate)}，并保存到事件库。`
                : '预先创建常用事件，在日历里右键任意日期就能选用。'}
            </Dialog.Description>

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
                  {presets.length === 0 ? (
                    <p className={styles.pickerEmpty}>事件库还是空的</p>
                  ) : filtered.length === 0 ? (
                    <p className={styles.pickerEmpty}>没有匹配的事件，换个词试试</p>
                  ) : (
                    <ul className={styles.eventRows}>
                      {filtered.map((preset) => {
                        const isSelected = !creating && selected?.id === preset.id;
                        const usage = usageByPreset.get(preset.id) ?? 0;
                        return (
                          <li key={preset.id}>
                            <button
                              type="button"
                              className={clsx(
                                styles.presetItem,
                                isSelected && styles.presetItemActive,
                              )}
                              style={{'--event-color': preset.color} as React.CSSProperties}
                              aria-pressed={isSelected}
                              onClick={() => selectPreset(preset)}>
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
              <section className={styles.detailPane} aria-label="事件编辑">
                {selected || creating ? (
                  <form className={styles.editorForm} onSubmit={handleSubmit}>
                    <p className={styles.editorEyebrow}>
                      {creating ? '新建事件' : '编辑事件'}
                    </p>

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
                        ref={titleInputRef}
                        id={titleId}
                        className={styles.input}
                        value={title}
                        maxLength={EVENT_TITLE_MAX}
                        placeholder="例如：发工资、朋友生日"
                        aria-labelledby={`${titleId}-label`}
                        onChange={(changeEvent) => {
                          setTitle(changeEvent.target.value);
                          setError(null);
                          setPendingDeleteId(null);
                        }}
                      />
                    </div>

                    <div className={styles.field}>
                      <span className={styles.labelRow}>
                        <span className={styles.label} id={`${titleId}-color-label`}>
                          颜色
                        </span>
                        <span className={styles.count}>{selectedColor?.label ?? '自定义'}</span>
                      </span>
                      <div
                        className={styles.colorOptions}
                        role="group"
                        aria-labelledby={`${titleId}-color-label`}>
                        {EVENT_COLOR_OPTIONS.map((option) => {
                          const isColor = option.value === color;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              className={clsx(
                                styles.colorOption,
                                isColor && styles.colorOptionActive,
                              )}
                              style={{'--swatch-color': option.value} as React.CSSProperties}
                              aria-label={option.label}
                              aria-pressed={isColor}
                              title={option.label}
                              onClick={() => {
                                setColor(option.value);
                                setError(null);
                                setPendingDeleteId(null);
                              }}>
                              {isColor ? <Check size={14} aria-hidden="true" /> : null}
                            </button>
                          );
                        })}
                      </div>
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
                          setPendingDeleteId(null);
                        }}
                      />
                    </div>

                    <div className={styles.field}>
                      <span className={styles.label}>图标</span>
                      <button
                        type="button"
                        className={styles.iconTrigger}
                        aria-expanded={iconPickerOpen}
                        aria-controls={iconPickerId}
                        onClick={() => setIconPickerOpen((openPicker) => !openPicker)}>
                        <span className={styles.iconPreview}>
                          <EventIcon name={icon} size={20} />
                        </span>
                        <span className={styles.iconTriggerText}>
                          {selectedIcon?.label ?? icon}
                        </span>
                        <span className={styles.iconTriggerHint}>
                          {iconPickerOpen ? '收起' : '更换图标'}
                        </span>
                      </button>
                      {iconPickerOpen ? (
                        <div className={styles.iconPicker} id={iconPickerId}>
                          <div className={styles.iconSearch}>
                            <Search size={15} aria-hidden="true" />
                            <input
                              type="text"
                              value={iconQuery}
                              placeholder="搜索图标，如 生日、咖啡"
                              aria-label="搜索图标"
                              onChange={(changeEvent) => setIconQuery(changeEvent.target.value)}
                            />
                          </div>
                          <div className={styles.iconGrid} role="group" aria-label="选择图标">
                            {filteredIcons.map((option) => {
                              const Icon = option.Icon;
                              const selectedOption = option.name === icon;
                              return (
                                <button
                                  key={option.name}
                                  type="button"
                                  className={clsx(
                                    styles.iconOption,
                                    selectedOption && styles.iconOptionActive,
                                  )}
                                  aria-label={option.label}
                                  aria-pressed={selectedOption}
                                  title={option.label}
                                  onClick={() => {
                                    setIcon(option.name);
                                    setIconPickerOpen(false);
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

                    {pendingDelete && usageCount > 0 ? (
                      <p className={clsx(styles.footerNote, styles.footerNoteWarn)}>
                        删除后，已安排的 {usageCount} 个日期也会移除这条事件
                      </p>
                    ) : null}

                    <div className={styles.editorActions}>
                      {selected ? (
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
                          disabled={deletingSelected || saving}
                          onClick={() => void handleDelete(selected)}>
                          <Trash2 size={14} aria-hidden="true" />
                          {pendingDelete ? '确认删除' : '删除事件'}
                        </button>
                      ) : null}
                      <div className={styles.editorActionsRight}>
                        {creating ? (
                          <button
                            type="button"
                            className={styles.cancelButton}
                            disabled={saving}
                            onClick={cancelCreate}>
                            取消
                          </button>
                        ) : null}
                        <button type="submit" className={styles.primaryButton} disabled={saving}>
                          {saving ? '保存中…' : '保存'}
                        </button>
                      </div>
                    </div>

                    <p className={styles.detailHint}>
                      保存后，在日历里右键任意日期就能选用这个事件。
                    </p>
                  </form>
                ) : (
                  <div className={styles.detailPlaceholder}>
                    <span className={styles.detailPlaceholderIcon}>
                      <CalendarPlus size={22} aria-hidden="true" />
                    </span>
                    <p className={styles.detailPlaceholderTitle}>
                      {presets.length === 0 ? '事件库还是空的' : '从左侧选择一个事件'}
                    </p>
                    <p className={styles.detailPlaceholderText}>
                      {presets.length === 0
                        ? '点击下方「新建事件」创建第一个事件。'
                        : '在右侧直接编辑并保存。'}
                    </p>
                  </div>
                )}
              </section>
            </div>

            <div className={styles.footer}>
              <span className={styles.footerNote}>保存后同步到日历</span>
              <div className={styles.footerActions}>
                <Dialog.Close className={styles.cancelButton} disabled={saving}>
                  关闭
                </Dialog.Close>
                <button
                  type="button"
                  className={styles.primaryButton}
                  disabled={saving}
                  onClick={startCreate}>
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
