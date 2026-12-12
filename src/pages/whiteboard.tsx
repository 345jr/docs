import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {useLocation} from '@docusaurus/router';
import Layout from '@theme/Layout';
import BrowserOnly from '@docusaurus/BrowserOnly';
import {Dialog} from '@base-ui/react/dialog';
import toast, {Toaster} from 'react-hot-toast';
import LoginForm from '../components/LoginForm';
import BoardList from '../components/board/BoardList';
import SaveIndicator from '../components/board/SaveIndicator';
import CanvasLoading from '../components/board/CanvasLoading';
import {
  ConflictError,
  UNAUTHORIZED_EVENT,
  createBoard,
  deleteBoard,
  fetchBoards,
  getToken,
  readBoard,
  renameBoard,
  saveBoardKeepalive,
  saveBoardLayout,
  saveBoardPatch,
  saveBoardScene,
  unlock,
} from '../utils/boardClient';
import {
  externalizeFiles,
  externalizeFilesCached,
  hydrateScene,
  prefetchFiles,
} from '../utils/boardFiles';
import type {SceneFiles} from '../utils/boardFiles';
import {
  buildPatch,
  createBaseline,
  isIndexSorted,
  parseScene,
  patchIsWorthwhile,
} from '../utils/boardPatch';
import type {Scene, SceneBaseline} from '../utils/boardPatch';
import {
  MAX_BOARD_BYTES,
  byteSize,
  emptyScene,
  ensureScene,
  formatBytes,
  pathToTitle,
  readTitle,
  titleToPath,
} from '../utils/boardScene';
import {
  DEFAULT_FEATURED_GROUP,
  applyLayoutToBoards,
  groupOf,
  ungroupedInsertIndex,
} from '../utils/boardLayout';
import type {
  BoardGroup,
  BoardLayout,
  BoardSummary,
  CanvasChange,
  ExcalidrawApi,
  SaveStatus,
} from '../types/boardTypes';
import boardStyles from '../components/board/styles.module.css';
import styles from './whiteboard.module.css';

const BoardCanvas = lazy(() => import('../components/board/BoardCanvas'));

const SAVE_DEBOUNCE_MS = 1200;

const MIN_LOADING_MS = 320;

const SAVED_HINT_MS = 4000;

const CANVAS_TIMEOUT_MS = 25000;

type Current = {
  path: string;
  title: string;
  rev: number;
  content: string;
};

function errMsg(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e && typeof e.message === 'string') {
    return e.message;
  }
  return String(e);
}

function baselineOf(content: string): SceneBaseline | null {
  const scene = parseScene(content);
  return scene ? createBaseline(scene) : null;
}

type NameDialogProps = {
  open: boolean;
  mode: 'create' | 'rename';
  initialTitle: string;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (title: string) => void;
};

