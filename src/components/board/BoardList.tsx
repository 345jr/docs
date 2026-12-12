import React, {useCallback, useEffect, useMemo, useState} from 'react';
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
import {FEATURED_GROUP_ID, buildLayout, groupOf} from '../../utils/boardLayout';
import {formatBytes} from '../../utils/boardScene';
import GroupManagerModal from './GroupManagerModal';
import {GroupIcon} from './boardGroupIcons';
import styles from './styles.module.css';

/** 「更新于」：今天显示时分，更早显示日期。 */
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

/**
 * 收起按钮箭头：与文档站 `@theme/Icon/Arrow` 完全一致（双人字 + 20px）。
 * 自己画个单箭头虽然更小，但与私有文档侧栏并排时一眼能看出不是同一套。
 */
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

/** 分组容器在 dnd-kit 里的 id 前缀；后面跟分组 id（空串 = 无分组）。 */
const SECTION_PREFIX = 'section:';

type Section = {
  /** 分组 id；空串表示「无分组」 */
  id: string;
  group: BoardGroup | null;
  boards: BoardSummary[];
};

/** 按分组把白板分桶，分组顺序即 sections 顺序，最后一段固定是「无分组」。 */
function bucketize(boards: BoardSummary[], groups: BoardGroup[]): Section[] {
  const buckets = new Map<string, BoardSummary[]>();
  for (const g of groups) buckets.set(g.id, []);
  const ungrouped: BoardSummary[] = [];
  for (const b of boards) {
    const bucket = buckets.get(groupOf(b));
    if (bucket) bucket.push(b);
    else ungrouped.push(b);
  }
  const sections: Section[] = groups.map((g) => ({
    id: g.id,
    group: g,
    boards: buckets.get(g.id) || [],
  }));
  sections.push({id: '', group: null, boards: ungrouped});
  return sections;
}

function sectionIdOf(sections: Section[], path: string): string | null {
  for (const s of sections) {
    if (s.boards.some((b) => b.path === path)) return s.id;
  }
  return null;
}

type RowHandlers = {
  onSelect: (board: BoardSummary) => void;
  onRename: (board: BoardSummary) => void;
  onDelete: (board: BoardSummary) => void;
  /** 移动到指定分组（空串 = 移出分组），插到该分组最前面 */
  onMove: (board: BoardSummary, groupId: string) => void;
};

type RowShellProps = {
  board: BoardSummary;
  active: boolean;
  groups: BoardGroup[];
  handlers: RowHandlers;
  setNodeRef: (node: HTMLElement | null) => void;
  style?: React.CSSProperties;
  listeners?: Record<string, unknown>;
  dragging?: boolean;
};

/**
 * 一行白板 + 右键菜单。
 *
 * 行内不再有「更多操作」按钮：所有操作都在右键菜单里（Base UI ContextMenu，
 * Portal 到 body——早先手写的 absolute 菜单挂在 static 的 <li> 上会相对 aside
 * 定位，落到侧栏底部之外再被 overflow / clip-path 裁掉）。
 */
