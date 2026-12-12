import React, {useEffect, useState} from 'react';
import clsx from 'clsx';
import {Dialog} from '@base-ui/react/dialog';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type {DragEndEvent} from '@dnd-kit/core';
import {
  restrictToParentElement,
  restrictToVerticalAxis,
} from '@dnd-kit/modifiers';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import type {BoardGroup} from '../../types/boardTypes';
import {newGroupId} from '../../utils/boardLayout';
import {
  DEFAULT_GROUP_COLOR,
  DEFAULT_GROUP_ICON,
  GROUP_COLORS,
  GROUP_ICONS,
  GroupIcon,
} from './boardGroupIcons';
import styles from './styles.module.css';

/**
 * 分组管理模态框：新建 / 编辑（名称、图标、颜色）/ 删除自定义分组，拖拽调整分组顺序。
 *
 * 模态框只改「分组表」这一份草稿，点「保存」时整表交给页面提交；
 * 删掉分组不需要额外处理归属——后端会把指向已删分组的成员散成「无分组」。
 */

type Props = {
  open: boolean;
  groups: BoardGroup[];
  /** 每个分组里的白板数量（删除前提示用） */
  counts: Record<string, number>;
  onCancel: () => void;
  onSave: (groups: BoardGroup[]) => void;
};

function IconPlus() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function IconGrip() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <circle cx="6" cy="4" r="1.2" />
      <circle cx="10" cy="4" r="1.2" />
      <circle cx="6" cy="8" r="1.2" />
      <circle cx="10" cy="8" r="1.2" />
      <circle cx="6" cy="12" r="1.2" />
      <circle cx="10" cy="12" r="1.2" />
    </svg>
  );
}

function IconPencil() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M11.2 2.6l2.2 2.2-7.6 7.6-2.9.7.7-2.9z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconTrash() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M3 4.5h10M6.5 4.5V3h3v1.5M4.3 4.5l.6 8.2h6.2l.6-8.2"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

type FormProps = {
  /** 传了就是编辑现有分组，不传就是新建 */
  initial?: BoardGroup;
  submitLabel: string;
  onSubmit: (group: BoardGroup) => void;
  onCancel: () => void;
};

function GroupForm({initial, submitLabel, onSubmit, onCancel}: FormProps): React.ReactNode {
  const [name, setName] = useState(initial?.name ?? '');
  const [icon, setIcon] = useState(initial?.icon ?? DEFAULT_GROUP_ICON);
  const [color, setColor] = useState(initial?.color ?? DEFAULT_GROUP_COLOR);

  const trimmed = name.trim();
  const submit = () => {
    if (!trimmed) return;
    onSubmit({
      id: initial?.id ?? newGroupId(),
      name: trimmed,
      icon,
      color,
      ...(initial?.builtin ? {builtin: true} : {}),
    });
  };

  return (
    <div className={styles.groupForm}>
      <input
        className={styles.fieldInput}
        value={name}
        autoFocus
        maxLength={40}
        placeholder="分组名称"
        aria-label="分组名称"
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit();
        }}
      />

      <div className={styles.pickerRow}>
        <span className={styles.pickerLabel}>图标</span>
        <div className={styles.iconGrid}>
          {GROUP_ICONS.map((def) => (
            <button
              key={def.id}
              type="button"
              className={clsx(
                styles.iconChoice,
                icon === def.id && styles.iconChoiceOn,
              )}
              style={{color}}
              title={def.label}
              aria-label={def.label}
              aria-pressed={icon === def.id}
              onClick={() => setIcon(def.id)}>
              <GroupIcon icon={def.id} size={15} />
            </button>
          ))}
        </div>
      </div>

      <div className={styles.pickerRow}>
        <span className={styles.pickerLabel}>颜色</span>
        <div className={styles.colorRow}>
          {GROUP_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={clsx(
                styles.colorChoice,
                color === c && styles.colorChoiceOn,
              )}
              style={{background: c}}
              title={c}
              aria-label={`颜色 ${c}`}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
            />
          ))}
        </div>
      </div>

      <div className={styles.groupFormActions}>
        <button type="button" className={styles.btn} onClick={onCancel}>
          取消
        </button>
        <button
          type="button"
          className={clsx(styles.btn, styles.btnPrimary)}
          disabled={!trimmed}
          onClick={submit}>
          {submitLabel}
        </button>
      </div>
    </div>
  );
}

type RowProps = {
  group: BoardGroup;
  count: number;
  editing: boolean;
  onEdit: () => void;
  onCancelEdit: () => void;
  onSubmitEdit: (group: BoardGroup) => void;
  onDelete: () => void;
};

