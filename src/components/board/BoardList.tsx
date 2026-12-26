import React, {useCallback, useEffect, useId, useMemo, useState} from 'react';
import clsx from 'clsx';
import {ContextMenu} from '@base-ui/react/context-menu';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type {CollisionDetection, DragEndEvent, DragStartEvent} from '@dnd-kit/core';
import {restrictToVerticalAxis} from '@dnd-kit/modifiers';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import type {
  BoardGroup,
  BoardListProps,
  BoardSummary,
} from '../../types/boardTypes';
import {FEATURED_GROUP_ID, bucketize, buildLayout, buildLayoutFromSections, groupOf} from '../../utils/boardLayout';
import type {BoardSection as BoardListSection} from '../../utils/boardLayout';
import {readCollapsedGroups, writeCollapsedGroups} from '../../utils/boardGroupCollapse';
import {formatBytes} from '../../utils/boardScene';
import GroupManagerModal from './GroupManagerModal';
import {GroupIcon} from './boardGroupIcons';
import styles from './styles.module.css';

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return sameDay
    ? `${pad(d.getHours())}:${pad(d.getMinutes())}`
    : `${d.getMonth() + 1}月${d.getDate()}日`;
}

function IconPlus() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function IconFit() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M2.5 6V3.5a1 1 0 0 1 1-1H6M10 2.5h2.5a1 1 0 0 1 1 1V6M13.5 10v2.5a1 1 0 0 1-1 1H10M6 13.5H3.5a1 1 0 0 1-1-1V10"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconChevron() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M6 4l4 4-4 4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconInbox() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M2.5 9.5h3l1 2h3l1-2h3M2.5 9.5l1.6-6h7.8l1.6 6v3.5h-11z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconPencil() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M11.2 2.3l2.5 2.5-8 8H3.2v-2.5z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path d="M9.8 3.7l2.5 2.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function IconInfo() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="5.8" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8 7.2v3.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8" cy="5.1" r="0.85" fill="currentColor" />
    </svg>
  );
}

function IconSummary() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M4 3.2h8M4 6.4h8M4 9.6h5.5M4 12.8h3.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function IconTrash() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M2.8 4.2h10.4M6.2 4.2V2.9h3.6v1.3M4.2 4.2l.6 8.6h6.4l.6-8.6M6.6 6.8v3.6M9.4 6.8v3.6"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconArrow() {
  return (
    <svg width="20" height="20" aria-hidden="true">
      <g fill="#7a7a7a">
        <path d="M9.992 10.023c0 .2-.062.399-.172.547l-4.996 7.492a.982.982 0 01-.828.454H1c-.55 0-1-.453-1-1 0-.2.059-.403.168-.551l4.629-6.942L.168 3.078A.939.939 0 010 2.528c0-.548.45-.997 1-.997h2.996c.352 0 .649.18.828.45L9.82 9.472c.11.148.172.347.172.55zm0 0" />
        <path d="M19.98 10.023c0 .2-.058.399-.168.547l-4.996 7.492a.987.987 0 01-.828.454h-3c-.547 0-.996-.453-.996-1 0-.2.059-.403.168-.551l4.625-6.942-4.625-6.945a.939.939 0 01-.168-.55 1 1 0 01.996-.997h3c.348 0 .649.18.828.45l4.996 7.492c.11.148.168.347.168.55zm0 0" />
      </g>
    </svg>
  );
}

const SECTION_PREFIX = 'section:';

function rowDndId(sectionId: string, path: string): string {
  return `${sectionId}::${path}`;
}

function parseRowDndId(id: string): {sectionId: string; path: string} | null {
  const idx = id.indexOf('::');
  if (idx < 0) return null;
  return {sectionId: id.slice(0, idx), path: id.slice(idx + 2)};
}

type RowHandlers = {
  onSelect: (board: BoardSummary) => void;
  onInfo: (board: BoardSummary) => void;
  onSummary: (board: BoardSummary) => void;
  onRename: (board: BoardSummary) => void;
  onDelete: (board: BoardSummary) => void;
  onToggleFeatured: (board: BoardSummary) => void;
  onMoveGroup: (board: BoardSummary, groupId: string) => void;
};

