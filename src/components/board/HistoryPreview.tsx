import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import clsx from 'clsx';
import toast from 'react-hot-toast';
import {
  BoardApiError,
  ConflictError,
  copyHistoryVersion,
  fetchHistoryDiff,
  readHistoryVersion,
  restoreHistory,
} from '../../utils/boardClient';
import {hydrateScene} from '../../utils/boardFiles';
import {
  buildOverlayItems,
  formatHM,
  historyErrorText,
  mockElementBounds,
  remainingFileRefs,
  restoreResultText,
  selectionBoxIds,
  selectionHitTest,
  sourceLabel,
} from '../../utils/boardHistory';
import type {OverlayKind} from '../../utils/boardHistory';
import {ensureScene, pathToTitle, titleToFileName, titleToPath} from '../../utils/boardScene';
import {newRequestId} from '../../utils/boardDraft';
import type {
  DiffElement,
  HistoryDiff,
  HistoryReadResult,
  RestoreResult,
} from '../../types/boardHistoryTypes';
import type {ExcalidrawApi} from '../../types/boardTypes';
import boardStyles from './styles.module.css';
import styles from './history.module.css';

const BoardCanvas = lazy(() => import('./BoardCanvas'));

type View = {scrollX: number; scrollY: number; zoom: number; offsetLeft: number; offsetTop: number};