function SortableGroupRow({
  group,
  count,
  editing,
  onEdit,
  onCancelEdit,
  onSubmitEdit,
  onDelete,
}: RowProps): React.ReactNode {
  const {attributes, listeners, setNodeRef, transform, transition, isDragging} =
    useSortable({id: group.id});
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={clsx(styles.groupRow, isDragging && styles.groupRowDragging)}>
      <div className={styles.groupRowMain}>
        <button
          type="button"
          className={styles.dragHandle}
          title="拖拽调整顺序"
          aria-label={`拖拽调整「${group.name}」的顺序`}
          {...attributes}
          {...listeners}>
          <IconGrip />
        </button>
        <span className={styles.groupRowIcon} style={{color: group.color}}>
          <GroupIcon icon={group.icon} size={14} />
        </span>
        <span className={styles.groupRowName}>{group.name}</span>
        <span className={styles.groupRowCount}>{count} 块</span>
        {group.builtin ? (
          <span className={styles.groupBadge}>默认</span>
        ) : (
          <span className={styles.groupRowActions}>
            <button
              type="button"
              className={styles.iconBtn}
              title="编辑分组"
              aria-label={`编辑分组「${group.name}」`}
              onClick={onEdit}>
              <IconPencil />
            </button>
            <button
              type="button"
              className={clsx(styles.iconBtn, styles.iconBtnDanger)}
              title="删除分组"
              aria-label={`删除分组「${group.name}」`}
              onClick={onDelete}>
              <IconTrash />
            </button>
          </span>
        )}
      </div>

      {editing ? (
        <GroupForm
          initial={group}
          submitLabel="保存"
          onSubmit={onSubmitEdit}
          onCancel={onCancelEdit}
        />
      ) : null}
    </li>
  );
}

export default function GroupManagerModal({
  open,
  groups,
  counts,
  onCancel,
  onSave,
}: Props): React.ReactNode {
  const [draft, setDraft] = useState<BoardGroup[]>(groups);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // 每次打开都从最新的分组表起稿；关闭后的退场动画期间保留上一次草稿，避免闪回旧数据
  useEffect(() => {
    if (!open) return;
    setDraft(groups);
    setEditingId(null);
    setCreating(false);
  }, [open, groups]);

  const sensors = useSensors(
    useSensor(PointerSensor, {activationConstraint: {distance: 4}}),
    useSensor(KeyboardSensor, {coordinateGetter: sortableKeyboardCoordinates}),
  );

  const handleDragEnd = ({active, over}: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    setDraft((prev) => {
      const from = prev.findIndex((g) => g.id === active.id);
      const to = prev.findIndex((g) => g.id === over.id);
      return from < 0 || to < 0 ? prev : arrayMove(prev, from, to);
    });
  };

  const handleDelete = (group: BoardGroup) => {
    const count = counts[group.id] ?? 0;
    const message =
      count > 0
        ? `删除分组「${group.name}」？组内的 ${count} 块白板会回到未分组。`
        : `删除分组「${group.name}」？`;
    if (!window.confirm(message)) return;
    setDraft((prev) => prev.filter((g) => g.id !== group.id));
    if (editingId === group.id) setEditingId(null);
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next) onCancel();
      }}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.modalBackdrop} />
        <Dialog.Popup
          className={clsx(styles.modal, styles.modalWide)}
          aria-label="管理分组">
          <div className={styles.modalHeader}>
            <Dialog.Title className={styles.modalTitle} render={<h3 />}>
              管理分组
            </Dialog.Title>
            <Dialog.Close className={styles.modalClose} title="关闭（Esc）">
              ×
            </Dialog.Close>
          </div>

          <div className={styles.modalBody}>
            <p className={styles.modalHint}>
              拖拽左侧手柄调整分组顺序；删除分组后，组内的白板会回到未分组。
            </p>

            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              modifiers={[restrictToVerticalAxis, restrictToParentElement]}
              onDragEnd={handleDragEnd}>
              <SortableContext
                items={draft.map((g) => g.id)}
                strategy={verticalListSortingStrategy}>
                <ul className={styles.groupList}>
                  {draft.map((group) => (
                    <SortableGroupRow
                      key={group.id}
                      group={group}
                      count={counts[group.id] ?? 0}
                      editing={editingId === group.id}
                      onEdit={() => {
                        setCreating(false);
                        setEditingId(group.id);
                      }}
                      onCancelEdit={() => setEditingId(null)}
                      onSubmitEdit={(next) => {
                        setDraft((prev) =>
                          prev.map((g) => (g.id === next.id ? next : g)),
                        );
                        setEditingId(null);
                      }}
                      onDelete={() => handleDelete(group)}
                    />
                  ))}
                </ul>
              </SortableContext>
            </DndContext>

            {creating ? (
              <div className={styles.groupFormStandalone}>
                <GroupForm
                  submitLabel="添加"
                  onCancel={() => setCreating(false)}
                  onSubmit={(group) => {
                    setDraft((prev) => [...prev, group]);
                    setCreating(false);
                  }}
                />
              </div>
            ) : (
              <button
                type="button"
                className={styles.addGroupBtn}
                onClick={() => {
                  setEditingId(null);
                  setCreating(true);
                }}>
                <IconPlus />
                新建分组
              </button>
            )}
          </div>

          <div className={styles.modalFooter}>
            <Dialog.Close className={styles.btn}>取消</Dialog.Close>
            <button
              type="button"
              className={clsx(styles.btn, styles.btnPrimary)}
              onClick={() => onSave(draft)}>
              保存
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