type RowShellProps = {
  board: BoardSummary;
  active: boolean;
  groups: BoardGroup[];
  handlers: RowHandlers;
  issue?: string;
  readOnly?: boolean;
  setNodeRef?: (node: HTMLElement | null) => void;
  style?: React.CSSProperties;
  listeners?: Record<string, unknown>;
  dragging?: boolean;
};

function RowShell({
  board,
  active,
  groups,
  handlers,
  issue,
  readOnly = false,
  setNodeRef,
  style,
  listeners,
  dragging,
}: RowShellProps): React.ReactNode {
  const groupId = groupOf(board);
  const inFeatured = !!board.featured;
  const customGroups = groups.filter((g) => g.id !== FEATURED_GROUP_ID);
  const rowContent = (
    <div className={clsx(styles.row, active && styles.rowActive)}>
      <button
        type="button"
        className={clsx('menu__link', active && 'menu__link--active')}
        onClick={() => handlers.onSelect(board)}
        title={board.path}
        aria-current={active ? 'page' : undefined}>
        <span className={styles.rowTitleLine}>
          <span className={styles.rowTitle}>{board.title}</span>
          {issue ? (
            <span
              className={styles.rowIssue}
              title={`白板数据有问题，暂时打不开：${issue}`}
              role="img"
              aria-label="白板数据有问题，暂时打不开">
              !
            </span>
          ) : null}
        </span>
        <span className={styles.rowMeta}>
          {formatTime(board.updated_at)}
          {board.size > 1024 * 1024 ? ` · ${formatBytes(board.size)}` : ''}
        </span>
      </button>
    </div>
  );

  if (readOnly) {
    return <li className="menu__list-item">{rowContent}</li>;
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={clsx('menu__list-item', dragging && styles.dragging)}
      {...listeners}>
      <ContextMenu.Root>
        <ContextMenu.Trigger className={styles.rowTrigger}>
          {rowContent}
        </ContextMenu.Trigger>

        <ContextMenu.Portal>
          <ContextMenu.Positioner className={styles.menuPositioner}>
            <ContextMenu.Popup className={styles.menu}>
              <ContextMenu.Item
                className={clsx(styles.menuItem, styles.menuItemFeatured)}
                onClick={() => handlers.onToggleFeatured(board)}>
                <span className={styles.menuIcon}>
                  <GroupIcon icon="crown" />
                </span>
                <span className={styles.menuLabel}>
                  {inFeatured ? '取消精选' : '加入精选'}
                </span>
              </ContextMenu.Item>

              <ContextMenu.SubmenuRoot>
                <ContextMenu.SubmenuTrigger
                  className={clsx(styles.menuItem, styles.menuItemSub)}>
                  <span className={styles.menuIcon}>
                    <GroupIcon icon="folder" />
                  </span>
                  <span className={styles.menuLabel}>移动到分组</span>
                  <IconChevron />
                </ContextMenu.SubmenuTrigger>
                <ContextMenu.Portal>
                  <ContextMenu.Positioner
                    className={styles.menuPositioner}
                    sideOffset={4}>
                    <ContextMenu.Popup className={styles.menu}>
                      {customGroups.length === 0 ? (
                        <div className={styles.menuHint}>还没有自定义分组</div>
                      ) : (
                        customGroups.map((g) => (
                          <ContextMenu.Item
                            key={g.id}
                            className={styles.menuItem}
                            disabled={g.id === groupId}
                            onClick={() => handlers.onMoveGroup(board, g.id)}>
                            <span className={styles.menuIcon} style={{color: g.color}}>
                              <GroupIcon icon={g.icon} />
                            </span>
                            <span className={styles.menuLabel}>{g.name}</span>
                          </ContextMenu.Item>
                        ))
                      )}
                      {customGroups.length > 0 ? (
                        <ContextMenu.Separator className={styles.menuSeparator} />
                      ) : null}
                      <ContextMenu.Item
                        className={styles.menuItem}
                        disabled={!groupId}
                        onClick={() => handlers.onMoveGroup(board, '')}>
                        <span className={styles.menuIcon}>
                          <IconInbox />
                        </span>
                        <span className={styles.menuLabel}>无分组</span>
                      </ContextMenu.Item>
                    </ContextMenu.Popup>
                  </ContextMenu.Positioner>
                </ContextMenu.Portal>
              </ContextMenu.SubmenuRoot>

              <ContextMenu.Separator className={styles.menuSeparator} />

              <ContextMenu.Item
                className={styles.menuItem}
                onClick={() => handlers.onInfo(board)}>
                <span className={styles.menuIcon}>
                  <IconInfo />
                </span>
                <span className={styles.menuLabel}>属性</span>
              </ContextMenu.Item>
              <ContextMenu.Item
                className={styles.menuItem}
                onClick={() => handlers.onSummary(board)}>
                <span className={styles.menuIcon}>
                  <IconSummary />
                </span>
                <span className={styles.menuLabel}>内容摘要</span>
              </ContextMenu.Item>
              <ContextMenu.Item
                className={styles.menuItem}
                onClick={() => handlers.onRename(board)}>
                <span className={styles.menuIcon}>
                  <IconPencil />
                </span>
                <span className={styles.menuLabel}>重命名</span>
              </ContextMenu.Item>
              <ContextMenu.Item
                className={clsx(styles.menuItem, styles.menuItemDanger)}
                onClick={() => handlers.onDelete(board)}>
                <span className={styles.menuIcon}>
                  <IconTrash />
                </span>
                <span className={styles.menuLabel}>移入回收站</span>
              </ContextMenu.Item>
            </ContextMenu.Popup>
          </ContextMenu.Positioner>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    </li>
  );
}

