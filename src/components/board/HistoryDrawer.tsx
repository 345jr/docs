import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import clsx from 'clsx';
import toast from 'react-hot-toast';
import {
  fetchDeletedEvents,
  fetchHistory,
  fetchHistoryEntries,
  fetchHistoryStats,
  fetchTrash,
  restoreTrash,
  setHistoryBookmark,
} from '../../utils/boardClient';
import {
  changeCount,
  formatHM,
  groupHeadline,
  groupTimeText,
  groupTimeline,
  historyErrorText,
  localDayKey,
  pad2,
  sourceLabel,
  summaryText,
  versionHeadline,
} from '../../utils/boardHistory';
import {formatBytes} from '../../utils/boardScene';
import type {
  HistoryDeletedEvent,
  HistoryFilter,
  HistoryGroup,
  HistoryStats,
  HistoryVersion,
  TrashBoard,
} from '../../types/boardHistoryTypes';
import styles from './history.module.css';

const PAGE_SIZE = 30;

type Props = {
  open: boolean;
  onClose: () => void;
  boardId: string | null;
  boardTitle: string;
  currentRev: number;
  isMobile: boolean;
  previewRev: number | null;
  protection: 'ok' | 'unavailable' | 'off';
  draftCount: number;
  refreshKey: number;
  onPreview: (
    rev: number,
    opts?: {selectIds?: string[]; compare?: boolean; baseRevOverride?: number},
  ) => void;
  getNameRev: () => Promise<number | null>;
  onTrashRestored: () => void;
  onChanged: () => void;
};

function formatDeletedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${formatHM(d)}`;
}

function initial(name: string): string {
  return (name || '?').slice(0, 1);
}

export default function HistoryDrawer({
  open,
  onClose,
  boardId,
  boardTitle,
  currentRev,
  isMobile,
  previewRev,
  protection,
  draftCount,
  refreshKey,
  onPreview,
  getNameRev,
  onTrashRestored,
  onChanged,
}: Props): React.ReactNode {
  const [tab, setTab] = useState<'versions' | 'deleted' | 'trash'>('versions');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [groups, setGroups] = useState<HistoryGroup[]>([]);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const epochRef = useRef(0);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [entries, setEntries] = useState<Record<string, HistoryVersion[]>>({});
  const [entriesLoading, setEntriesLoading] = useState<Record<string, boolean>>({});
  const [events, setEvents] = useState<HistoryDeletedEvent[]>([]);
  const [eventsCursor, setEventsCursor] = useState<string | undefined>(undefined);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [trash, setTrash] = useState<TrashBoard[]>([]);
  const [trashCursor, setTrashCursor] = useState<string | undefined>(undefined);
  const [trashLoading, setTrashLoading] = useState(false);
  const [trashError, setTrashError] = useState<string | null>(null);
  const [trashBusy, setTrashBusy] = useState<string | null>(null);
  const [trashPathFor, setTrashPathFor] = useState<TrashBoard | null>(null);
  const [trashNewPath, setTrashNewPath] = useState('');
  const [stats, setStats] = useState<HistoryStats | null>(null);
  const [naming, setNaming] = useState<{rev: number; name: string} | null>(null);
  const [nameBusy, setNameBusy] = useState(false);
  const [nameBusyCurrent, setNameBusyCurrent] = useState(false);
  const [renameTarget, setRenameTarget] = useState<{rev: number; name: string} | null>(null);

  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);

  const loadGroups = useCallback(
    async (mode: 'reset' | 'more') => {
      if (!boardId) return;
      const epoch = mode === 'reset' ? ++epochRef.current : epochRef.current;
      if (mode === 'reset') {
        setLoading(true);
        setError(null);
      } else {
        setLoadingMore(true);
      }
      try {
        const page = await fetchHistory({
          boardId,
          cursor: mode === 'more' ? cursor : undefined,
          limit: PAGE_SIZE,
          filter,
        });
        if (epoch !== epochRef.current) return;
        setGroups((prev) => (mode === 'reset' ? page.groups || [] : [...prev, ...(page.groups || [])]));
        setCursor(page.next_cursor);
      } catch (err) {
        if (epoch !== epochRef.current) return;
        setError(historyErrorText(err));
        if (mode === 'reset') setGroups([]);
      } finally {
        if (mode === 'reset') setLoading(false);
        else setLoadingMore(false);
      }
    },
    [boardId, cursor, filter],
  );

  const loadEvents = useCallback(async (append = false) => {
    if (!boardId) return;
    setEventsLoading(true);
    if (!append) setEventsError(null);
    try {
      const page = await fetchDeletedEvents({
        boardId,
        cursor: append ? eventsCursor : undefined,
        limit: 30,
      });
      setEvents((prev) => (append ? [...prev, ...(page.events || [])] : page.events || []));
      setEventsCursor(page.next_cursor);
    } catch (err) {
      setEventsError(historyErrorText(err));
    } finally {
      setEventsLoading(false);
    }
  }, [boardId, eventsCursor]);

  const loadTrash = useCallback(async (append = false) => {
    setTrashLoading(true);
    if (!append) setTrashError(null);
    try {
      const page = await fetchTrash(append ? trashCursor : undefined, 30);
      setTrash((prev) => (append ? [...prev, ...(page.boards || [])] : page.boards || []));
      setTrashCursor(page.next_cursor);
    } catch (err) {
      setTrashError(historyErrorText(err));
    } finally {
      setTrashLoading(false);
    }
  }, [trashCursor]);

  useEffect(() => {
    if (!open) return;
    setExpanded({});
    setEntries({});
    setNaming(null);
    setRenameTarget(null);
    if (tab === 'versions') void loadGroups('reset');
    if (tab === 'deleted') void loadEvents(false);
    if (tab === 'trash') void loadTrash(false);
  }, [open, boardId, tab, filter, refreshKey]);

  useEffect(() => {
    if (!open) return;
    if (tab === 'versions' && boardId) void loadEvents(false);
  }, [open, boardId, tab, refreshKey]);

  useEffect(() => {
    if (!open || !boardId) {
      setStats(null);
      return;
    }
    let cancelled = false;
    fetchHistoryStats(boardId)
      .then((s) => {
        if (!cancelled) setStats(s);
      })
      .catch(() => {
        if (!cancelled) setStats(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, boardId, refreshKey]);

  const eventByGroup = useMemo(() => {
    const map = new Map<string, HistoryDeletedEvent>();
    for (const ev of events) {
      if (!map.has(ev.group_id)) map.set(ev.group_id, ev);
    }
    return map;
  }, [events]);

  const eventByRev = useMemo(() => {
    const map = new Map<number, HistoryDeletedEvent>();
    for (const ev of events) {
      if (!map.has(ev.rev)) map.set(ev.rev, ev);
    }
    return map;
  }, [events]);

  const sections = useMemo(() => groupTimeline(groups), [groups]);

  const toggleExpand = useCallback(
    async (g: HistoryGroup) => {
      if (!boardId) return;
      const id = g.group_id;
      const next = !expanded[id];
      setExpanded((prev) => ({...prev, [id]: next}));
      if (!next || entries[id] || entriesLoading[id]) return;
      setEntriesLoading((prev) => ({...prev, [id]: true}));
      try {
        const page = await fetchHistoryEntries({boardId, groupId: id, limit: 100});
        setEntries((prev) => ({...prev, [id]: page.entries || []}));
      } catch (err) {
        toast.error(historyErrorText(err));
      } finally {
        setEntriesLoading((prev) => ({...prev, [id]: false}));
      }
    },
    [boardId, entries, entriesLoading, expanded],
  );

  const openBookmark = useCallback((v: HistoryVersion) => {
    if (v.bookmark) setRenameTarget({rev: v.rev, name: v.bookmark});
    else setNaming({rev: v.rev, name: ''});
  }, []);

  const submitBookmark = useCallback(
    async (rev: number, name: string, cancel = false) => {
      if (!boardId || isMobile) return;
      setNameBusy(true);
      try {
        await setHistoryBookmark({boardId, rev, name, cancel});
        toast.success(cancel ? '已取消命名' : '已保存命名');
        setNaming(null);
        setRenameTarget(null);
        await loadGroups('reset');
        if (boardId) void loadEvents(false);
        onChanged();
      } catch (err) {
        toast.error(historyErrorText(err));
      } finally {
        setNameBusy(false);
      }
    },
    [boardId, isMobile, loadGroups, onChanged],
  );

  const startNameCurrent = useCallback(async () => {
    if (!boardId || isMobile) return;
    setNameBusyCurrent(true);
    try {
      const rev = await getNameRev();
      if (!rev) {
        toast.error('当前内容尚未同步完成，请稍后再试');
        return;
      }
      setNaming({rev, name: ''});
    } finally {
      setNameBusyCurrent(false);
    }
  }, [boardId, getNameRev, isMobile]);

  const doRestoreTrash = useCallback(
    async (row: TrashBoard, newPath?: string) => {
      if (isMobile) return;
      setTrashBusy(row.board_id);
      try {
        const res = await restoreTrash({
          boardId: row.board_id,
          expectedRev: row.rev,
          requestId: `trash-${row.board_id}-${Date.now()}`,
          newPath,
        });
        toast.success(`已还原「${res.path || row.title}」`);
        setTrashPathFor(null);
        setTrashNewPath('');
        await loadTrash(false);
        onTrashRestored();
      } catch (err) {
        const e = err as {code?: string; message?: string};
        if (e?.code === 'path_taken') {
          setTrashPathFor(row);
          setTrashNewPath((v) => v || `${row.title}-还原`);
          toast.error('同名白板仍存在，请换一个名称');
        } else {
          toast.error(historyErrorText(err));
        }
      } finally {
        setTrashBusy(null);
      }
    },
    [isMobile, loadTrash, onTrashRestored],
  );

  if (!open) return null;

  const noBoard = !boardId;

  return (
    <aside
      className={clsx(styles.drawer, isMobile && styles.drawerMobile)}
      aria-label="版本历史">
      <div className={styles.head}>
        <div className={styles.headTitle}>
          <span className={styles.clock} aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
          </span>
          版本历史
          {boardTitle ? <span className={styles.headBoard}>{boardTitle}</span> : null}
        </div>
        <button type="button" className={styles.closeBtn} onClick={onClose} title="关闭">
          ×
        </button>
      </div>

      <div className={styles.tabs} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'versions'}
          className={clsx(styles.tab, tab === 'versions' && styles.tabActive)}
          onClick={() => setTab('versions')}>
          版本
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'trash'}
          className={clsx(styles.tab, tab === 'trash' && styles.tabActive)}
          onClick={() => setTab('trash')}>
          回收站
        </button>
      </div>

      {noBoard ? (
        <div className={styles.stateBox}>
          <p className={styles.stateTitle}>
            {boardTitle ? '这块白板还没有启用版本历史' : '还没有打开白板'}
          </p>
          <p>
            {boardTitle
              ? '当前服务端未启用版本历史存储，或白板尚未创建历史身份。启用后新的保存会从历史起点开始留存。'
              : '先打开或新建一块白板，再查看它的版本历史。'}
          </p>
        </div>
      ) : tab === 'versions' ? (
        <>
          <div className={styles.toolbar}>
            <div className={styles.filters} role="group" aria-label="筛选版本">
              {(
                [
                  ['all', '全部'],
                  ['named', '手动命名'],
                  ['ai', 'AI 修改'],
                  ['deleted', '含删除'],
                ] as [HistoryFilter, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={clsx(styles.chip, filter === key && styles.chipActive)}
                  onClick={() => setFilter(key)}>
                  {label}
                </button>
              ))}
            </div>
            {!isMobile ? (
              <button
                type="button"
                className={styles.nameCurrentBtn}
                disabled={nameBusyCurrent || !boardId}
                onClick={() => void startNameCurrent()}>
                {nameBusyCurrent ? '同步中…' : '保存命名版本'}
              </button>
            ) : null}
          </div>

          {offline ? (
            <div className={styles.bannerWarn}>网络已断开，暂时无法加载新的历史版本</div>
          ) : null}
          {protection === 'unavailable' ? (
            <div className={styles.bannerWarn}>本地保护不可用：未保存内容可能在刷新后丢失</div>
          ) : null}
          {protection === 'ok' && draftCount > 0 ? (
            <div className={styles.bannerInfo}>本地已保护 {draftCount} 份未同步草稿</div>
          ) : null}

          {loading ? (
            <div className={styles.stateBox}>
              <span className={styles.spinner} aria-hidden="true" />
              <p>正在加载版本历史…</p>
            </div>
          ) : error ? (
            <div className={styles.stateBox}>
              <p className={styles.stateTitle}>版本历史加载失败</p>
              <p>{error}</p>
              <button
                type="button"
                className={styles.retryBtn}
                onClick={() => void loadGroups('reset')}>
                重试
              </button>
            </div>
          ) : groups.length === 0 ? (
            <div className={styles.stateBox}>
              <p className={styles.stateTitle}>还没有历史版本</p>
              <p>
                {filter === 'all'
                  ? '这块白板从启用版本历史后开始留存。继续编辑并保存后，这里会出现第一条记录。'
                  : '当前筛选条件下没有记录，换个筛选试试。'}
              </p>
            </div>
          ) : (
            <div className={styles.timeline}>
              {sections.map((sec) => (
                <section key={sec.key} className={styles.daySection}>
                  <h4 className={styles.dayLabel}>{sec.label}</h4>
                  <div className={styles.dayGroups}>
                    {sec.groups.map((g) => {
                      const ev = eventByGroup.get(g.group_id);
                      const isOpen = !!expanded[g.group_id];
                      const isCurrent = g.is_current || g.last_rev === currentRev;
                      const count = g.count || 1;
                      const stat = summaryText(g.summary, '');
                      const active =
                        previewRev !== null &&
                        (previewRev === g.last_rev || previewRev === g.first_rev);
                      return (
                        <div
                          key={g.group_id}
                          className={clsx(styles.group, active && styles.groupActive)}>
                          <div className={styles.groupRow}>
                            <button
                              type="button"
                              className={styles.groupMain}
                              onClick={() =>
                                onPreview(g.last_rev, {
                                  selectIds: ev ? ev.element_ids : undefined,
                                })
                              }
                              title="预览这个版本">
                              <span className={styles.groupTime}>{groupTimeText(g)}</span>
                              <span className={styles.groupBody}>
                                <span
                                  className={clsx(
                                    styles.groupTitle,
                                    g.bookmark && styles.groupBookmarkTitle,
                                    (g.op === 'delete' || g.has_delete) && styles.groupDanger,
                                  )}>
                                  {groupHeadline(g)}
                                  {isCurrent ? <span className={styles.currentTag}>当前</span> : null}
                                </span>
                                <span className={styles.groupDesc}>
                                  {stat ||
                                    `${sourceLabel(g.source, g.client)}`}
                                </span>
                                {changeCount(g.summary) > 0 ? (
                                  <span className={styles.groupMeta}>
                                    变化 {changeCount(g.summary)} 处
                                    {count > 1 ? ` · 共 ${count} 次保存` : ''}
                                  </span>
                                ) : count > 1 ? (
                                  <span className={styles.groupMeta}>共 {count} 次保存</span>
                                ) : null}
                              </span>
                            </button>
                            <div className={styles.groupSide}>
                              {count > 1 || g.op === 'edit' ? (
                                <button
                                  type="button"
                                  className={styles.miniBtn}
                                  onClick={() => void toggleExpand(g)}
                                  aria-expanded={isOpen}>
                                  {isOpen ? '收起' : `展开 ${count} 次`}
                                </button>
                              ) : null}
                              {ev ? (
                                <button
                                  type="button"
                                  className={styles.miniBtnDanger}
                                  onClick={() =>
                                    onPreview(ev.prev_rev, {selectIds: ev.element_ids})
                                  }>
                                  查看被删内容
                                </button>
                              ) : null}
                            </div>
                          </div>

                          {g.bookmark ? (
                            <div className={styles.bookmarkBar}>
                              <span>已命名：{g.bookmark.name}</span>
                              {!isMobile ? (
                                <>
                                  <button
                                    type="button"
                                    className={styles.linkBtn}
                                    onClick={() =>
                                      setRenameTarget({rev: g.bookmark!.rev, name: g.bookmark!.name})
                                    }>
                                    改名
                                  </button>
                                  <button
                                    type="button"
                                    className={styles.linkBtn}
                                    onClick={() => void submitBookmark(g.bookmark!.rev, '', true)}
                                    disabled={nameBusy}>
                                    取消标记
                                  </button>
                                </>
                              ) : null}
                            </div>
                          ) : null}

                          {isOpen ? (
                            <div className={styles.entries}>
                              {entriesLoading[g.group_id] ? (
                                <div className={styles.entriesLoading}>正在加载逐次保存…</div>
                              ) : (entries[g.group_id] || []).length === 0 ? (
                                <div className={styles.entriesLoading}>没有展开的保存明细</div>
                              ) : (
                                (entries[g.group_id] || []).map((v) => (
                                  <div
                                    key={v.rev}
                                    className={clsx(
                                      styles.entryRow,
                                      previewRev === v.rev && styles.entryRowActive,
                                    )}>
                                    <button
                                      type="button"
                                      className={styles.entryMain}
                                      onClick={() => onPreview(v.rev)}>
                                      <span className={styles.entryTime}>
                                        {formatHM(v.created_at)}
                                      </span>
                                      <span className={styles.entryBody}>
                                        <span
                                          className={clsx(
                                            styles.entryTitle,
                                            v.bookmark && styles.groupBookmarkTitle,
                                          )}>
                                          {versionHeadline(v)}
                                          <span className={styles.revTag}>V{v.rev}</span>
                                          {v.rev === currentRev ? (
                                            <span className={styles.currentTag}>当前</span>
                                          ) : null}
                                          {v.restore_from ? (
                                            <span className={styles.restoreTag}>
                                              恢复自 V{v.restore_from}
                                            </span>
                                          ) : null}
                                        </span>
                                        <span className={styles.entryDesc}>
                                          {summaryText(v.summary, v.message) ||
                                            sourceLabel(v.source, v.client)}
                                        </span>
                                      </span>
                                    </button>
                                    {!isMobile ? (
                                      <button
                                        type="button"
                                        className={styles.linkBtn}
                                        onClick={() => openBookmark(v)}>
                                        {v.bookmark ? '改名' : '命名'}
                                      </button>
                                    ) : null}
                                  </div>
                                ))
                              )}
                            </div>
                          ) : null}

                          {ev && !isOpen ? (
                            <div className={styles.deletedHint}>
                              <button
                                type="button"
                                className={styles.linkBtn}
                                onClick={() =>
                                  onPreview(ev.prev_rev, {selectIds: ev.element_ids})
                                }>
                                查看被删内容
                              </button>
                              <span>
                                删除前 V{ev.prev_rev} · 移除 {ev.count} 个元素
                              </span>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}

              <section className={styles.daySection}>
                <h4 className={styles.dayLabel}>最近删除</h4>
                <div className={styles.dayGroups}>
                  {events.length === 0 && !eventsLoading ? (
                    <div className={styles.entriesLoading}>还没有删除记录</div>
                  ) : null}
                  {events.map((ev) => (
                    <div key={ev.id} className={styles.deletedRow}>
                      <button
                        type="button"
                        className={styles.deletedMain}
                        onClick={() =>
                          onPreview(ev.prev_rev, {selectIds: ev.element_ids})
                        }>
                        <span className={styles.deletedTime}>
                          {formatHM(ev.created_at)}
                        </span>
                        <span className={styles.deletedBody}>
                          <span className={styles.deletedTitle}>
                            删除 · 移除 {ev.count} 个元素
                          </span>
                          <span className={styles.deletedDesc}>
                            {ev.message || `删除前版本 V${ev.prev_rev}`}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className={styles.miniBtn}
                        onClick={() =>
                          onPreview(ev.prev_rev, {selectIds: ev.element_ids})
                        }>
                        定位并恢复
                      </button>
                    </div>
                  ))}
                  {eventsLoading ? (
                    <div className={styles.entriesLoading}>加载中…</div>
                  ) : null}
                  {eventsError ? (
                    <div className={styles.inlineError}>
                      {eventsError}
                      <button
                        type="button"
                        className={styles.linkBtn}
                        onClick={() => void loadEvents(false)}>
                        重试
                      </button>
                    </div>
                  ) : null}
                  {eventsCursor ? (
                    <button
                      type="button"
                      className={styles.moreBtn}
                      onClick={() => void loadEvents(true)}>
                      加载更多删除记录
                    </button>
                  ) : null}
                </div>
              </section>

              {cursor ? (
                <button
                  type="button"
                  className={styles.moreBtn}
                  disabled={loadingMore}
                  onClick={() => void loadGroups('more')}>
                  {loadingMore ? '加载中…' : '加载更早的版本'}
                </button>
              ) : null}
              {error ? null : groups.length > 0 ? (
                <p className={styles.endHint}>已到达历史起点</p>
              ) : null}
            </div>
          )}
        </>
      ) : (
        <>
          {trashError ? (
            <div className={styles.stateBox}>
              <p className={styles.stateTitle}>回收站加载失败</p>
              <p>{trashError}</p>
              <button
                type="button"
                className={styles.retryBtn}
                onClick={() => void loadTrash(false)}>
                重试
              </button>
            </div>
          ) : trashLoading && trash.length === 0 ? (
            <div className={styles.stateBox}>
              <span className={styles.spinner} aria-hidden="true" />
              <p>正在加载回收站…</p>
            </div>
          ) : trash.length === 0 ? (
            <div className={styles.stateBox}>
              <p className={styles.stateTitle}>回收站是空的</p>
              <p>删除的白板会先进入这里，历史版本和图片仍然保留。</p>
            </div>
          ) : (
            <div className={styles.trashList}>
              {trash.map((row) => (
                <div key={row.board_id} className={styles.trashRow}>
                  <div className={styles.trashMain}>
                    <span className={styles.trashAvatar} aria-hidden="true">
                      {initial(row.title)}
                    </span>
                    <div className={styles.trashBody}>
                      <div className={styles.trashTitle}>{row.title || row.path}</div>
                      <div className={styles.trashMeta}>
                        V{row.rev} · {row.elements} 个元素 · {formatBytes(row.size)}
                      </div>
                      <div className={styles.trashMeta}>
                        删除于 {formatDeletedAt(row.deleted_at)}
                      </div>
                    </div>
                  </div>
                  {!isMobile ? (
                    <button
                      type="button"
                      className={styles.restoreBtn}
                      disabled={trashBusy === row.board_id}
                      onClick={() => void doRestoreTrash(row)}>
                      {trashBusy === row.board_id ? '还原中…' : '还原'}
                    </button>
                  ) : null}
                  {trashPathFor?.board_id === row.board_id ? (
                    <div className={styles.trashRename}>
                      <input
                        className={styles.nameInput}
                        value={trashNewPath}
                        onChange={(e) => setTrashNewPath(e.target.value)}
                        placeholder="新的白板名称"
                        aria-label="新的白板名称"
                      />
                      <button
                        type="button"
                        className={styles.restoreBtn}
                        disabled={!trashNewPath.trim() || trashBusy === row.board_id}
                        onClick={() => {
                          const name = trashNewPath.trim().replace(/\.excalidraw$/i, '');
                          void doRestoreTrash(
                            row,
                            name.endsWith('.excalidraw') ? name : `${name}.excalidraw`,
                          );
                        }}>
                        按新名称还原
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
              {trashCursor ? (
                <button
                  type="button"
                  className={styles.moreBtn}
                  disabled={trashLoading}
                  onClick={() => void loadTrash(true)}>
                  {trashLoading ? '加载中…' : '加载更多'}
                </button>
              ) : null}
            </div>
          )}
        </>
      )}

      {stats && tab === 'versions' && boardId ? (
        <div className={styles.footer}>
          本白板共 {stats.versions} 个版本 · 自 V{stats.first_rev} 起
          {stats.first_at ? `（${localDayKey(stats.first_at)}）` : ''} · 历史压缩体积{' '}
          {formatBytes(stats.history_bytes)}
          {stats.deleted_events > 0 ? ` · 删除事件 ${stats.deleted_events}` : ''}
        </div>
      ) : null}

      {naming ? (
        <div className={styles.inlineForm} role="dialog" aria-label="命名版本">
          <div className={styles.inlineFormTitle}>命名 V{naming.rev}</div>
          <input
            className={styles.nameInput}
            value={naming.name}
            autoFocus
            maxLength={40}
            placeholder="例如：初稿完成"
            aria-label="版本名称"
            onChange={(e) => setNaming({...naming, name: e.target.value})}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && naming.name.trim()) {
                void submitBookmark(naming.rev, naming.name.trim());
              }
              if (e.key === 'Escape') setNaming(null);
            }}
          />
          <div className={styles.inlineFormActions}>
            <button type="button" className={styles.miniBtn} onClick={() => setNaming(null)}>
              取消
            </button>
            <button
              type="button"
              className={styles.confirmBtn}
              disabled={!naming.name.trim() || nameBusy}
              onClick={() => void submitBookmark(naming.rev, naming.name.trim())}>
              {nameBusy ? '保存中…' : '保存命名'}
            </button>
          </div>
        </div>
      ) : null}

      {renameTarget ? (
        <div className={styles.inlineForm} role="dialog" aria-label="版本改名">
          <div className={styles.inlineFormTitle}>修改 V{renameTarget.rev} 的名称</div>
          <input
            className={styles.nameInput}
            value={renameTarget.name}
            autoFocus
            maxLength={40}
            aria-label="版本名称"
            onChange={(e) => setRenameTarget({...renameTarget, name: e.target.value})}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && renameTarget.name.trim()) {
                void submitBookmark(renameTarget.rev, renameTarget.name.trim());
              }
              if (e.key === 'Escape') setRenameTarget(null);
            }}
          />
          <div className={styles.inlineFormActions}>
            <button type="button" className={styles.miniBtn} onClick={() => setRenameTarget(null)}>
              取消
            </button>
            <button
              type="button"
              className={styles.confirmBtn}
              disabled={!renameTarget.name.trim() || nameBusy}
              onClick={() => void submitBookmark(renameTarget.rev, renameTarget.name.trim())}>
              {nameBusy ? '保存中…' : '保存'}
            </button>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