function NameDialog({
  open,
  mode,
  initialTitle,
  busy,
  onCancel,
  onSubmit,
}: NameDialogProps): React.ReactNode {
  const [title, setTitle] = useState(initialTitle);

  useEffect(() => {
    if (open) setTitle(initialTitle);
  }, [open, initialTitle]);

  const trimmed = title.trim();
  const submit = () => {
    if (trimmed && !busy) onSubmit(trimmed);
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next) onCancel();
      }}>
      <Dialog.Portal>
        <Dialog.Backdrop className={boardStyles.modalBackdrop} />
        <Dialog.Popup
          className={boardStyles.modal}
          aria-label={mode === 'create' ? '新建白板' : '重命名白板'}>
          <div className={boardStyles.modalHeader}>
            <Dialog.Title className={boardStyles.modalTitle} render={<h3 />}>
              {mode === 'create' ? '新建白板' : '重命名白板'}
            </Dialog.Title>
            <Dialog.Close className={boardStyles.modalClose} title="关闭（Esc）">
              ×
            </Dialog.Close>
          </div>

          <div className={boardStyles.modalBody}>
            <label className={boardStyles.fieldLabel} htmlFor="board-name-input">
              名称
            </label>
            <input
              id="board-name-input"
              className={boardStyles.fieldInput}
              value={title}
              autoFocus
              placeholder="例如：架构草图"
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submit();
              }}
            />
          </div>

          <div className={boardStyles.modalFooter}>
            <Dialog.Close className={boardStyles.btn}>取消</Dialog.Close>
            <button
              type="button"
              className={`${boardStyles.btn} ${boardStyles.btnPrimary}`}
              disabled={!trimmed || busy}
              onClick={submit}>
              {busy ? '处理中…' : mode === 'create' ? '创建' : '保存'}
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export default function WhiteboardPage(): React.ReactNode {
  const location = useLocation();

  const [mounted, setMounted] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [boards, setBoards] = useState<BoardSummary[] | null>(null);
  const [groups, setGroups] = useState<BoardGroup[]>([DEFAULT_FEATURED_GROUP]);
  const [loadingList, setLoadingList] = useState(false);
  const [current, setCurrent] = useState<Current | null>(null);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [dialog, setDialog] = useState<
    {mode: 'create'} | {mode: 'rename'; board: BoardSummary} | null
  >(null);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [canvasLoaded, setCanvasLoaded] = useState(false);
  const [canvasError, setCanvasError] = useState<string | null>(null);

  const reportCanvasError = useCallback((message: string) => {
    setCanvasError(message);
  }, []);

  const lastDialogRef = useRef<
    {mode: 'create'} | {mode: 'rename'; board: BoardSummary} | null
  >(null);
  if (dialog) lastDialogRef.current = dialog;
  const shownDialog = dialog ?? lastDialogRef.current;

  const pendingRef = useRef<{change: CanvasChange; title: string} | null>(null);
  const timerRef = useRef<number | null>(null);
  const currentRef = useRef<Current | null>(null);
  const baselineRef = useRef<SceneBaseline | null>(null);
  const apiRef = useRef<ExcalidrawApi | null>(null);
  const savedHintRef = useRef<number | null>(null);
  const loadingRef = useRef<string | null>(null);

  currentRef.current = current;

  const replacePath = useCallback((target: string) => {
    if (window.location.pathname === target) return;
    window.history.replaceState(window.history.state, '', target);
  }, []);

  const slug = useMemo(() => {
    const raw = location.pathname.replace(/^\/whiteboard\/?/, '');
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }, [location.pathname]);

  const [currentSlug, setCurrentSlug] = useState('');
  useEffect(() => {
    setCurrentSlug(slug);
  }, [slug]);

  useEffect(() => {
    setMounted(true);
    setToken(getToken());
    if (window.matchMedia('(max-width: 996px)').matches) setCollapsed(true);
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      setToken(null);
      setBoards(null);
      setCurrent(null);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  const reloadList = useCallback(async () => {
    setLoadingList(true);
    try {
      const {boards: list, groups: groupList} = await fetchBoards();
      setBoards(list);
      setGroups(groupList);
    } catch (err) {
      if (getToken()) toast.error(errMsg(err));
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    void reloadList();
  }, [token, reloadList]);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const flush = useCallback(
    async (opts: {force?: boolean} = {}): Promise<boolean> => {
      clearTimer();
      const pending = pendingRef.current;
      const cur = currentRef.current;
      if (!pending || !cur) return true;

      let scene: Scene;
      try {
        scene = pending.change.serialize();
      } catch (err) {
        setStatus('error');
        toast.error(`保存失败：${errMsg(err)}`);
        return false;
      }

      try {
        scene.files = await externalizeFiles(scene.files ?? {});
      } catch {
      }

      const fullBytes = byteSize(JSON.stringify(scene));
      if (fullBytes > MAX_BOARD_BYTES) {
        pendingRef.current = null;
        setStatus('error');
        toast.error(`白板内容 ${formatBytes(fullBytes)} 超过 ${formatBytes(MAX_BOARD_BYTES)} 上限，未保存`);
        return false;
      }

      const baseline = baselineRef.current;
      const patch = baseline ? buildPatch(scene, baseline) : null;
      if (baseline && !patch && !opts.force) {
        if (pendingRef.current === pending) pendingRef.current = null;
        setStatus(pendingRef.current ? 'dirty' : 'idle');
        return true;
      }

      const usePatch =
        !!patch &&
        !opts.force &&
        isIndexSorted(scene.elements) &&
        patchIsWorthwhile(patch, fullBytes);

      setStatus('saving');
      try {
        const res = usePatch
          ? await saveBoardPatch({
              path: cur.path,
              title: pending.title,
              baseRev: cur.rev,
              patch: patch as NonNullable<typeof patch>,
            })
          : await saveBoardScene({
              path: cur.path,
              title: pending.title,
              baseRev: opts.force ? -1 : cur.rev,
              scene,
            });
        baselineRef.current = createBaseline(scene);
        if (pendingRef.current === pending) pendingRef.current = null;
        setCurrent((c) => (c && c.path === cur.path ? {...c, rev: res.rev} : c));
        setStatus(pendingRef.current ? 'dirty' : 'saved');
        setSavedAt(Date.now());
        if (savedHintRef.current !== null) window.clearTimeout(savedHintRef.current);
        savedHintRef.current = window.setTimeout(() => {
          setStatus((s) => (s === 'saved' ? 'idle' : s));
          savedHintRef.current = null;
        }, SAVED_HINT_MS);
        if (!res.unchanged) {
          setBoards((list) => {
            if (!list) return list;
            const hit = list.find((b) => b.path === cur.path);
            if (!hit) return list;
            const next = {...hit, size: res.size, updated_at: res.updated_at};
            if (groupOf(hit)) {
              return list.map((b) => (b.path === cur.path ? next : b));
            }
            const rest = list.filter((b) => b.path !== cur.path);
            const pos = ungroupedInsertIndex(rest);
            return [...rest.slice(0, pos), next, ...rest.slice(pos)];
          });
        }
        return true;
      } catch (err) {
        if (err instanceof ConflictError) {
          setStatus('conflict');
          return false;
        }
        setStatus('error');
        toast.error(`保存失败：${errMsg(err)}`);
        return false;
      }
    },
    [],
  );

  const handleCanvasChange = useCallback(
    (change: CanvasChange) => {
      const cur = currentRef.current;
      if (!cur) return;
      pendingRef.current = {change, title: cur.title};
      prefetchFiles(change.files as SceneFiles);
      setStatus((s) => (s === 'saving' ? s : 'dirty'));
      clearTimer();
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        void flush();
      }, SAVE_DEBOUNCE_MS);
    },
    [flush],
  );

  useEffect(
    () => () => {
      clearTimer();
      const pending = pendingRef.current;
      const cur = currentRef.current;
      if (!pending || !cur) return;
      let scene: Scene;
      try {
        scene = pending.change.serialize();
      } catch {
        return;
      }
      scene.files = externalizeFilesCached(scene.files ?? {});
      const baseline = baselineRef.current;
      const patch = baseline ? buildPatch(scene, baseline) : null;
      if (baseline && !patch) return;
      saveBoardKeepalive(
        patch
          ? {path: cur.path, title: pending.title, base_rev: cur.rev, patch}
          : {path: cur.path, title: pending.title, base_rev: cur.rev, scene},
      );
    },
    [],
  );

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!pendingRef.current) return undefined;
      e.preventDefault();
      e.returnValue = '';
      return '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const openBoard = useCallback(
    async (path: string) => {
      if (path === currentRef.current?.path) return;
      if (loadingRef.current === path) return;
      loadingRef.current = path;
      setCanvasLoaded(false);
      setCanvasError(null);
      if (pendingRef.current) {
        const ok = await flush();
        if (!ok && !window.confirm('当前白板还没保存成功，仍要切换吗？')) return;
      }
      setLoadingBoard(true);
      setCurrent(null);
      pendingRef.current = null;
      baselineRef.current = null;
      setStatus('idle');
      try {
        const payload = await readBoard(path, 'ref');
        const content = await hydrateScene(ensureScene(payload.content));
        baselineRef.current = baselineOf(payload.content);
        setCurrent({
          path: payload.path,
          title: payload.title || readTitle(content) || pathToTitle(payload.path),
          rev: payload.rev,
          content,
        });
        setSavedAt(null);
        if (window.matchMedia('(max-width: 996px)').matches) setCollapsed(true);
      } catch (err) {
        toast.error(errMsg(err));
        void reloadList();
      } finally {
        loadingRef.current = null;
        setLoadingBoard(false);
      }
    },
    [flush, reloadList],
  );

  useEffect(() => {
    if (!token || !boards) return;
    if (!currentSlug) {
      if (!currentRef.current && boards.length > 0) {
        void openBoard(boards[0].path);
      }
      return;
    }
    if (currentRef.current?.path === currentSlug) return;
    if (!boards.some((b) => b.path === currentSlug)) {
      if (currentRef.current) {
        pendingRef.current = null;
        baselineRef.current = null;
        setCurrent(null);
        setStatus('idle');
      }
      return;
    }
    void openBoard(currentSlug);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSlug, boards, token]);

  const lastPushedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!current) return;
    if (lastPushedRef.current === current.path) return;
    lastPushedRef.current = current.path;
    const target = `/whiteboard/${encodeURIComponent(current.path)}`;
    replacePath(target);
    setCurrentSlug(current.path);
  }, [current, replacePath]);

  const booting =
    !boards ||
    (!current &&
      !loadingBoard &&
      !currentSlug &&
      boards.length > 0);

  const waiting =
    loadingBoard || booting || (!!current && !canvasLoaded && !canvasError);

  useEffect(() => {
    const path = current?.path;
    if (!path || canvasLoaded || canvasError) return undefined;
    const timer = window.setTimeout(() => {
      setCanvasError('白板加载超时，可能是网络较慢或数据异常');
    }, CANVAS_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [current?.path, canvasLoaded, canvasError]);

  const [showLoading, setShowLoading] = useState(false);
  const shownAtRef = useRef(0);
  useEffect(() => {
    if (waiting) {
      if (!showLoading) {
        shownAtRef.current = performance.now();
        setShowLoading(true);
      }
      return undefined;
    }
    if (!showLoading) return undefined;
    const elapsed = performance.now() - shownAtRef.current;
    const rest = MIN_LOADING_MS - elapsed;
    if (rest <= 0) {
      setShowLoading(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setShowLoading(false), rest);
    return () => window.clearTimeout(timer);
  }, [waiting, showLoading]);

  const canvasPending = waiting || showLoading;
  const canvasHidden = waiting;

  useEffect(() => {
    document.title = current
      ? `${current.title} | 私有白板`
      : '私有白板 | Lopop Docs';
  }, [current]);

  const handleCreate = useCallback(
    async (title: string) => {
      setDialogBusy(true);
      try {
        const path = titleToPath(title);
        if (boards?.some((b) => b.path === path)) {
          toast.error(`已存在同名白板：${path}`);
          return;
        }
        const created = await createBoard({path, title});
        setDialog(null);
        const createdContent = created.content || emptyScene();
        baselineRef.current = baselineOf(createdContent);
        const createdRow: BoardSummary = {
          path: created.path,
          title: created.title || title,
          size: byteSize(createdContent),
          updated_at: new Date().toISOString(),
          group: '',
        };
        setBoards((list) => {
          const arr = (list || []).filter((b) => b.path !== created.path);
          const pos = ungroupedInsertIndex(arr);
          return [...arr.slice(0, pos), createdRow, ...arr.slice(pos)];
        });
        lastPushedRef.current = null;
        setCanvasLoaded(false);
        setCanvasError(null);
        setCurrent({
          path: created.path,
          title: created.title || title,
          rev: created.rev,
          content: ensureScene(createdContent),
        });
        setSavedAt(null);
        setStatus('idle');
        toast.success('白板已创建');
      } catch (err) {
        toast.error(errMsg(err));
      } finally {
        setDialogBusy(false);
      }
    },
    [boards],
  );

  const handleRename = useCallback(
    async (title: string) => {
      const target = dialog?.mode === 'rename' ? dialog.board : null;
      if (!target) return;
      setDialogBusy(true);
      try {
        const newPath = titleToPath(title);
        const res = await renameBoard({
          path: target.path,
          newPath: newPath === target.path ? target.path : newPath,
          title,
        });
        setDialog(null);
        setBoards((list) =>
          (list || []).map((b) =>
            b.path === target.path ? {...b, path: res.path, title} : b,
          ),
        );
        if (currentRef.current?.path === target.path) {
          setCurrent((c) => (c ? {...c, path: res.path, title} : c));
          lastPushedRef.current = null;
        }
        void reloadList();
        toast.success('已重命名');
      } catch (err) {
        toast.error(errMsg(err));
      } finally {
        setDialogBusy(false);
      }
    },
    [dialog, reloadList],
  );

  const handleDelete = useCallback(
    async (board: BoardSummary) => {
      if (!window.confirm(`删除白板「${board.title}」？此操作不可撤销。`)) return;
      try {
        await deleteBoard(board.path);
        setBoards((list) => (list || []).filter((b) => b.path !== board.path));
        if (currentRef.current?.path === board.path) {
          pendingRef.current = null;
          baselineRef.current = null;
          lastPushedRef.current = null;
          replacePath('/whiteboard');
          setCurrentSlug('');
          setCurrent(null);
          setStatus('idle');
        }
        void reloadList();
        toast.success('已删除');
      } catch (err) {
        toast.error(errMsg(err));
      }
    },
    [replacePath, reloadList],
  );

  const applyLayout = useCallback((layout: BoardLayout) => {
    setGroups(layout.groups);
    setBoards((list) => (list ? applyLayoutToBoards(list, layout) : list));
  }, []);

  const handleLayoutChange = useCallback(
    async (layout: BoardLayout) => {
      applyLayout(layout);
      try {
        applyLayout(await saveBoardLayout(layout));
      } catch (err) {
        toast.error(`分组保存失败：${errMsg(err)}`);
        void reloadList();
      }
    },
    [applyLayout, reloadList],
  );

  const handleReload = useCallback(async () => {
    const cur = currentRef.current;
    if (!cur) return;
    pendingRef.current = null;
    setStatus('idle');
    setCanvasLoaded(false);
    setCanvasError(null);
    try {
      const payload = await readBoard(cur.path, 'ref');
      const content = await hydrateScene(ensureScene(payload.content));
      baselineRef.current = baselineOf(payload.content);
      setCurrent({
        path: payload.path,
        title: payload.title || pathToTitle(payload.path),
        rev: payload.rev,
        content,
      });
      toast.success('已载入最新版本');
    } catch (err) {
      toast.error(errMsg(err));
    }
  }, []);

  return (
    <Layout title="私有白板" description="仅自己可见的白板">
      <Toaster position="top-center" toastOptions={{duration: 4000}} />
      {!mounted ? null : !token ? (
        <LoginForm
          title="私有白板"
          onSubmit={async (key) => {
            const t = await unlock(key);
            setToken(t);
            toast.success('已解锁');
          }}
        />
      ) : (
        <div className={styles.shell}>
          <div className={styles.body}>
            {!collapsed && (
              <div
                className={styles.sidebarScrim}
                onClick={() => setCollapsed(true)}
                role="presentation"
              />
            )}
            <BoardList
              boards={boards}
              groups={groups}
              activePath={current?.path ?? null}
              loading={loadingList}
              collapsed={collapsed}
              onSelect={(p) => void openBoard(p)}
              onCreate={() => setDialog({mode: 'create'})}
              onFit={() => {
                apiRef.current?.scrollToContent(undefined, {fitToContent: true});
              }}
              onRename={(b) => setDialog({mode: 'rename', board: b})}
              onDelete={(b) => void handleDelete(b)}
              onLayoutChange={(layout) => void handleLayoutChange(layout)}
              onToggleCollapse={() => setCollapsed((v) => !v)}
              headerStatus={
                <SaveIndicator
                  status={status}
                  savedAt={savedAt}
                  onRetry={() => {
                    setStatus('dirty');
                    void flush({force: true});
                  }}
                  onReload={() => void handleReload()}
                />
              }
            />

            <div className={styles.contentCol}>
              <div className={styles.canvasArea}>
                {current && !canvasError ? (
                  <BrowserOnly fallback={null}>
                    {() => (
                      <Suspense fallback={null}>
                        <BoardCanvas
                          path={current.path}
                          content={current.content}
                          onChange={handleCanvasChange}
                          onReady={(api) => {
                            apiRef.current = api;
                          }}
                          onLoaded={() => setCanvasLoaded(true)}
                          onError={reportCanvasError}
                          hidden={canvasHidden}
                        />
                      </Suspense>
                    )}
                  </BrowserOnly>
                ) : null}

                {current || canvasPending ? (
                  <CanvasLoading visible={canvasPending} label="正在加载白板" />
                ) : null}

                {!current && !canvasPending ? (
                  <div className={styles.emptyState}>
                    <p className={styles.emptyTitle}>还没有打开白板</p>
                    <p>
                      {boards && boards.length > 0
                        ? '从左侧选择一块，或新建一块空白白板。'
                        : '点左上角的 + 开始第一块白板。'}
                    </p>
                    <button
                      type="button"
                      className={styles.emptyAction}
                      onClick={() => setDialog({mode: 'create'})}>
                      新建白板
                    </button>
                  </div>
                ) : null}

                {canvasError ? (
                  <div className={styles.emptyState}>
                    <p className={styles.emptyTitle}>这块白板暂时打不开</p>
                    <p>白板数据有问题，页面没法把它画出来。</p>
                    <p className={styles.errorDetail}>{canvasError}</p>
                    <p className={styles.emptyHint}>
                      可以先重新载入一次；如果还是不行，说明文件内容已损坏，需要修复数据。
                    </p>
                    <button
                      type="button"
                      className={styles.emptyAction}
                      onClick={() => void handleReload()}>
                      重新载入
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <NameDialog
            open={dialog !== null}
            mode={shownDialog?.mode === 'rename' ? 'rename' : 'create'}
            initialTitle={shownDialog?.mode === 'rename' ? shownDialog.board.title : ''}
            busy={dialogBusy}
            onCancel={() => setDialog(null)}
            onSubmit={(title) => {
              if (dialog?.mode === 'rename') void handleRename(title);
              else void handleCreate(title);
            }}
          />
        </div>
      )}
    </Layout>
  );
}
