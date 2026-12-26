import React, {useEffect, useId, useRef, useState} from 'react';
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
import {Check, GripVertical, Plus, Trash2, X} from 'lucide-react';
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

type Props = {
  open: boolean;
  groups: BoardGroup[];
  counts: Record<string, number>;
  onCancel: () => void;
  onSave: (groups: BoardGroup[]) => void;
};

function initialSelectedId(groups: BoardGroup[]): string | null {
  return (groups.find((g) => !g.builtin) ?? groups[0])?.id ?? null;
}

function nextGroupName(groups: BoardGroup[]): string {
  const used = new Set(groups.map((g) => g.name));
  if (!used.has('新分组')) return '新分组';
  let n = 2;
  while (used.has(`新分组 ${n}`)) n += 1;
  return `新分组 ${n}`;
}

type ItemProps = {
  group: BoardGroup;
  count: number;
  selected: boolean;
  onSelect: () => void;
};

function SortableGroupItem({group, count, selected, onSelect}: ItemProps): React.ReactNode {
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
      className={clsx(
        styles.groupListItem,
        selected && styles.groupListItemOn,
        isDragging && styles.groupListItemDragging,
      )}>
      <button
        type="button"
        className={styles.groupListHandle}
        title="拖拽调整顺序"
        aria-label={`拖拽调整「${group.name}」的顺序`}
        {...attributes}
        {...listeners}>
        <GripVertical size={15} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={styles.groupListSelect}
        aria-current={selected ? 'true' : undefined}
        onClick={onSelect}>
        <span className={styles.groupListIcon} style={{color: group.color}}>
          <GroupIcon icon={group.icon} size={16} />
        </span>
        <span className={styles.groupListName}>{group.name.trim() || '未命名分组'}</span>
        {group.builtin ? <span className={styles.groupBadge}>默认</span> : null}
        <span className={styles.groupListCount}>{count}</span>
      </button>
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
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusName, setFocusName] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const nameInputId = useId();

  useEffect(() => {
    if (!open) return;
    setDraft(groups);
    setSelectedId(initialSelectedId(groups));
    setFocusName(false);
  }, [open, groups]);

  useEffect(() => {
    if (!focusName) return;
    const input = nameInputRef.current;
    if (input) {
      input.focus();
      input.select();
    }
    setFocusName(false);
  }, [focusName, selectedId]);

  const sensors = useSensors(
    useSensor(PointerSensor, {activationConstraint: {distance: 4}}),
    useSensor(KeyboardSensor, {coordinateGetter: sortableKeyboardCoordinates}),
  );

  const selected =
    draft.find((g) => g.id === selectedId) ??
    draft.find((g) => !g.builtin) ??
    draft[0] ??
    null;
  const selectedCount = selected ? (counts[selected.id] ?? 0) : 0;
  const hasEmptyName = draft.some((g) => !g.name.trim());

  const updateSelected = (patch: Partial<BoardGroup>) => {
    if (!selected || selected.builtin) return;
    setDraft((prev) =>
      prev.map((g) => (g.id === selected.id ? {...g, ...patch} : g)),
    );
  };

  const handleDragEnd = ({active, over}: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    setDraft((prev) => {
      const from = prev.findIndex((g) => g.id === active.id);
      const to = prev.findIndex((g) => g.id === over.id);
      return from < 0 || to < 0 ? prev : arrayMove(prev, from, to);
    });
  };

  const handleAdd = () => {
    const group: BoardGroup = {
      id: newGroupId(),
      name: nextGroupName(draft),
      icon: DEFAULT_GROUP_ICON,
      color: DEFAULT_GROUP_COLOR,
    };
    setDraft((prev) => [...prev, group]);
    setSelectedId(group.id);
    setFocusName(true);
  };

  const handleDelete = () => {
    if (!selected || selected.builtin) return;
    const count = counts[selected.id] ?? 0;
    const message =
      count > 0
        ? `删除分组「${selected.name}」？组内的 ${count} 块白板会回到未分类。`
        : `删除分组「${selected.name}」？`;
    if (!window.confirm(message)) return;
    const index = draft.findIndex((g) => g.id === selected.id);
    const next = draft.filter((g) => g.id !== selected.id);
    setDraft(next);
    const fallback = next[Math.min(index, next.length - 1)] ?? next[0] ?? null;
    setSelectedId(fallback?.id ?? null);
  };

  const handleSave = () => {
    if (hasEmptyName) return;
    onSave(draft.map((g) => (g.builtin ? g : {...g, name: g.name.trim()})));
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
          className={clsx(styles.modal, styles.groupManagerModal)}
          aria-label="管理分组">
          <div className={styles.groupManagerHeader}>
            <div>
              <Dialog.Title className={styles.groupManagerTitle} render={<h3 />}>
                管理分组
              </Dialog.Title>
              <p className={styles.groupManagerSubtitle}>
                左侧选择分组，右侧编辑名称、图标与颜色；拖拽手柄调整顺序。
              </p>
            </div>
            <Dialog.Close className={styles.modalClose} title="关闭（Esc）" aria-label="关闭">
              <X size={18} aria-hidden="true" />
            </Dialog.Close>
          </div>

          <div className={styles.groupManagerBody}>
            <aside className={styles.groupManagerSidebar} aria-label="分组列表">
              <div className={styles.groupManagerSidebarHead}>
                <span>分组</span>
                <span>{draft.length}</span>
              </div>
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                modifiers={[restrictToVerticalAxis, restrictToParentElement]}
                onDragEnd={handleDragEnd}>
                <SortableContext
                  items={draft.map((g) => g.id)}
                  strategy={verticalListSortingStrategy}>
                  <ul className={styles.groupManagerList}>
                    {draft.map((group) => (
                      <SortableGroupItem
                        key={group.id}
                        group={group}
                        count={counts[group.id] ?? 0}
                        selected={selected?.id === group.id}
                        onSelect={() => {
                          setSelectedId(group.id);
                          setFocusName(false);
                        }}
                      />
                    ))}
                  </ul>
                </SortableContext>
              </DndContext>
              <button type="button" className={styles.groupManagerAdd} onClick={handleAdd}>
                <Plus size={15} aria-hidden="true" />
                新建分组
              </button>
            </aside>

            <section className={styles.groupManagerDetail} aria-label="分组详情">
              {selected ? (
                <>
                  <div className={styles.groupDetailPreview}>
                    <span className={styles.groupDetailIcon} style={{color: selected.color}}>
                      <GroupIcon icon={selected.icon} size={22} />
                    </span>
                    <div className={styles.groupDetailHeading}>
                      <div className={styles.groupDetailName}>
                        {selected.name.trim() || '未命名分组'}
                      </div>
                      <div className={styles.groupDetailMeta}>
                        {selectedCount} 块白板{selected.builtin ? ' · 默认分组' : ''}
                      </div>
                    </div>
                  </div>

                  {selected.builtin ? (
                    <div className={styles.groupDetailNote}>
                      <p className={styles.groupDetailNoteTitle}>默认分组</p>
                      <p className={styles.groupDetailNoteText}>
                        「精选」由系统保留，名称、图标和颜色不可修改。在白板的右键菜单里可以把白板加入或移出精选。
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className={styles.groupField}>
                        <label className={styles.groupFieldLabel} htmlFor={nameInputId}>
                          名称
                        </label>
                        <input
                          id={nameInputId}
                          ref={nameInputRef}
                          className={clsx(
                            styles.groupFieldInput,
                            !selected.name.trim() && styles.groupFieldInputInvalid,
                          )}
                          value={selected.name}
                          maxLength={40}
                          placeholder="分组名称"
                          autoComplete="off"
                          onChange={(e) => updateSelected({name: e.target.value})}
                        />
                        {!selected.name.trim() ? (
                          <p className={styles.groupFieldError}>分组名称不能为空</p>
                        ) : null}
                      </div>

                      <div className={styles.groupField}>
                        <span className={styles.groupFieldLabel}>图标</span>
                        <div
                          className={styles.groupIconPicker}
                          role="group"
                          aria-label="分组图标">
                          {GROUP_ICONS.map((def) => (
                            <button
                              key={def.id}
                              type="button"
                              className={clsx(
                                styles.groupIconChoice,
                                selected.icon === def.id && styles.groupIconChoiceOn,
                              )}
                              style={{color: selected.color}}
                              title={def.label}
                              aria-label={def.label}
                              aria-pressed={selected.icon === def.id}
                              onClick={() => updateSelected({icon: def.id})}>
                              <GroupIcon icon={def.id} size={18} />
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className={styles.groupField}>
                        <span className={styles.groupFieldLabel}>颜色</span>
                        <div
                          className={styles.groupColorPicker}
                          role="group"
                          aria-label="分组颜色">
                          {GROUP_COLORS.map((c) => {
                            const on = selected.color === c.value;
                            return (
                              <button
                                key={c.value}
                                type="button"
                                className={clsx(
                                  styles.groupColorChoice,
                                  on && styles.groupColorChoiceOn,
                                )}
                                title={c.name}
                                aria-label={`颜色 ${c.name}`}
                                aria-pressed={on}
                                onClick={() => updateSelected({color: c.value})}>
                                <span
                                  className={styles.groupColorSwatch}
                                  style={{background: c.value}}
                                />
                                <span className={styles.groupColorName}>{c.name}</span>
                                {on ? (
                                  <Check
                                    className={styles.groupColorCheck}
                                    size={14}
                                    aria-hidden="true"
                                  />
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className={styles.groupDangerZone}>
                        <div>
                          <div className={styles.groupDangerTitle}>删除分组</div>
                          <p className={styles.groupDangerText}>
                            {selectedCount > 0
                              ? `删除后，组内的 ${selectedCount} 块白板会回到未分类。`
                              : '删除后不可恢复。'}
                          </p>
                        </div>
                        <button
                          type="button"
                          className={styles.groupDeleteBtn}
                          onClick={handleDelete}>
                          <Trash2 size={14} aria-hidden="true" />
                          删除分组
                        </button>
                      </div>
                    </>
                  )}
                </>
              ) : (
                <div className={styles.groupDetailEmpty}>
                  还没有分组，点击左侧「新建分组」开始整理。
                </div>
              )}
            </section>
          </div>

          <div className={styles.groupManagerFooter}>
            <span
              className={clsx(
                styles.groupManagerFooterHint,
                hasEmptyName && styles.groupManagerFooterHintError,
              )}>
              {hasEmptyName ? '分组名称不能为空' : `共 ${draft.length} 个分组`}
            </span>
            <div className={styles.groupManagerFooterActions}>
              <Dialog.Close className={clsx(styles.btn, styles.groupManagerAction)}>
                取消
              </Dialog.Close>
              <button
                type="button"
                className={clsx(styles.btn, styles.btnPrimary, styles.groupManagerAction)}
                disabled={hasEmptyName}
                onClick={handleSave}>
                保存
              </button>
            </div>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