function RowShell({
  board,
  active,
  groups,
  handlers,
  setNodeRef,
  style,
  listeners,
  dragging,
}: RowShellProps): React.ReactNode {
  const groupId = groupOf(board);
  const inFeatured = groupId === FEATURED_GROUP_ID;

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={clsx('menu__list-item', dragging && styles.dragging)}
      {...listeners}>
      <ContextMenu.Root>
        <ContextMenu.Trigger className={styles.rowTrigger}>
          <div className={clsx(styles.row, active && styles.rowActive)}>
            {/* 用 Infima 的 menu__link 类名，hover / active / 缩进直接继承文档站样式 */}
            <button
              type="button"
              className={clsx('menu__link', active && 'menu__link--active')}
              onClick={() => handlers.onSelect(board)}
              title={board.path}
              aria-current={active ? 'page' : undefined}>
              <span className={styles.rowTitle}>{board.title}</span>
              <span className={styles.rowMeta}>
                {formatTime(board.updated_at)}
                {board.size > 1024 * 1024 ? ` · ${formatBytes(board.size)}` : ''}
              </span>
            </button>
          </div>
        </ContextMenu.Trigger>

        <ContextMenu.Portal>
          <ContextMenu.Positioner className={styles.menuPositioner}>
            <ContextMenu.Popup className={styles.menu}>
              <ContextMenu.Item
                className={clsx(
                  styles.menuItem,
                  styles.menuItemRow,
                  !inFeatured && styles.menuItemFeatured,
                )}
                onClick={() => handlers.onMove(board, inFeatured ? '' : FEATURED_GROUP_ID)}>
                {!inFeatured ? <GroupIcon icon="crown" /> : null}
                {inFeatured ? '取消精选' : '加入精选'}
              </ContextMenu.Item>

              <ContextMenu.SubmenuRoot>
                <ContextMenu.SubmenuTrigger
                  className={clsx(
                    styles.menuItem,
                    styles.menuItemRow,
                    styles.menuItemSub,
                  )}>
                  移动到分组
                  <IconChevron />
                </ContextMenu.SubmenuTrigger>
                <ContextMenu.Portal>
                  <ContextMenu.Positioner
                    className={styles.menuPositioner}
                    sideOffset={4}>
                    <ContextMenu.Popup className={styles.menu}>
                      {groups.map((g) => (
                        <ContextMenu.Item
                          key={g.id}
                          className={clsx(styles.menuItem, styles.menuItemRow)}
                          disabled={g.id === groupId}
                          onClick={() => handlers.onMove(board, g.id)}>
                          <span
                            className={styles.menuGroupIcon}
                            style={{color: g.color}}>
                            <GroupIcon icon={g.icon} />
                          </span>
                          {g.name}
                        </ContextMenu.Item>
                      ))}
                      <ContextMenu.Separator className={styles.menuSeparator} />
                      <ContextMenu.Item
                        className={clsx(styles.menuItem, styles.menuItemRow)}
                        disabled={!groupId}
                        onClick={() => handlers.onMove(board, '')}>
                        <span className={styles.menuGroupIcon}>
                          <IconInbox />
                        </span>
                        无分组
                      </ContextMenu.Item>
                    </ContextMenu.Popup>
                  </ContextMenu.Positioner>
                </ContextMenu.Portal>
              </ContextMenu.SubmenuRoot>

              <ContextMenu.Separator className={styles.menuSeparator} />

              <ContextMenu.Item
                className={styles.menuItem}
                onClick={() => handlers.onRename(board)}>
                重命名
              </ContextMenu.Item>
              <ContextMenu.Item
                className={clsx(styles.menuItem, styles.menuItemDanger)}
                onClick={() => handlers.onDelete(board)}>
                删除
              </ContextMenu.Item>
            </ContextMenu.Popup>
          </ContextMenu.Positioner>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    </li>
  );
}

/** 分组内的行：可排序（组内拖拽 + 跨分组拖出）。 */
function SortableBoardRow(props: Omit<RowShellProps, 'setNodeRef' | 'style' | 'listeners' | 'dragging'>) {
  const {listeners, setNodeRef, transform, transition, isDragging} = useSortable({
    id: props.board.path,
  });
  // 刻意不挂 useSortable 的 attributes（role="button" + tabIndex）：
  // 行内已经有真正的按钮，套上去会变成「按钮里的按钮」。
  // 只挂指针监听，键盘用户走右键菜单的「移动到分组」。
  return (
    <RowShell
      {...props}
      setNodeRef={setNodeRef}
      style={{transform: CSS.Transform.toString(transform), transition}}
      listeners={listeners as Record<string, unknown> | undefined}
      dragging={isDragging}
    />
  );
}

/** 无分组的行：只能拖出去（无分组按更新时间排序，不支持手动排序）。 */
function DraggableBoardRow(props: Omit<RowShellProps, 'setNodeRef' | 'style' | 'listeners' | 'dragging'>) {
  const {listeners, setNodeRef, isDragging} = useDraggable({id: props.board.path});
  return (
    <RowShell
      {...props}
      setNodeRef={setNodeRef}
      listeners={listeners as Record<string, unknown> | undefined}
      dragging={isDragging}
    />
  );
}

type SectionProps = {
  section: Section;
  activePath: string | null;
  groups: BoardGroup[];
  handlers: RowHandlers;
  ready: boolean;
  /** 有拖拽进行中：空分组露出落点提示，并撑出可放置的高度 */
  dragging: boolean;
  showDivider: boolean;
};