function SortableBoardRow(
  props: Omit<RowShellProps, 'setNodeRef' | 'style' | 'listeners' | 'dragging'> & {dndId: string},
) {
  const {dndId, ...shell} = props;
  const {listeners, setNodeRef, transform, transition, isDragging} = useSortable({
    id: dndId,
  });
  return (
    <RowShell
      {...shell}
      setNodeRef={setNodeRef}
      style={{transform: CSS.Transform.toString(transform), transition}}
      listeners={listeners as Record<string, unknown> | undefined}
      dragging={isDragging}
    />
  );
}
function DraggableBoardRow(
  props: Omit<RowShellProps, 'setNodeRef' | 'style' | 'listeners' | 'dragging'> & {dndId: string},
) {
  const {dndId, ...shell} = props;
  const {listeners, setNodeRef, isDragging} = useDraggable({id: dndId});
  return (
    <RowShell
      {...shell}
      setNodeRef={setNodeRef}
      listeners={listeners as Record<string, unknown> | undefined}
      dragging={isDragging}
    />
  );
}

type SectionProps = {
  section: BoardListSection;
  activePath: string | null;
  groups: BoardGroup[];
  issues: Record<string, string>;
  handlers: RowHandlers;
  readOnly: boolean;
  ready: boolean;
  dragging: boolean;
  showDivider: boolean;
  collapsed: boolean;
  onToggleCollapse: (id: string) => void;
};

function BoardSection({
  section,
  activePath,
  groups,
  issues,
  handlers,
  readOnly,
  ready,
  dragging,
  showDivider,
  collapsed,
  onToggleCollapse,
}: SectionProps): React.ReactNode {
  const {setNodeRef, isOver} = useDroppable({id: `${SECTION_PREFIX}${section.id}`});
  const listId = useId();
  const rows = section.boards.map((board) => {
    const dndId = rowDndId(section.id, board.path);
    const rowProps = {
      board,
      active: board.path === activePath,
      groups,
      issue: issues[board.path],
      handlers,
    };
    if (readOnly) {
      return <RowShell key={dndId} {...rowProps} readOnly />;
    }
    return section.id ? (
      <SortableBoardRow key={dndId} {...rowProps} dndId={dndId} />
    ) : (
      <DraggableBoardRow key={dndId} {...rowProps} dndId={dndId} />
    );
  });

  const list = (
    <ul
      id={listId}
      hidden={collapsed}
      className={clsx(
        'menu__list',
        ready && styles.sidebarList,
        dragging && styles.sectionDroppable,
      )}
      aria-label={section.group ? section.group.name : '未分组'}>
      {rows}
      {section.boards.length === 0 && dragging ? (
        <li className={styles.emptyHint}>
          {section.group ? '拖到这里' : '拖到这里移出分组'}
        </li>
      ) : null}
    </ul>
  );

  return (
    <section
      ref={setNodeRef}
      className={clsx(styles.groupSection, isOver && styles.sectionOver)}>
      {showDivider ? <div className={styles.groupDivider} role="separator" /> : null}
      {section.group ? (
        <button
          type="button"
          className={styles.groupHead}
          style={{'--group-color': section.group.color} as React.CSSProperties}
          aria-expanded={!collapsed}
          aria-controls={listId}
          title={collapsed ? '展开分组' : '折叠分组'}
          onClick={() => onToggleCollapse(section.id)}>
          <GroupIcon icon={section.group.icon} />
          <span className={styles.groupName}>{section.group.name}</span>
          <span className={styles.groupCount}>{section.boards.length}</span>
          <svg
            className={clsx(styles.groupChevron, !collapsed && styles.groupChevronOpen)}
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      ) : null}
      {section.id ? (
        <SortableContext
          items={section.boards.map((b) => rowDndId(section.id, b.path))}
          strategy={verticalListSortingStrategy}>
          {list}
        </SortableContext>
      ) : (
        list
      )}
    </section>
  );
}