function readView(api: ExcalidrawApi | null): View {
  if (!api) return {scrollX: 0, scrollY: 0, zoom: 1, offsetLeft: 0, offsetTop: 0};
  const a = api.getAppState() || {};
  const z = a.zoom as unknown;
  let zoom = 1;
  if (typeof z === 'number' && Number.isFinite(z)) zoom = z;
  else if (z && typeof z === 'object' && typeof (z as {value?: unknown}).value === 'number') {
    zoom = (z as {value: number}).value;
  }
  const num = (v: unknown, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return {
    scrollX: num(a.scrollX, 0),
    scrollY: num(a.scrollY, 0),
    zoom: zoom || 1,
    offsetLeft: num(a.offsetLeft, 0),
    offsetTop: num(a.offsetTop, 0),
  };
}

function toScenePoint(
  view: View,
  hostRect: DOMRect,
  clientX: number,
  clientY: number,
): {x: number; y: number} {
  const vx = clientX - hostRect.left - view.offsetLeft;
  const vy = clientY - hostRect.top - view.offsetTop;
  return {x: vx / view.zoom - view.scrollX, y: vy / view.zoom - view.scrollY};
}

function toViewRect(
  view: View,
  x: number,
  y: number,
  w: number,
  h: number,
): {left: number; top: number; width: number; height: number} {
  return {
    left: view.offsetLeft + (x + view.scrollX) * view.zoom,
    top: view.offsetTop + (y + view.scrollY) * view.zoom,
    width: Math.max(2, w * view.zoom),
    height: Math.max(2, h * view.zoom),
  };
}

type Props = {
  boardId: string;
  boardPath: string;
  boardTitle: string;
  rev: number;
  currentRev: number;
  currentContent: string;
  isMobile: boolean;
  initialSelectIds?: string[];
  initialCompare?: boolean;
  onExit: () => void;
  onBeforeRestore: () => Promise<{ok: boolean; baseRev: number}>;
  onRestored: (res: RestoreResult, sourceRev: number) => Promise<void>;
  onConflict: (latestRev: number) => void;
  onCopyDone: () => void;
  onHistoryChanged: () => void;
};

type CompareState = {
  on: boolean;
  loading: boolean;
  error: string | null;
  diff: HistoryDiff | null;
};

type DialogState =
  | {kind: 'full'; requestId: string; busy: boolean; error: string | null}
  | {kind: 'copy'; requestId: string; busy: boolean; error: string | null; title: string; path: string}
  | null;

export default function HistoryPreview({
  boardId,
  boardPath,
  boardTitle,
  rev,
  currentRev,
  currentContent,
  isMobile,
  initialSelectIds,
  initialCompare,
  onExit,
  onBeforeRestore,
  onRestored,
  onConflict,
  onCopyDone,
  onHistoryChanged,
}: Props): React.ReactNode {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{message: string; corrupt: boolean} | null>(null);
  const [meta, setMeta] = useState<HistoryReadResult | null>(null);
  const [content, setContent] = useState<string>('');
  const [missingFiles, setMissingFiles] = useState(0);
  const [canvasReady, setCanvasReady] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [conflictMode, setConflictMode] = useState<'skip' | 'copy'>('skip');
  const [selectionBusy, setSelectionBusy] = useState(false);
  const [selectionMessage, setSelectionMessage] = useState<string | null>(null);
  const [selectionRequestId, setSelectionRequestId] = useState<string>('');
  const [compare, setCompare] = useState<CompareState>({
    on: false,
    loading: false,
    error: null,
    diff: null,
  });
  const [legend, setLegend] = useState<Record<OverlayKind, boolean>>({
    added: true,
    removed: true,
    moved: true,
    modified: true,
  });
  const [compareMode, setCompareMode] = useState<'overlay' | 'side'>('overlay');
  const [diffIndex, setDiffIndex] = useState(0);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [staleNotice, setStaleNotice] = useState<string | null>(null);
  const [view, setView] = useState<View>({
    scrollX: 0,
    scrollY: 0,
    zoom: 1,
    offsetLeft: 0,
    offsetTop: 0,
  });
  const epochRef = useRef(0);
  const histApiRef = useRef<ExcalidrawApi | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const updateView = useCallback(() => {
    if (!hostRef.current) return;
    const next = readView(histApiRef.current);
    setView((prev) =>
      prev.scrollX === next.scrollX &&
      prev.scrollY === next.scrollY &&
      prev.zoom === next.zoom &&
      prev.offsetLeft === next.offsetLeft &&
      prev.offsetTop === next.offsetTop
        ? prev
        : next,
    );
  }, []);
  const leftApiRef = useRef<ExcalidrawApi | null>(null);
  const rightApiRef = useRef<ExcalidrawApi | null>(null);
  const syncLockRef = useRef(0);
  const leftReadyRef = useRef(false);
  const rightReadyRef = useRef(false);
  const [boxView, setBoxView] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const dragRef = useRef<{
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    moved: boolean;
    add: boolean;
  } | null>(null);
  const zoomedSelectionRef = useRef<string>('');
  const compareEpochRef = useRef(0);

  const elements = useMemo(() => {
    if (!content) return [] as Record<string, unknown>[];
    try {
      const doc = JSON.parse(content) as {elements?: unknown};
      return Array.isArray(doc.elements)
        ? (doc.elements as Record<string, unknown>[])
        : [];
    } catch {
      return [] as Record<string, unknown>[];
    }
  }, [content]);

  useEffect(() => {
    const epoch = ++epochRef.current;
    setLoading(true);
    setError(null);
    setContent('');
    setMeta(null);
    setMissingFiles(0);
    setCanvasReady(false);
    setSelectionMessage(null);
    setStaleNotice(null);
    setCompare({on: false, loading: false, error: null, diff: null});
    setDialog(null);
    zoomedSelectionRef.current = '';
    const preselected = initialSelectIds && initialSelectIds.length > 0 ? initialSelectIds : [];
    setSelected(preselected);
    setSelectionMode(preselected.length > 0);
    readHistoryVersion({boardId, rev, files: 'ref'})
      .then(async (res) => {
        if (epoch !== epochRef.current) return;
        let hydrated = ensureScene(res.content || '');
        try {
          hydrated = await hydrateScene(hydrated);
        } catch {
        }
        if (epoch !== epochRef.current) return;
        setMeta(res);
        setContent(hydrated);
        setMissingFiles(remainingFileRefs(hydrated));
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (epoch !== epochRef.current) return;
        const e = err as {code?: string; message?: string};
        setError({
          message: historyErrorText(err),
          corrupt: e?.code === 'history_corrupt',
        });
        setLoading(false);
      });
  }, [boardId, rev, initialSelectIds]);

  useEffect(() => {
    if (!initialCompare || loading || error) return;
    let cancelled = false;
    setCompare((prev) => (prev.on ? prev : {...prev, on: true, loading: true}));
    fetchHistoryDiff({boardId, fromRev: rev, toRev: currentRev})
      .then((diff) => {
        if (cancelled) return;
        setCompare({on: true, loading: false, error: null, diff});
        setCompareMode(diff.ids_mismatch || diff.full_redraw ? 'side' : 'overlay');
      })
      .catch((err) => {
        if (cancelled) return;
        setCompare({on: true, loading: false, error: historyErrorText(err), diff: null});
      });
    return () => {
      cancelled = true;
    };
  }, [initialCompare, loading, error, boardId, rev, currentRev]);

  useEffect(() => {
    if (loading || error || canvasReady || !content) return undefined;
    const timer = window.setTimeout(() => setCanvasReady(true), 12000);
    return () => window.clearTimeout(timer);
  }, [loading, error, canvasReady, content]);

  useEffect(() => {
    if (!newRequestId) return undefined;
    if (!selectionMode && !compare.on) {
      const id = window.setInterval(updateView, 250);
      return () => window.clearInterval(id);
    }
    const id = window.setInterval(updateView, 180);
    return () => window.clearInterval(id);
  }, [selectionMode, compare.on, loading, error, updateView]);

  useEffect(() => {
    setSelected((prev) => prev);
    setSelectionRequestId(newRequestId());
    setSelectionMessage(null);
  }, [selected.join('|'), conflictMode, boardId, rev]);

  useEffect(() => {
    if (!selectionMode || !canvasReady) return;
    const key = `${rev}:${selected.join(',')}`;
    if (zoomedSelectionRef.current === key) return;
    zoomedSelectionRef.current = key;
    const api = histApiRef.current;
    const host = hostRef.current;
    if (!api || !host) return;
    const chosen = selected
      .map((id) => elements.find((e) => e.id === id))
      .filter(Boolean) as Record<string, unknown>[];
    if (chosen.length === 0) return;
    const timer = window.setTimeout(() => {
      try {
        api.scrollToContent(chosen, {fitToContent: true, animate: false});
      } catch {
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [selectionMode, canvasReady, rev, selected.join('|')]);

  const loadDiff = useCallback(async (): Promise<void> => {
    const epoch = ++compareEpochRef.current;
    setCompare((prev) => ({...prev, on: true, loading: true, error: null}));
    try {
      const diff = await fetchHistoryDiff({boardId, fromRev: rev, toRev: currentRev});
      if (epoch !== compareEpochRef.current) return;
      setCompare({on: true, loading: false, error: null, diff});
      setCompareMode(diff.ids_mismatch || diff.full_redraw ? 'side' : 'overlay');
      setDiffIndex(0);
    } catch (err) {
      if (epoch !== compareEpochRef.current) return;
      setCompare({on: true, loading: false, error: historyErrorText(err), diff: null});
    }
  }, [boardId, rev, currentRev]);

  const toggleCompare = useCallback(() => {
    if (compare.on) {
      compareEpochRef.current += 1;
      setCompare({on: false, loading: false, error: null, diff: null});
      return;
    }
    setSelectionMode(false);
    void loadDiff();
  }, [compare.on, loadDiff]);

  const startSelection = useCallback(() => {
    if (isMobile) return;
    compareEpochRef.current += 1;
    setCompare({on: false, loading: false, error: null, diff: null});
    setSelectionMode((v) => !v);
    setSelectionMessage(null);
  }, [isMobile]);

  const overlayItems = useMemo(
    () => (compare.diff ? buildOverlayItems(compare.diff) : []),
    [compare.diff],
  );

  const targets = useMemo(() => {
    const out: {x: number; y: number; w: number; h: number; kind: OverlayKind; label: string}[] = [];
    for (const item of overlayItems) {
      out.push({
        x: item.kind === 'moved' ? item.toX ?? item.x : item.x,
        y: item.kind === 'moved' ? item.toY ?? item.y : item.y,
        w: item.w,
        h: item.h,
        kind: item.kind,
        label: item.label,
      });
    }
    return out;
  }, [overlayItems]);

  const focusTarget = useCallback(
    (index: number) => {
      const api = histApiRef.current;
      const host = hostRef.current;
      if (!api || !host || targets.length === 0) return;
      const t = targets[((index % targets.length) + targets.length) % targets.length];
      const currentView = readView(api);
      const zoom = currentView.zoom;
      const cx = t.x + t.w / 2;
      const cy = t.y + t.h / 2;
      const scrollX = host.clientWidth / (2 * zoom) - cx;
      const scrollY = host.clientHeight / (2 * zoom) - cy;
      try {
        api.updateScene({appState: {scrollX, scrollY}});
      } catch {
      }
      setView(readView(api));
      setDiffIndex(((index % targets.length) + targets.length) % targets.length);
    },
    [targets],
  );

  const fitAll = useCallback(() => {
    try {
      histApiRef.current?.scrollToContent(undefined, {fitToContent: true, animate: false});
    } catch {
    }
  }, []);

  const onSelectionPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!selectionMode || isMobile) return;
      const host = hostRef.current;
      if (!host) return;
      const rect = host.getBoundingClientRect();
      const currentView = readView(histApiRef.current);
      const p = toScenePoint(currentView, rect, e.clientX, e.clientY);
      dragRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX: p.x,
        startY: p.y,
        moved: false,
        add: e.shiftKey,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      setBoxView({
        left: e.clientX - rect.left,
        top: e.clientY - rect.top,
        width: 0,
        height: 0,
      });
      setView(currentView);
      setSelectionRequestId(newRequestId());
      setSelectionMessage(null);
    },
    [selectionMode, isMobile],
  );

  const onSelectionPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      const host = hostRef.current;
      if (!drag || !host) return;
      const rect = host.getBoundingClientRect();
      const dx = e.clientX - drag.startClientX;
      const dy = e.clientY - drag.startClientY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
      setBoxView({
        left: Math.min(drag.startClientX, e.clientX) - rect.left,
        top: Math.min(drag.startClientY, e.clientY) - rect.top,
        width: Math.abs(dx),
        height: Math.abs(dy),
      });
    },
    [],
  );

  const onSelectionPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      const host = hostRef.current;
      dragRef.current = null;
      setBoxView(null);
      if (!drag || !host) return;
      const rect = host.getBoundingClientRect();
      const currentView = readView(histApiRef.current);
      if (!drag.moved) {
        const p = toScenePoint(currentView, rect, e.clientX, e.clientY);
        const hit = selectionHitTest(elements, p.x, p.y, 8 / currentView.zoom);
        if (!hit) {
          if (!drag.add) setSelected([]);
          return;
        }
        setSelected((prev) => {
          if (drag.add) {
            return prev.includes(hit) ? prev.filter((id) => id !== hit) : [...prev, hit];
          }
          return prev.length === 1 && prev[0] === hit ? [] : [hit];
        });
        return;
      }
      const p2 = toScenePoint(currentView, rect, e.clientX, e.clientY);
      const ids = selectionBoxIds(elements, {
        x1: drag.startX,
        y1: drag.startY,
        x2: p2.x,
        y2: p2.y,
      });
      setSelected((prev) => {
        if (!drag.add) return ids;
        const set = new Set(prev);
        for (const id of ids) set.add(id);
        return Array.from(set);
      });
    },
    [elements],
  );

  const selectedViews = useMemo(() => {
    return selected
      .map((id) => elements.find((e) => e.id === id))
      .filter(Boolean)
      .map((el) => mockElementBounds(el as Record<string, unknown>))
      .filter(Boolean) as {x: number; y: number; w: number; h: number}[];
  }, [selected, elements]);

  const syncSideViewport = useCallback((from: 'left' | 'right', appState: Record<string, unknown>) => {
    const now = Date.now();
    if (now - syncLockRef.current < 80) return;
    const target = from === 'left' ? rightApiRef.current : leftApiRef.current;
    if (!target) return;
    const current = readView(target);
    const nextX = typeof appState.scrollX === 'number' ? appState.scrollX : current.scrollX;
    const nextY = typeof appState.scrollY === 'number' ? appState.scrollY : current.scrollY;
    const rawZoom = appState.zoom as unknown;
    const nextZoom =
      typeof rawZoom === 'number'
        ? rawZoom
        : rawZoom && typeof rawZoom === 'object' && typeof (rawZoom as {value?: unknown}).value === 'number'
          ? (rawZoom as {value: number}).value
          : current.zoom;
    if (
      Math.abs(nextX - current.scrollX) < 0.5 &&
      Math.abs(nextY - current.scrollY) < 0.5 &&
      Math.abs(nextZoom - current.zoom) < 0.001
    ) {
      return;
    }
    syncLockRef.current = now;
    const patch: Record<string, unknown> = {scrollX: nextX, scrollY: nextY, zoom: {value: nextZoom}};
    try {
      target.updateScene({appState: patch});
    } catch {
    }
  }, []);

  const syncSideFromLeft = useCallback(() => {
    if (!leftApiRef.current || !rightApiRef.current) return;
    const v = readView(leftApiRef.current);
    try {
      rightApiRef.current.updateScene({
        appState: {scrollX: v.scrollX, scrollY: v.scrollY},
      });
    } catch {
    }
  }, []);

  const runRestoreFull = useCallback(async () => {
    if (isMobile || !dialog || dialog.kind !== 'full') return;
    const requestId = dialog.requestId;
    setDialog({...dialog, busy: true, error: null});
    try {
      const prep = await onBeforeRestore();
      if (!prep.ok) {
        setDialog({...dialog, busy: false, error: '当前白板还有未保存内容，保存失败，已取消恢复'});
        return;
      }
      const res = await restoreHistory({
        boardId,
        baseRev: prep.baseRev,
        sourceRev: rev,
        requestId,
        mode: 'full',
        history: {source: 'manual', client: 'web'},
      });
      setDialog(null);
      if (res.unchanged) {
        toast('当前内容与所选版本一致，无需恢复');
        return;
      }
      toast.success(restoreResultText(res));
      onHistoryChanged();
      await onRestored(res, rev);
    } catch (err) {
      if (err instanceof ConflictError) {
        setDialog(null);
        setStaleNotice(`白板已有更新版本（最新 V${err.rev}），请返回当前重新比较后再恢复`);
        onConflict(err.rev);
        return;
      }
      setDialog({...dialog, busy: false, error: historyErrorText(err)});
    }
  }, [boardId, dialog, isMobile, onBeforeRestore, onConflict, onHistoryChanged, onRestored, rev]);

  const runRestoreSelected = useCallback(async () => {
    if (isMobile) return;
    if (selected.length === 0) {
      toast.error('请先在历史画布上点选或框选要恢复的元素');
      return;
    }
    setSelectionBusy(true);
    setSelectionMessage(null);
    const requestId = selectionRequestId || newRequestId();
    try {
      const prep = await onBeforeRestore();
      if (!prep.ok) {
        setSelectionMessage('当前白板还有未保存内容，保存失败，已取消恢复');
        return;
      }
      const res = await restoreHistory({
        boardId,
        baseRev: prep.baseRev,
        sourceRev: rev,
        requestId,
        mode: 'selected',
        elementIds: selected,
        conflict: conflictMode,
        history: {source: 'manual', client: 'web'},
      });
      if (res.unchanged) {
        const msg = restoreResultText(res);
        setSelectionMessage(msg);
        toast('所选内容已在当前白板中，无需重复恢复');
        return;
      }
      const warnings = (res.warnings || []).join('；');
      const text = [restoreResultText(res), warnings].filter(Boolean).join('；');
      if (res.skipped && res.skipped > 0) {
        setSelectionMessage(text);
        toast(text);
      } else {
        toast.success(text);
      }
      onHistoryChanged();
      await onRestored(res, rev);
    } catch (err) {
      if (err instanceof ConflictError) {
        setSelectionMessage(`白板已有更新版本（最新 V${err.rev}），请返回当前重新比较后再恢复`);
        setSelectionRequestId(newRequestId());
        onConflict(err.rev);
        return;
      }
      setSelectionMessage(historyErrorText(err));
    } finally {
      setSelectionBusy(false);
    }
  }, [
    boardId,
    conflictMode,
    isMobile,
    onBeforeRestore,
    onConflict,
    onHistoryChanged,
    onRestored,
    rev,
    selected,
    selectionRequestId,
  ]);

  const submitCopy = useCallback(async () => {
    if (!dialog || dialog.kind !== 'copy' || isMobile) return;
    const title = dialog.title.trim();
    const name = titleToFileName(title.replace(/\.excalidraw$/i, ''));
    const path = dialog.path.trim() || titleToPath(name);
    if (!title || !path) {
      setDialog({...dialog, error: '请填写新白板名称'});
      return;
    }
    if (path === boardPath) {
      setDialog({...dialog, error: '新白板不能与当前白板同名，请换一个名称'});
      return;
    }
    setDialog({...dialog, busy: true, error: null, path});
    try {
      await copyHistoryVersion({
        boardId,
        sourceRev: rev,
        title: name,
        path,
        requestId: dialog.requestId,
        history: {source: 'manual', client: 'web'},
      });
      setDialog(null);
      toast.success(`已另存为新白板「${name}」`);
      onCopyDone();
      onHistoryChanged();
    } catch (err) {
      if (err instanceof BoardApiError && err.status === 409) {
        setDialog({...dialog, busy: false, error: '同名白板已存在，请换一个名称', requestId: newRequestId()});
      } else {
        setDialog({...dialog, busy: false, error: historyErrorText(err)});
      }
    }
  }, [boardId, boardPath, dialog, isMobile, onCopyDone, onHistoryChanged, rev]);

  const timeText = meta ? formatHM(meta.created_at) : '';
  const dateText = meta ? meta.created_at.slice(0, 10) : '';
  const sourceText = meta ? sourceLabel(meta.source, meta.client) : '';
  const isCurrent = rev === currentRev;
  const elementCount = elements.filter((e) => e.isDeleted !== true).length;
  const fullRequestRef = useRef('');

  useEffect(() => {
    if (!dialog || dialog.kind !== 'full') fullRequestRef.current = '';
  }, [dialog]);

  if (loading) {
    return (
      <div className={styles.previewLayer}>
        <div className={styles.previewBar}>
          <button type="button" className={styles.backBtn} onClick={onExit}>
            ← 返回当前
          </button>
          <span className={styles.previewTitle}>正在加载 V{rev}…</span>
        </div>
        <div className={styles.previewLoading}>
          <span className={styles.spinner} aria-hidden="true" />
          <p>正在读取历史版本…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.previewLayer}>
        <div className={styles.previewBar}>
          <button type="button" className={styles.backBtn} onClick={onExit}>
            ← 返回当前
          </button>
          <span className={styles.previewTitle}>V{rev} 无法读取</span>
        </div>
        <div className={styles.previewError}>
          <p className={styles.previewErrorTitle}>
            {error.corrupt ? '这个历史版本的数据损坏了' : '历史版本加载失败'}
          </p>
          <p>{error.message}</p>
          <p className={styles.previewErrorHint}>
            当前白板和已保存内容不受影响。可以返回当前继续编辑，或稍后重试。
          </p>
          <div className={styles.previewErrorActions}>
            <button
              type="button"
              className={styles.retryBtn}
              onClick={() => {
                const epoch = ++epochRef.current;
                setLoading(true);
                setError(null);
                readHistoryVersion({boardId, rev, files: 'ref'})
                  .then(async (res) => {
                    if (epoch !== epochRef.current) return;
                    let hydrated = ensureScene(res.content || '');
                    try {
                      hydrated = await hydrateScene(hydrated);
                    } catch {
                    }
                    if (epoch !== epochRef.current) return;
                    setMeta(res);
                    setContent(hydrated);
                    setMissingFiles(remainingFileRefs(hydrated));
                    setLoading(false);
                  })
                  .catch((err2) => {
                    if (epoch !== epochRef.current) return;
                    const e2 = err2 as {code?: string};
                    setError({message: historyErrorText(err2), corrupt: e2?.code === 'history_corrupt'});
                    setLoading(false);
                  });
              }}>
              重试
            </button>
            <button type="button" className={styles.backBtn} onClick={onExit}>
              返回当前
            </button>
          </div>
        </div>
      </div>
    );
  }

  const diff = compare.diff;
  const showSide = compareMode === 'side' || !!diff?.ids_mismatch || !!diff?.full_redraw;
  const sideLeft = diff?.from_rev ?? rev;

  return (
    <div className={styles.previewLayer}>
      <div className={styles.previewBar}>
        <button type="button" className={styles.backBtn} onClick={onExit}>
          ← 返回当前
        </button>
        <div className={styles.previewInfo}>
          <span className={styles.previewTitle}>
            正在查看 {dateText} {timeText} 的版本
            <span className={styles.revBadge}>V{rev}</span>
            {isCurrent ? <span className={styles.currentTag}>当前</span> : null}
          </span>
          <span className={styles.previewMeta}>
            {sourceText}
            {meta?.message ? ` · ${meta.message}` : ''}
            {meta?.restore_from ? ` · 恢复自 V${meta.restore_from}` : ''}
          </span>
        </div>
        <div className={styles.previewActions}>
          <button
            type="button"
            className={clsx(styles.actionBtn, compare.on && styles.actionBtnActive)}
            onClick={toggleCompare}>
            {compare.on ? '退出比较' : '与当前比较'}
          </button>
          {!isMobile ? (
            <>
              <button
                type="button"
                className={clsx(styles.actionBtn, selectionMode && styles.actionBtnActive)}
                onClick={startSelection}>
                {selectionMode ? '退出选择' : '恢复所选'}
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => {
                  if (isCurrent) {
                    toast('当前内容就是最新版本，无需恢复');
                    return;
                  }
                  const requestId = fullRequestRef.current || newRequestId();
                  fullRequestRef.current = requestId;
                  setDialog({kind: 'full', requestId, busy: false, error: null});
                }}>
                恢复整个版本
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => {
                  const title = `${boardTitle || pathToTitle(boardPath)} · V${rev} 副本`;
                  setDialog({
                    kind: 'copy',
                    requestId: newRequestId(),
                    busy: false,
                    error: null,
                    title,
                    path: titleToPath(titleToFileName(title)),
                  });
                }}>
                另存为新白板
              </button>
            </>
          ) : (
            <span className={styles.mobileTag}>只读查看</span>
          )}
        </div>
      </div>

      {missingFiles > 0 ? (
        <div className={styles.previewBanner}>
          部分历史图片缺失或无法加载（剩余 {missingFiles} 处图片引用），其他内容仍可正常查看
        </div>
      ) : null}
      {staleNotice ? (
        <div className={styles.previewBannerWarn}>
          {staleNotice}
          <button type="button" className={styles.linkBtn} onClick={onExit}>
            返回当前
          </button>
        </div>
      ) : null}

      {selectionMode && !isMobile ? (
        <div className={styles.selectionBar}>
          <span className={styles.selectionInfo}>
            在画布上点击或拖拽框选要恢复的元素（不会改动历史画布）
            {selected.length > 0 ? ` · 已选 ${selected.length} 个` : ''}
          </span>
          <label className={styles.conflictToggle}>
            <input
              type="checkbox"
              checked={conflictMode === 'copy'}
              onChange={(e) => setConflictMode(e.target.checked ? 'copy' : 'skip')}
            />
            当前已有改动时作为副本恢复
          </label>
          <button
            type="button"
            className={styles.miniBtn}
            onClick={() => {
              const ids = elements
                .filter((e) => e.isDeleted !== true && e.type !== 'selection' && e.type !== 'frame')
                .map((e) => (typeof e.id === 'string' ? e.id : ''))
                .filter(Boolean);
              setSelected(ids);
            }}>
            全选
          </button>
          <button
            type="button"
            className={styles.miniBtn}
            disabled={selected.length === 0}
            onClick={() => setSelected([])}>
            清空
          </button>
          <button
            type="button"
            className={styles.confirmBtn}
            disabled={selected.length === 0 || selectionBusy}
            onClick={() => void runRestoreSelected()}>
            {selectionBusy ? '恢复中…' : `恢复所选 ${selected.length}`}
          </button>
        </div>
      ) : null}
      {selectionMessage ? (
        <div className={styles.previewBannerInfo}>{selectionMessage}</div>
      ) : null}

      {compare.on ? (
        <div className={styles.compareBar}>
          {compare.loading ? (
            <span>正在计算差异…</span>
          ) : compare.error ? (
            <span className={styles.inlineError}>
              {compare.error}
              <button type="button" className={styles.linkBtn} onClick={() => void loadDiff()}>
                重试
              </button>
            </span>
          ) : diff ? (
            <>
              <span className={styles.compareSummary}>
                对比 V{sideLeft} → 当前 V{currentRev}
                {diff.full_redraw || diff.ids_mismatch ? ' · 整板重绘，默认左右并排' : ''}
              </span>
              {!diff.full_redraw && !diff.ids_mismatch ? (
                <div className={styles.compareModes}>
                  <button
                    type="button"
                    className={clsx(styles.miniBtn, !showSide && styles.miniBtnActive)}
                    onClick={() => setCompareMode('overlay')}>
                    叠加对比
                  </button>
                  <button
                    type="button"
                    className={clsx(styles.miniBtn, showSide && styles.miniBtnActive)}
                    onClick={() => setCompareMode('side')}>
                    左右并排
                  </button>
                </div>
              ) : null}
              {!showSide ? (
                <>
                  <div className={styles.legend}>
                    {(
                      [
                        ['added', '+ 新增', diff.added.length],
                        ['removed', '− 删除', diff.removed.length],
                        ['moved', '↗ 移动', diff.moved.length],
                        ['modified', '✎ 修改', diff.modified.length],
                      ] as [OverlayKind, string, number][]
                    ).map(([kind, label, count]) => (
                      <button
                        key={kind}
                        type="button"
                        className={clsx(
                          styles.legendItem,
                          styles[`legend_${kind}`],
                          !legend[kind] && styles.legendOff,
                        )}
                        aria-pressed={legend[kind]}
                        onClick={() => setLegend((prev) => ({...prev, [kind]: !prev[kind]}))}>
                        {label} {count}
                      </button>
                    ))}
                  </div>
                  <div className={styles.compareNav}>
                    <button
                      type="button"
                      className={styles.miniBtn}
                      disabled={targets.length === 0}
                      onClick={() => focusTarget(diffIndex - 1)}>
                      上一处
                    </button>
                    <button
                      type="button"
                      className={styles.miniBtn}
                      disabled={targets.length === 0}
                      onClick={() => focusTarget(diffIndex + 1)}>
                      下一处
                    </button>
                    <button type="button" className={styles.miniBtn} onClick={fitAll}>
                      查看全图
                    </button>
                    {targets.length > 0 ? (
                      <span className={styles.comparePos}>
                        {diffIndex + 1}/{targets.length}
                      </span>
                    ) : null}
                  </div>
                </>
              ) : (
                <span className={styles.compareSummary}>两侧同步平移和缩放</span>
              )}
            </>
          ) : null}
        </div>
      ) : null}

      <div
        ref={hostRef}
        className={clsx(styles.previewStage, showSide && compare.on && styles.previewStageSide)}>
        {showSide && compare.on && diff ? (
          <>
            <div className={styles.sidePane}>
              <div className={styles.sideLabel}>
                历史 V{sideLeft} · {meta ? `${dateText} ${timeText}` : ''}
              </div>
              <div className={styles.sideCanvas}>
                <Suspense fallback={null}>
                  <BoardCanvas
                    key={`cmp-left-${boardId}-${rev}`}
                    path={`history-${boardId}-${rev}`}
                    content={content}
                    readOnly
                    onChange={() => {}}
                    onReady={(api) => {
                      leftApiRef.current = api;
                      leftReadyRef.current = true;
                      if (rightReadyRef.current) syncSideFromLeft();
                    }}
                    onViewport={(a) => syncSideViewport('left', a)}
                  />
                </Suspense>
              </div>
            </div>
            <div className={styles.sidePane}>
              <div className={styles.sideLabel}>当前 V{currentRev}</div>
              <div className={styles.sideCanvas}>
                <Suspense fallback={null}>
                  <BoardCanvas
                    key={`cmp-right-${boardId}-${currentRev}`}
                    path={`history-${boardId}-current-${currentRev}`}
                    content={currentContent}
                    readOnly
                    onChange={() => {}}
                    onReady={(api) => {
                      rightApiRef.current = api;
                      rightReadyRef.current = true;
                      if (leftReadyRef.current) syncSideFromLeft();
                    }}
                    onViewport={(a) => syncSideViewport('right', a)}
                  />
                </Suspense>
              </div>
            </div>
          </>
        ) : (
          <div className={styles.previewCanvasHost}>
            <Suspense fallback={null}>
              <BoardCanvas
                key={`history-${boardId}-${rev}`}
                path={`history-${boardId}-${rev}`}
                content={content}
                readOnly
                onChange={() => {}}
                onReady={(api) => {
                  histApiRef.current = api;
                  setCanvasReady(true);
                }}
                onLoaded={() => setCanvasReady(true)}
                onViewport={updateView}
              />
            </Suspense>

            {compare.on && diff && !showSide ? (
              <svg className={styles.overlaySvg} aria-hidden="true">
                {overlayItems.map((item) => {
                  if (!legend[item.kind]) return null;
                  const r = toViewRect(view, item.x, item.y, item.w, item.h);
                  if (item.kind === 'moved') {
                    const nr = toViewRect(view, item.toX ?? item.x, item.toY ?? item.y, item.w, item.h);
                    return (
                      <g key={`${item.kind}-${item.id}`} className={styles.overlayMoved}>
                        <rect
                          x={r.left}
                          y={r.top}
                          width={r.width}
                          height={r.height}
                          fill="rgba(37,99,235,0.08)"
                          stroke="#2563eb"
                          strokeWidth="1.5"
                          strokeDasharray="6 4"
                        />
                        <line
                          x1={r.left + r.width / 2}
                          y1={r.top + r.height / 2}
                          x2={nr.left + nr.width / 2}
                          y2={nr.top + nr.height / 2}
                          stroke="#2563eb"
                          strokeWidth="1.5"
                        />
                        <circle
                          cx={nr.left + nr.width / 2}
                          cy={nr.top + nr.height / 2}
                          r="4"
                          fill="#2563eb"
                        />
                        <text x={r.left} y={r.top - 4} fontSize="11" fill="#2563eb">
                          ↗ 移动
                        </text>
                      </g>
                    );
                  }
                  const stroke =
                    item.kind === 'added'
                      ? '#16a34a'
                      : item.kind === 'removed'
                        ? '#dc2626'
                        : '#f59e0b';
                  const fill =
                    item.kind === 'added'
                      ? 'rgba(22,163,74,0.10)'
                      : item.kind === 'removed'
                        ? 'rgba(220,38,38,0.12)'
                        : 'rgba(245,158,11,0.08)';
                  const mark =
                    item.kind === 'added' ? '+' : item.kind === 'removed' ? '−' : '✎';
                  return (
                    <g key={`${item.kind}-${item.id}`}>
                      <rect
                        x={r.left}
                        y={r.top}
                        width={r.width}
                        height={r.height}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth="1.8"
                        strokeDasharray={item.kind === 'removed' ? '6 4' : undefined}
                      />
                      <text x={r.left} y={r.top - 4} fontSize="11" fill={stroke}>
                        {mark} {item.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            ) : null}

            {!compare.on || showSide ? (
              <div className={styles.selectionHighlightLayer} aria-hidden="true">
                {selectedViews.map((b, i) => {
                  const r = toViewRect(view, b.x, b.y, b.w, b.h);
                  return (
                    <div
                      key={i}
                      className={styles.selectedBox}
                      style={{
                        left: r.left,
                        top: r.top,
                        width: r.width,
                        height: r.height,
                      }}
                    />
                  );
                })}
              </div>
            ) : null}

            {selectionMode && !isMobile ? (
              <div
                className={styles.selectionLayer}
                onPointerDown={onSelectionPointerDown}
                onPointerMove={onSelectionPointerMove}
                onPointerUp={onSelectionPointerUp}
                onPointerCancel={() => {
                  dragRef.current = null;
                  setBoxView(null);
                }}>
                {boxView ? (
                  <div
                    className={styles.selectionMarquee}
                    style={{
                      left: boxView.left,
                      top: boxView.top,
                      width: boxView.width,
                      height: boxView.height,
                    }}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        )}
        {!compare.on && isCurrent ? (
          <div className={styles.currentBanner}>这是当前最新版本</div>
        ) : null}
      </div>

      {dialog?.kind === 'full' ? (
        <div className={styles.dialogBackdrop} role="dialog" aria-modal="true" aria-label="恢复整个版本">
          <div className={styles.dialogCard}>
            <h3 className={styles.dialogTitle}>恢复整个版本？</h3>
            <p className={styles.dialogText}>
              将把整块白板恢复到 V{rev}（{dateText} {timeText}），当前是 V{currentRev}。
            </p>
            <p className={styles.dialogText}>
              该版本包含 {elementCount} 个元素；恢复会生成一个新版本，当前 V{currentRev} 及之前的历史仍然保留，可再次恢复。
            </p>
            <p className={styles.dialogHint}>
              当前板名、路径、分组、置顶和身份保持不变；恢复前会先提交本板尚未保存的内容。
            </p>
            {dialog.error ? <p className={styles.dialogError}>{dialog.error}</p> : null}
            <div className={styles.dialogActions}>
              <button
                type="button"
                className={styles.miniBtn}
                disabled={dialog.busy}
                onClick={() => setDialog(null)}>
                取消
              </button>
              <button
                type="button"
                className={styles.confirmBtn}
                disabled={dialog.busy}
                onClick={() => void runRestoreFull()}>
                {dialog.busy ? '恢复中…' : '确认恢复'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {dialog?.kind === 'copy' ? (
        <div className={styles.dialogBackdrop} role="dialog" aria-modal="true" aria-label="另存为新白板">
          <div className={styles.dialogCard}>
            <h3 className={styles.dialogTitle}>另存为新白板</h3>
            <p className={styles.dialogText}>
              以 V{rev} 的内容创建一个独立的新白板，不会改动当前白板。
            </p>
            <label className={styles.fieldLabel} htmlFor="history-copy-title">
              新白板名称
            </label>
            <input
              id="history-copy-title"
              className={styles.nameInput}
              value={dialog.title}
              autoFocus
              onChange={(e) => {
                const title = e.target.value;
                setDialog({
                  ...dialog,
                  title,
                  path: titleToPath(titleToFileName(title)),
                  requestId: newRequestId(),
                  error: null,
                });
              }}
            />
            <label className={styles.fieldLabel} htmlFor="history-copy-path">
              保存路径
            </label>
            <input
              id="history-copy-path"
              className={styles.nameInput}
              value={dialog.path}
              onChange={(e) =>
                setDialog({...dialog, path: e.target.value, requestId: newRequestId(), error: null})
              }
            />
            {dialog.error ? <p className={styles.dialogError}>{dialog.error}</p> : null}
            <div className={styles.dialogActions}>
              <button
                type="button"
                className={styles.miniBtn}
                disabled={dialog.busy}
                onClick={() => setDialog(null)}>
                取消
              </button>
              <button
                type="button"
                className={styles.confirmBtn}
                disabled={dialog.busy || !dialog.title.trim()}
                onClick={() => void submitCopy()}>
                {dialog.busy ? '创建中…' : '另存为新白板'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