function BoardSection({
  section,
  activePath,
  groups,
  handlers,
  ready,
  dragging,
  showDivider,
}: SectionProps): React.ReactNode {
  const {setNodeRef, isOver} = useDroppable({id: `${SECTION_PREFIX}${section.id}`});
  const rows = section.boards.map((board) => {
    const rowProps = {
      board,
      active: board.path === activePath,
      groups,
      handlers,
    };
    return section.id ? (
      <SortableBoardRow key={board.path} {...rowProps} />
    ) : (
      <DraggableBoardRow key={board.path} {...rowProps} />
    );
  });

  const list = (
    <ul
      ref={setNodeRef}
      className={clsx(
        'menu__list',
        ready && styles.sidebarList,
        dragging && styles.sectionDroppable,
        isOver && styles.sectionOver,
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
    <section className={styles.groupSection}>
      {showDivider ? <div className={styles.groupDivider} role="separator" /> : null}
      {section.group ? (
        <div
          className={styles.groupHead}
          style={{'--group-color': section.group.color} as React.CSSProperties}>
          <GroupIcon icon={section.group.icon} />
          <span className={styles.groupName}>{section.group.name}</span>
          <span className={styles.groupCount}>{section.boards.length}</span>
        </div>
      ) : null}
      {section.id ? (
        <SortableContext
          items={section.boards.map((b) => b.path)}
          strategy={verticalListSortingStrategy}>
          {list}
        </SortableContext>
      ) : (
        list
      )}
    </section>
  );
}

/**
 * 白板侧栏：与在线编辑的文件树同款视觉（Infima menu 观感 + 可收起）。
 * 白板按分组分段展示（内置「精选」+ 自定义分组，最后是无分组），段与段之间有分割线；
 * 分组内可拖拽排序、跨分组拖动，行的操作全在右键菜单里。
 */
export default function BoardList({
  boards,
  groups,
  activePath,
  loading,
  collapsed,
  headerStatus,
  onSelect,
  onCreate,
  onFit,
  onRename,
  onDelete,
  onLayoutChange,
  onToggleCollapse,
}: BoardListProps): React.ReactNode {
  const [keyword, setKeyword] = useState('');
  // 只在首次拿到数据时播一次淡入；后续重排/切板不重放，否则列表会反复「闪亮」
  const [readyOnce, setReadyOnce] = useState(false);
  useEffect(() => {
    if (!loading && boards) setReadyOnce(true);
  }, [loading, boards]);

  const [managerOpen, setManagerOpen] = useState(false);
  /** 正在拖的那块板（给 DragOverlay 用） */
  const [dragPath, setDragPath] = useState<string | null>(null);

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

  /** 完整列表的分组视图：所有布局改动都基于它，搜索不会丢成员 */
  const allSections = useMemo(() => bucketize(boards || [], groups), [boards, groups]);
  const sections = useMemo(
    () => (searching ? bucketize(shown, groups) : allSections),
    [searching, shown, groups, allSections],
  );
  // 搜索时只显示有命中白板的分组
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
    // 留 6px 触发距离：点一下还是「打开白板」，拖动才算排序
    useSensor(PointerSensor, {activationConstraint: {distance: 6}}),
  );

  /**
   * 落点判定：指针压着的行优先于分组容器，否则空分组（只有容器可落）会被忽略；
   * 指针不在任何可放置元素上时退回 closestCorners。
   */
  const collisionDetection: CollisionDetection = useCallback((args) => {
    const within = pointerWithin(args);
    const rows = within.filter((c) => !String(c.id).startsWith(SECTION_PREFIX));
    if (rows.length > 0) return rows;
    if (within.length > 0) return within;
    return closestCorners(args);
  }, []);

  const commit = useCallback(
    (nextSections: Section[]) => {
      onLayoutChange(buildLayout(groups, nextSections.flatMap((s) => s.boards)));
    },
    [groups, onLayoutChange],
  );

  /** 右键菜单「移动到分组」：插到目标分组最前面（无分组则只是移出分组）。 */
  const moveBoard = useCallback(
    (board: BoardSummary, groupId: string) => {
      const next = allSections.map((s) => ({
        ...s,
        boards: s.boards.filter((b) => b.path !== board.path),
      }));
      const target = next.find((s) => s.id === groupId);
      if (!target) return;
      target.boards.unshift({
        ...board,
        group: groupId,
        featured: groupId === FEATURED_GROUP_ID,
      });
      commit(next);
    },
    [allSections, commit],
  );

  const handlers: RowHandlers = useMemo(
    () => ({
      onSelect: (board) => onSelect(board.path),
      onRename,
      onDelete,
      onMove: moveBoard,
    }),
    [onSelect, onRename, onDelete, moveBoard],
  );

  const handleDragStart = ({active}: DragStartEvent) => {
    setDragPath(String(active.id));
  };

  const handleDragEnd = ({active, over}: DragEndEvent) => {
    setDragPath(null);
    if (!over) return;
    const activePath = String(active.id);
    const overId = String(over.id);
    const overIsSection = overId.startsWith(SECTION_PREFIX);
    const fromId = sectionIdOf(allSections, activePath);
    const toId = overIsSection
      ? overId.slice(SECTION_PREFIX.length)
      : sectionIdOf(allSections, overId);
    if (fromId === null || toId === null) return;

    if (fromId === toId) {
      // 无分组按更新时间排序，落回自己的容器也等于没动
      if (toId === '' || overIsSection) return;
      const section = allSections.find((s) => s.id === fromId);
      if (!section) return;
      const fromIndex = section.boards.findIndex((b) => b.path === activePath);
      const toIndex = section.boards.findIndex((b) => b.path === overId);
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

    // 跨分组：落到目标行之前；落在分组容器上则追加到末尾
    const moving = allSections
      .flatMap((s) => s.boards)
      .find((b) => b.path === activePath);
    if (!moving) return;
    const next = allSections.map((s) => ({
      ...s,
      boards: s.boards.filter((b) => b.path !== activePath),
    }));
    const target = next.find((s) => s.id === toId);
    if (!target) return;
    const overIndex = overIsSection
      ? -1
      : target.boards.findIndex((b) => b.path === overId);
    target.boards.splice(overIndex < 0 ? target.boards.length : overIndex, 0, {
      ...moving,
      group: toId,
      featured: toId === FEATURED_GROUP_ID,
    });
    commit(next);
  };

  return (
    <aside className={clsx(styles.sidebar, collapsed && styles.sidebarCollapsed)}>
      <div className={styles.sidebarInner}>
        <div className={styles.sidebarHead}>
          <span className={styles.sidebarTitle}>白板</span>
          {headerStatus ? (
            <div className={styles.sidebarStatus}>{headerStatus}</div>
          ) : null}
          <div className={styles.sidebarActions}>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => setManagerOpen(true)}
              title="管理分组"
              aria-label="管理分组">
              <GroupIcon icon="folder" size={16} />
            </button>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={onFit}
              disabled={!activePath}
              title="适应画布（缩放到全部内容）"
              aria-label="适应画布">
              <IconFit />
            </button>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={onCreate}
              title="新建白板"
              aria-label="新建白板">
              <IconPlus />
            </button>
          </div>
        </div>

        <div className={styles.searchWrap}>
          <input
            type="search"
            className={styles.search}
            value={keyword}
            placeholder="搜索白板"
            onChange={(e) => setKeyword(e.target.value)}
          />
        </div>

        {/* 滚动容器与文档站侧栏同名同结构：`menu thin-scrollbar`，
            细滚动条 + 内边距由 Infima 与本文件的 .sidebarScroll 共同决定。 */}
        <div className={clsx('menu', 'thin-scrollbar', styles.sidebarScroll)}>
          {/* 只在「还没拿到过数据」时显示加载文案。刷新列表（reloadList）也会
              把 loading 置 true，若此时整块替换成「加载中…」，列表会整体卸载
              再重建，看起来就是侧栏闪了一下。保留旧数据等新数据覆盖即可。 */}
          {loading && !boards ? (
            <p className={styles.placeholder}>加载中…</p>
          ) : shown.length === 0 ? (
            <p className={styles.placeholder}>
              {boards && boards.length > 0
                ? '没有匹配的白板。'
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
              {visibleSections.map((section, index) => (
                <BoardSection
                  key={section.id || '__ungrouped__'}
                  section={section}
                  activePath={activePath}
                  groups={groups}
                  handlers={handlers}
                  ready={readyOnce}
                  dragging={dragPath !== null}
                  showDivider={index > 0}
                />
              ))}
              <DragOverlay>
                {draggingBoard ? (
                  <div className={styles.dragGhost}>
                    <span className={styles.rowTitle}>{draggingBoard.title}</span>
                    <span className={styles.rowMeta}>
                      {formatTime(draggingBoard.updated_at)}
                    </span>
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          )}
        </div>

        <button
          type="button"
          className={styles.collapseBtn}
          onClick={onToggleCollapse}
          title={collapsed ? '展开侧边栏' : '收起侧边栏'}
          aria-label={collapsed ? '展开侧边栏' : '收起侧边栏'}>
          <IconArrow />
        </button>
      </div>

      {/* 收起态：与文档站一致，在裁切后的窄列上盖一个撑满高度的展开按钮。
          注意必须放在 .sidebarInner 外面——内层在收起态是 visibility: hidden，
          放在里面会连展开按钮一起隐形，用户就没法再展开了。 */}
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

      <GroupManagerModal
        open={managerOpen}
        groups={groups}
        counts={counts}
        onCancel={() => setManagerOpen(false)}
        onSave={(next) => {
          setManagerOpen(false);
          // 只换分组表：被删掉的分组里的板由后端散成「无分组」
          onLayoutChange(buildLayout(next, boards || []));
        }}
      />
    </aside>
  );
}