export default function BoardList({
  boards,
  groups,
  issues = {},
  activePath,
  loading,
  collapsed,
  variant = 'sidebar',
  readOnly = false,
  headerStatus,
  searchAction,
  onSelect,
  onCreate,
  onFit,
  onInfo,
  onSummary,
  onRename,
  onDelete,
  onLayoutChange,
  onToggleCollapse,
}: BoardListProps): React.ReactNode {
  const [keyword, setKeyword] = useState('');
  const [readyOnce, setReadyOnce] = useState(false);
  useEffect(() => {
    if (!loading && boards) setReadyOnce(true);
  }, [loading, boards]);

  const [managerOpen, setManagerOpen] = useState(false);
  const [dragPath, setDragPath] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setCollapsedGroups(readCollapsedGroups());
  }, []);

  const toggleGroup = useCallback(
    (id: string) => {
      const next = new Set(collapsedGroups);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setCollapsedGroups(next);
      writeCollapsedGroups(next);
    },
    [collapsedGroups],
  );

  const expandGroup = useCallback(
    (id: string) => {
      if (!collapsedGroups.has(id)) return;
      const next = new Set(collapsedGroups);
      next.delete(id);
      setCollapsedGroups(next);
      writeCollapsedGroups(next);
    },
    [collapsedGroups],
  );

  const searching = keyword.trim().length > 0;

  const shown = useMemo(() => {
    const list = boards || [];
    const k = keyword.trim().toLowerCase();
    if (!k) return list;
    return list.filter(
      (b) =>
        b.title.toLowerCase().includes(k) || b.path.toLowerCase().includes(k),
    );
  }, [boards, keyword]);

  const allSections = useMemo(() => bucketize(boards || [], groups), [boards, groups]);
  const sections = useMemo(
    () => (searching ? bucketize(shown, groups) : allSections),
    [searching, shown, groups, allSections],
  );
  const visibleSections = useMemo(
    () => (searching ? sections.filter((s) => s.boards.length > 0) : sections),
    [searching, sections],
  );

  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const s of allSections) out[s.id] = s.boards.length;
    return out;
  }, [allSections]);

  const draggingBoard = useMemo(
    () => (dragPath ? (boards || []).find((b) => b.path === dragPath) || null : null),
    [boards, dragPath],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, {activationConstraint: {distance: 6}}),
  );

  const collisionDetection: CollisionDetection = useCallback((args) => {
    const within = pointerWithin(args);
    const rows = within.filter((c) => !String(c.id).startsWith(SECTION_PREFIX));
    if (rows.length > 0) return rows;
    if (within.length > 0) return within;
    return closestCorners(args);
  }, []);

  const commit = useCallback(
    (nextSections: BoardListSection[]) => {
      onLayoutChange(buildLayoutFromSections(groups, nextSections));
    },
    [groups, onLayoutChange],
  );

  const toggleFeatured = useCallback(
    (board: BoardSummary) => {
      const next = allSections.map((s) => {
        if (s.id === FEATURED_GROUP_ID) {
          if (board.featured) {
            return {...s, boards: s.boards.filter((b) => b.path !== board.path)};
          }
          return {...s, boards: [{...board, featured: true, group: ''}, ...s.boards]};
        }
        return board.featured
          ? s
          : {...s, boards: s.boards.filter((b) => b.path !== board.path)};
      });
      commit(next);
    },
    [allSections, commit],
  );

  const moveToGroup = useCallback(
    (board: BoardSummary, groupId: string) => {
      const next = allSections.map((s) => {
        if (s.id === FEATURED_GROUP_ID) {
          return board.featured
            ? {...s, boards: s.boards.filter((b) => b.path !== board.path)}
            : s;
        }
        const boards = s.boards.filter((b) => b.path !== board.path);
        if (s.id !== groupId) return {...s, boards};
        return {...s, boards: [{...board, featured: false, group: groupId}, ...boards]};
      });
      commit(next);
    },
    [allSections, commit],
  );

  const handlers: RowHandlers = useMemo(
    () => ({
      onSelect: (board) => onSelect(board.path),
      onInfo,
      onSummary,
      onRename,
      onDelete,
      onToggleFeatured: toggleFeatured,
      onMoveGroup: moveToGroup,
    }),
    [onSelect, onInfo, onSummary, onRename, onDelete, toggleFeatured, moveToGroup],
  );

  const handleDragStart = ({active}: DragStartEvent) => {
    const parsed = parseRowDndId(String(active.id));
    setDragPath(parsed ? parsed.path : null);
  };

  const handleDragEnd = ({active, over}: DragEndEvent) => {
    setDragPath(null);
    if (!over) return;
    const activeParsed = parseRowDndId(String(active.id));
    if (!activeParsed) return;
    const activePath = activeParsed.path;
    const fromId = activeParsed.sectionId;
    const overId = String(over.id);
    const overIsSection = overId.startsWith(SECTION_PREFIX);
    const overRow = overIsSection ? null : parseRowDndId(overId);
    const toId = overIsSection ? overId.slice(SECTION_PREFIX.length) : overRow?.sectionId;
    if (toId === undefined) return;

    if (fromId === toId) {
      if (!toId || overIsSection || !overRow) return;
      const section = allSections.find((s) => s.id === fromId);
      if (!section) return;
      const fromIndex = section.boards.findIndex((b) => b.path === activePath);
      const toIndex = section.boards.findIndex((b) => b.path === overRow.path);
      if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return;
      commit(
        allSections.map((s) =>
          s.id === fromId
            ? {...s, boards: arrayMove(s.boards, fromIndex, toIndex)}
            : s,
        ),
      );
      return;
    }

    const moving = allSections
      .flatMap((s) => s.boards)
      .find((b) => b.path === activePath);
    if (!moving) return;
    const target = allSections.find((s) => s.id === toId);
    if (!target) return;

    if (toId === FEATURED_GROUP_ID) {
      const next = allSections.map((s) => {
        if (s.id !== FEATURED_GROUP_ID) {
          return {...s, boards: s.boards.filter((b) => b.path !== activePath)};
        }
        const rest = s.boards.filter((b) => b.path !== activePath);
        const overIndex = overRow
          ? rest.findIndex((b) => b.path === overRow.path)
          : -1;
        const insertAt = overIndex < 0 ? 0 : overIndex;
        const list = [...rest];
        list.splice(insertAt, 0, {...moving, featured: true, group: ''});
        return {...s, boards: list};
      });
      commit(next);
      expandGroup(toId);
      return;
    }

    if (fromId === FEATURED_GROUP_ID) {
      const next = allSections.map((s) => {
        if (s.id === FEATURED_GROUP_ID) {
          return {...s, boards: s.boards.filter((b) => b.path !== activePath)};
        }
        const rest = s.boards.filter((b) => b.path !== activePath);
        if (s.id !== toId) return {...s, boards: rest};
        const overIndex = overRow
          ? rest.findIndex((b) => b.path === overRow.path)
          : -1;
        const updated = {...moving, featured: false, group: toId};
        const insertAt = overIndex < 0 ? rest.length : overIndex;
        const list = [...rest];
        list.splice(insertAt, 0, updated);
        return {...s, boards: list};
      });
      commit(next);
      expandGroup(toId);
      return;
    }

    const next = allSections.map((s) => {
      if (s.id === FEATURED_GROUP_ID) return s;
      const rest = s.boards.filter((b) => b.path !== activePath);
      if (s.id !== toId) return {...s, boards: rest};
      const overIndex = overRow
        ? rest.findIndex((b) => b.path === overRow.path)
        : -1;
      const updated = {...moving, group: toId};
      const insertAt = overIndex < 0 ? rest.length : overIndex;
      const list = [...rest];
      list.splice(insertAt, 0, updated);
      return {...s, boards: list};
    });
    commit(next);
    expandGroup(toId);
  };

  const panel = (
    <>
      <div className={styles.sidebarHead}>
        <span className={styles.sidebarTitle}>白板</span>
        {headerStatus ? (
          <div className={styles.sidebarStatus}>{headerStatus}</div>
        ) : null}
        <div className={styles.sidebarActions}>
          {!readOnly ? (
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => setManagerOpen(true)}
              title="管理分组"
              aria-label="管理分组">
              <GroupIcon icon="folder" size={16} />
            </button>
          ) : null}
          <button
            type="button"
            className={styles.iconBtn}
            onClick={onFit}
            disabled={!activePath}
            title="适应画布（缩放到全部内容）"
            aria-label="适应画布">
            <IconFit />
          </button>
          {!readOnly ? (
            <button
              type="button"
              className={styles.iconBtn}
              onClick={onCreate}
              title="新建白板"
              aria-label="新建白板">
              <IconPlus />
            </button>
          ) : null}
        </div>
      </div>

      <div className={styles.searchWrap}>
        <div className={styles.searchRow}>
          <input
            type="search"
            className={styles.search}
            value={keyword}
            placeholder="搜索白板"
            onChange={(e) => setKeyword(e.target.value)}
          />
          {searchAction ? (
            <div className={styles.searchAction}>{searchAction}</div>
          ) : null}
        </div>
      </div>

      <div className={clsx('menu', 'thin-scrollbar', styles.sidebarScroll)}>
        {loading && !boards ? (
          <p className={styles.placeholder}>加载中…</p>
        ) : shown.length === 0 ? (
          <p className={styles.placeholder}>
            {boards && boards.length > 0
              ? '没有匹配的白板。'
              : readOnly
                ? '还没有白板。'
                : '还没有白板。点右上角 + 新建一块。'}
          </p>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={collisionDetection}
            modifiers={[restrictToVerticalAxis]}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragCancel={() => setDragPath(null)}>
            {visibleSections.map((section, index) => {
              const sectionCollapsed =
                !searching &&
                section.group !== null &&
                collapsedGroups.has(section.id);
              return (
                <BoardSection
                  key={section.id || '__ungrouped__'}
                  section={section}
                  activePath={activePath}
                  groups={groups}
                  issues={issues}
                  handlers={handlers}
                  readOnly={readOnly}
                  ready={readyOnce}
                  dragging={dragPath !== null}
                  showDivider={index > 0}
                  collapsed={sectionCollapsed}
                  onToggleCollapse={toggleGroup}
                />
              );
            })}
            <DragOverlay>
              {draggingBoard ? (
                <div className={styles.dragGhost}>
                  <span className={styles.rowTitleLine}>
                    <span className={styles.rowTitle}>{draggingBoard.title}</span>
                    {issues[draggingBoard.path] ? (
                      <span className={styles.rowIssue} aria-hidden="true">
                        !
                      </span>
                    ) : null}
                  </span>
                  <span className={styles.rowMeta}>
                    {formatTime(draggingBoard.updated_at)}
                  </span>
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        )}
      </div>
    </>
  );

  if (variant === 'mobile') {
    return <div className={styles.mobilePanel}>{panel}</div>;
  }

  return (
    <aside className={clsx(styles.sidebar, collapsed && styles.sidebarCollapsed)}>
      <div className={styles.sidebarInner}>
        {panel}

        <button
          type="button"
          className={styles.collapseBtn}
          onClick={onToggleCollapse}
          title={collapsed ? '展开侧边栏' : '收起侧边栏'}
          aria-label={collapsed ? '展开侧边栏' : '收起侧边栏'}>
          <IconArrow />
        </button>
      </div>

      {collapsed && (
        <button
          type="button"
          className={styles.expandBtn}
          onClick={onToggleCollapse}
          title="展开侧边栏"
          aria-label="展开侧边栏">
          <IconArrow />
        </button>
      )}

      {!readOnly ? (
        <GroupManagerModal
          open={managerOpen}
          groups={groups}
          counts={counts}
          onCancel={() => setManagerOpen(false)}
          onSave={(next) => {
            setManagerOpen(false);
            onLayoutChange(buildLayout(next, boards || []));
          }}
        />
      ) : null}
    </aside>
  );

}
