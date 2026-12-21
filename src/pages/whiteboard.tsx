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
import {NavbarSecondaryMenuFiller} from '@docusaurus/theme-common';
import {useNavbarMobileSidebar} from '@docusaurus/theme-common/internal';
import Layout from '@theme/Layout';
import BrowserOnly from '@docusaurus/BrowserOnly';
import {Dialog} from '@base-ui/react/dialog';
import toast, {Toaster} from 'react-hot-toast';
import LoginForm from '../components/LoginForm';
import BoardList from '../components/board/BoardList';
import BoardInfoModal from '../components/board/BoardInfoModal';
import SaveIndicator from '../components/board/SaveIndicator';
import CanvasLoading from '../components/board/CanvasLoading';
import {
  ConflictError,
  createBoard,
  deleteBoard,
  fetchBoards,
  readBoard,
  renameBoard,
  saveBoardKeepalive,
  saveBoardLayout,
  saveBoardPatch,
  saveBoardScene,
} from '../utils/boardClient';
import {boardHealthSnapshot, checkBoardHealth} from '../utils/boardHealth';
import {UNAUTHORIZED_EVENT, probeSession, unlock} from '../utils/privateAuth';
import {
  externalizeFiles,
  externalizeFilesCached,
  hydrateScene,
  prefetchFiles,
} from '../utils/boardFiles';
import type {SceneFiles} from '../utils/boardFiles';
import {
  buildPatch,
  changeSignature,
  createBaseline,
  isIndexSorted,
  mergeRemote,
  parseScene,
  patchIsWorthwhile,
  sameBaseline,
  sameVersions,
} from '../utils/boardPatch';
import type {Scene, SceneBaseline} from '../utils/boardPatch';
import {
  newBoardPaths,
  sameBoardList,
  sameGroupList,
} from '../utils/boardListSync';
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
  BoardPayload,
  BoardSummary,
  CanvasChange,
  ExcalidrawApi,
  SaveStatus,
} from '../types/boardTypes';
import boardStyles from '../components/board/styles.module.css';
import styles from './whiteboard.module.css';

const BoardCanvas = lazy(() => import('../components/board/BoardCanvas'));

const SAVE_DEBOUNCE_MS = 1200;

const POLL_MS = 3000;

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

type Stamp = {updatedAt: string; size: number};

function stampOf(
  payload: {updated_at?: string; size?: number},
  row?: BoardSummary,
): Stamp | null {
  const updatedAt = payload.updated_at ?? row?.updated_at;
  const size = payload.size ?? row?.size;
  if (typeof updatedAt !== 'string' || typeof size !== 'number') return null;
  return {updatedAt, size};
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

type DeleteBoardDialogProps = {
  open: boolean;
  title: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

function DeleteBoardDialog({
  open,
  title,
  busy,
  onCancel,
  onConfirm,
}: DeleteBoardDialogProps): React.ReactNode {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next && !busy) onCancel();
      }}>
      <Dialog.Portal>
        <Dialog.Backdrop className={boardStyles.modalBackdrop} />
        <Dialog.Popup
          className={`${boardStyles.modal} ${boardStyles.confirmModal}`}
          aria-label="删除白板">
          <div className={boardStyles.confirmHeader}>
            <span className={boardStyles.confirmIcon} aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round">
                <path d="M4 7h16" />
                <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                <path d="M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12" />
                <path d="M10 11v5M14 11v5" />
              </svg>
            </span>
            <div className={boardStyles.confirmHeading}>
              <Dialog.Title className={boardStyles.confirmTitle} render={<h3 />}>
                删除白板？
              </Dialog.Title>
              <p className={boardStyles.confirmSubtitle}>此操作不可撤销</p>
            </div>
            <Dialog.Close
              className={boardStyles.modalClose}
              title="关闭（Esc）"
              disabled={busy}>
              ×
            </Dialog.Close>
          </div>

          <div className={boardStyles.confirmBody}>
            <p className={boardStyles.confirmText}>
              将永久删除「
              <strong className={boardStyles.confirmName}>{title}</strong>
              」以及里面的全部内容，无法恢复。
            </p>
          </div>

          <div className={boardStyles.confirmFooter}>
            <button
              type="button"
              className={boardStyles.btn}
              onClick={onCancel}
              disabled={busy}
              autoFocus>
              取消
            </button>
            <button
              type="button"
              className={`${boardStyles.btn} ${boardStyles.btnDanger}`}
              onClick={onConfirm}
              disabled={busy}>
              {busy ? '删除中…' : '删除白板'}
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const noop = () => {};
const noopBoard = (_board: BoardSummary) => {};
const noopLayout = (_layout: BoardLayout) => {};

type MobileBoardMenuProps = {
  boards: BoardSummary[] | null;
  groups: BoardGroup[];
  issues: Record<string, string>;
  activePath: string | null;
  loading: boolean;
  onSelect: (path: string) => void;
  onFit: () => void;
};

function MobileBoardMenu({
  boards,
  groups,
  issues,
  activePath,
  loading,
  onSelect,
  onFit,
}: MobileBoardMenuProps): React.ReactNode {
  const mobileSidebar = useNavbarMobileSidebar();
  return (
    <BoardList
      variant="mobile"
      readOnly
      boards={boards}
      groups={groups}
      issues={issues}
      activePath={activePath}
      loading={loading}
      collapsed={false}
      onSelect={(path) => {
        onSelect(path);
        mobileSidebar.toggle();
      }}
      onCreate={noop}
      onFit={() => {
        onFit();
        mobileSidebar.toggle();
      }}
      onInfo={noopBoard}
      onRename={noopBoard}
      onDelete={noopBoard}
      onLayoutChange={noopLayout}
      onToggleCollapse={noop}
    />
  );
}

export default function WhiteboardPage(): React.ReactNode {
  const location = useLocation();

  const [mounted, setMounted] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [boards, setBoards] = useState<BoardSummary[] | null>(null);
  const [groups, setGroups] = useState<BoardGroup[]>([DEFAULT_FEATURED_GROUP]);
  const [boardIssues, setBoardIssues] = useState<Record<string, string>>({});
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
  const [deleteTarget, setDeleteTarget] = useState<BoardSummary | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [infoTarget, setInfoTarget] = useState<BoardSummary | null>(null);
  const [canvasLoaded, setCanvasLoaded] = useState(false);
  const [canvasError, setCanvasError] = useState<string | null>(null);
  const [syncTick, setSyncTick] = useState(0);
  const [isMobile, setIsMobile] = useState(false);
  const mobileRef = useRef(false);

  const reportCanvasError = useCallback((message: string) => {
    setCanvasError(message);
  }, []);

  const lastDialogRef = useRef<
    {mode: 'create'} | {mode: 'rename'; board: BoardSummary} | null
  >(null);
  if (dialog) lastDialogRef.current = dialog;
  const shownDialog = dialog ?? lastDialogRef.current;
  const lastDeleteRef = useRef<BoardSummary | null>(null);
  if (deleteTarget) lastDeleteRef.current = deleteTarget;
  const shownDelete = deleteTarget ?? lastDeleteRef.current;
  const lastInfoRef = useRef<BoardSummary | null>(null);
  if (infoTarget) lastInfoRef.current = infoTarget;
  const shownInfo = infoTarget ?? lastInfoRef.current;

  const pendingRef = useRef<{change: CanvasChange; title: string} | null>(null);
  const timerRef = useRef<number | null>(null);
  const currentRef = useRef<Current | null>(null);
  const baselineRef = useRef<SceneBaseline | null>(null);
  const apiRef = useRef<ExcalidrawApi | null>(null);
  const savedHintRef = useRef<number | null>(null);
  const loadingRef = useRef<string | null>(null);
  const statusRef = useRef<SaveStatus>('idle');
  const lastSeenRef = useRef<Stamp | null>(null);
  const expectedSigRef = useRef<string | null>(null);
  const syncingRef = useRef(false);
  const applyRemoteRef = useRef<() => Promise<boolean>>(async () => false);
  const listEpochRef = useRef(0);
  const boardsRef = useRef<BoardSummary[] | null>(null);
  const missingRef = useRef(false);
  const lastPushedRef = useRef<string | null>(null);

  currentRef.current = current;
  statusRef.current = status;
  boardsRef.current = boards;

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
    let cancelled = false;
    probeSession()
      .then((ok) => {
        if (!cancelled) setAuthed(ok);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    const mq = window.matchMedia('(max-width: 996px)');
    const sync = () => {
      const mobile = mq.matches;
      mobileRef.current = mobile;
      setIsMobile(mobile);
    };
    sync();
    mq.addEventListener('change', sync);
    return () => {
      cancelled = true;
      mq.removeEventListener('change', sync);
    };
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      listEpochRef.current += 1;
      setAuthed(false);
      setBoards(null);
      setBoardIssues({});
      setCurrent(null);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  const acceptBoardList = useCallback(
    (list: BoardSummary[], groupList: BoardGroup[]) => {
      setBoards((prev) => (prev && sameBoardList(prev, list) ? prev : list));
      setGroups((prev) => (sameGroupList(prev, groupList) ? prev : groupList));
    },
    [],
  );

  const reloadList = useCallback(async () => {
    const epoch = ++listEpochRef.current;
    setLoadingList(true);
    try {
      const {boards: list, groups: groupList} = await fetchBoards();
      if (epoch !== listEpochRef.current) return;
      acceptBoardList(list, groupList);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setLoadingList(false);
    }
  }, [acceptBoardList]);

  useEffect(() => {
    if (!authed) return;
    void reloadList();
  }, [authed, reloadList]);

  useEffect(() => {
    if (!authed || !boards) {
      setBoardIssues({});
      return undefined;
    }
    let cancelled = false;
    const {issues, stale} = boardHealthSnapshot(boards);
    setBoardIssues(issues);
    if (stale.length === 0) return undefined;

    const queue = [...stale];
    const worker = async () => {
      while (!cancelled) {
        const board = queue.shift();
        if (!board) return;
        try {
          const issue = await checkBoardHealth(board);
          if (cancelled) return;
          setBoardIssues((prev) => {
            if (!issue) {
              if (!(board.path in prev)) return prev;
              const next = {...prev};
              delete next[board.path];
              return next;
            }
            if (prev[board.path] === issue) return prev;
            return {...prev, [board.path]: issue};
          });
        } catch {
        }
      }
    };
    void Promise.all(
      Array.from({length: Math.min(4, queue.length)}, () => worker()),
    );
    return () => {
      cancelled = true;
    };
  }, [authed, boards]);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const flush = useCallback(
    async (opts: {force?: boolean; retried?: boolean} = {}): Promise<boolean> => {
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
        lastSeenRef.current = {updatedAt: res.updated_at, size: res.size};
        listEpochRef.current += 1;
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
          if (!opts.retried) {
            try {
              await applyRemoteRef.current();
              return flush({...opts, retried: true});
            } catch {
            }
          }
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
      // 移动端只读查看，禁止写入本地待保存队列
      if (mobileRef.current) return;
      const cur = currentRef.current;
      if (!cur) return;
      const expected = expectedSigRef.current;
      if (expected) {
        expectedSigRef.current = null;
        const sig = changeSignature(
          change.elements,
          change.files as Record<string, unknown>,
        );
        if (sig === expected) return;
      }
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

  const applyRemote = useCallback(async (): Promise<boolean> => {
    const cur = currentRef.current;
    if (!cur) return false;
    const payload = await readBoard(cur.path, 'ref');
    const remoteContent = await hydrateScene(ensureScene(payload.content));
    const remote = parseScene(remoteContent);
    if (!remote) throw new Error('远端白板内容无法解析');
    if (currentRef.current?.path !== cur.path) return false;

    const remoteBaseline = createBaseline(remote);
    const stamp = stampOf(payload);
    const baseline = baselineRef.current;

    if (baseline && sameBaseline(baseline, remoteBaseline)) {
      lastSeenRef.current = stamp ?? lastSeenRef.current;
      if (payload.rev !== cur.rev) {
        const same: Current = {...cur, rev: payload.rev};
        currentRef.current = same;
        setCurrent(same);
      }
      return true;
    }

    const pending = pendingRef.current;
    let local: Scene | null = null;
    if (pending) {
      if (!baseline) return false;
      try {
        local = pending.change.serialize();
      } catch {
        return false;
      }
    }
    const merged =
      baseline && local
        ? mergeRemote(remote, baseline, local)
        : {scene: remote, conflicts: [] as string[], localChanged: false};

    let nextContent: string;
    try {
      const doc = JSON.parse(remoteContent) as Record<string, unknown>;
      doc.elements = merged.scene.elements;
      doc.appState = merged.scene.appState;
      doc.files = merged.scene.files;
      nextContent = JSON.stringify(doc);
    } catch {
      nextContent = JSON.stringify(merged.scene);
    }

    clearTimer();
    baselineRef.current = remoteBaseline;
    lastSeenRef.current = stamp ?? lastSeenRef.current;
    expectedSigRef.current = changeSignature(merged.scene.elements, merged.scene.files);
    if (merged.localChanged) {
      const scene = merged.scene;
      pendingRef.current = {
        change: {
          elements: scene.elements,
          appState: scene.appState,
          files: scene.files,
          serialize: () => scene,
        },
        title: cur.title,
      };
      setStatus('dirty');
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        void flush();
      }, SAVE_DEBOUNCE_MS);
    } else {
      pendingRef.current = null;
    }

    const next: Current = {
      path: cur.path,
      title: payload.title || cur.title,
      rev: payload.rev,
      content: nextContent,
    };
    currentRef.current = next;
    setCurrent(next);
    setSyncTick((t) => t + 1);
    if (merged.conflicts.length > 0) {
      toast(`远端改了 ${merged.conflicts.length} 个你也改过的元素，已保留你的版本`);
    } else {
      toast.success('已同步最新内容');
    }
    return true;
  }, [flush]);

  applyRemoteRef.current = applyRemote;

  const handleMissingCurrent = useCallback(
    async (
      cur: Current,
      list: BoardSummary[],
      prevList: BoardSummary[] | null,
    ) => {
      if (missingRef.current) return;
      missingRef.current = true;
      try {
        // 白板在别处被改名时，旧 path 消失、新 path 出现；rev 与元素版本跟着板走，
        // 靠这两样认出「换了名字的同一块板」，把当前正在看的这块接过去。
        for (const path of newBoardPaths(prevList, list)) {
          if (currentRef.current?.path !== cur.path) return;
          let payload: BoardPayload;
          try {
            payload = await readBoard(path, 'ref');
          } catch {
            continue;
          }
          if (currentRef.current?.path !== cur.path) return;
          if (payload.rev !== cur.rev) continue;
          const scene = parseScene(ensureScene(payload.content));
          const baseline = baselineRef.current;
          if (!scene || !baseline) continue;
          if (!sameVersions(baseline, createBaseline(scene))) continue;

          const next: Current = {
            ...cur,
            path: payload.path,
            title: payload.title || cur.title,
            rev: payload.rev,
          };
          currentRef.current = next;
          setCurrent(next);
          if (pendingRef.current) {
            pendingRef.current = {...pendingRef.current, title: next.title};
          }
          lastSeenRef.current = stampOf(payload) ?? lastSeenRef.current;
          lastPushedRef.current = next.path;
          replacePath(`/whiteboard/${encodeURIComponent(next.path)}`);
          setCurrentSlug(next.path);
          toast.success(`白板已改名，已跟上「${next.title}」`);
          return;
        }

        if (currentRef.current?.path !== cur.path) return;
        // 新列表里找不到同一块板：它在别处被删除了。
        clearTimer();
        pendingRef.current = null;
        baselineRef.current = null;
        lastSeenRef.current = null;
        expectedSigRef.current = null;
        lastPushedRef.current = null;
        setStatus('idle');
        currentRef.current = null;
        setCurrent(null);
        replacePath('/whiteboard');
        setCurrentSlug('');
        toast('当前白板已被删除或改名，已关闭');
      } finally {
        missingRef.current = false;
      }
    },
    [replacePath],
  );

  const pollRemote = useCallback(async () => {
    if (syncingRef.current) return;
    if (document.visibilityState !== 'visible') return;
    syncingRef.current = true;
    try {
      const epoch = listEpochRef.current;
      const {boards: list, groups: groupList} = await fetchBoards();
      if (epoch !== listEpochRef.current) return;
      const prevList = boardsRef.current;
      acceptBoardList(list, groupList);

      const cur = currentRef.current;
      if (!cur || loadingRef.current) return;

      const row = list.find((b) => b.path === cur.path);
      if (!row) {
        await handleMissingCurrent(cur, list, prevList);
        return;
      }

      if (row.title && row.title !== cur.title) {
        const active: Current = {...cur, title: row.title};
        currentRef.current = active;
        setCurrent(active);
        if (pendingRef.current) {
          pendingRef.current = {...pendingRef.current, title: row.title};
        }
      }

      if (statusRef.current === 'saving') return;
      const app = apiRef.current?.getAppState() ?? {};
      if (
        app.draggingElement ||
        app.resizingElement ||
        app.rotatingElement ||
        app.editingElement ||
        app.editingTextElement ||
        app.editingLinearElement ||
        app.selectionElement ||
        app.multiElement
      ) {
        return;
      }
      const seen = lastSeenRef.current;
      if (!seen) {
        lastSeenRef.current = {updatedAt: row.updated_at, size: row.size};
        return;
      }
      if (seen.updatedAt === row.updated_at && seen.size === row.size) return;
      await applyRemote();
    } catch {
    } finally {
      syncingRef.current = false;
    }
  }, [acceptBoardList, applyRemote, handleMissingCurrent]);

  useEffect(() => {
    if (!authed) return undefined;
    const id = window.setInterval(() => {
      void pollRemote();
    }, POLL_MS);
    const onWake = () => {
      if (document.visibilityState === 'visible') void pollRemote();
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [authed, pollRemote]);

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
      lastSeenRef.current = null;
      expectedSigRef.current = null;
      setStatus('idle');
      try {
        const payload = await readBoard(path, 'ref');
        const content = await hydrateScene(ensureScene(payload.content));
        baselineRef.current = baselineOf(payload.content);
        lastSeenRef.current = stampOf(payload);
        setCurrent({
          path: payload.path,
          title: payload.title || readTitle(content) || pathToTitle(payload.path),
          rev: payload.rev,
          content,
        });
        setSavedAt(null);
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
    if (!authed || !boards) return;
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
  }, [currentSlug, boards, authed]);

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
      if (mobileRef.current) return;
      setDialogBusy(true);
      try {
        const path = titleToPath(title);
        if (boards?.some((b) => b.path === path)) {
          toast.error(`已存在同名白板：${path}`);
          return;
        }
        const created = await createBoard({path, title});
        listEpochRef.current += 1;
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
        lastSeenRef.current = null;
        expectedSigRef.current = null;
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
      if (mobileRef.current) return;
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
        listEpochRef.current += 1;
        setDialog(null);
        setBoards((list) =>
          (list || []).map((b) =>
            b.path === target.path ? {...b, path: res.path, title} : b,
          ),
        );
        if (currentRef.current?.path === target.path) {
          const next: Current = {...currentRef.current, path: res.path, title};
          currentRef.current = next;
          setCurrent(next);
          if (pendingRef.current) {
            pendingRef.current = {...pendingRef.current, title};
          }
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

  const handleDelete = useCallback(async () => {
    if (mobileRef.current) return;
    const board = deleteTarget;
    if (!board) return;
    setDeleteBusy(true);
    try {
      await deleteBoard(board.path);
      listEpochRef.current += 1;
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
      setDeleteTarget(null);
      void reloadList();
      toast.success('已删除');
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setDeleteBusy(false);
    }
  }, [deleteTarget, replacePath, reloadList]);

  const applyLayout = useCallback((layout: BoardLayout) => {
    listEpochRef.current += 1;
    setGroups(layout.groups);
    setBoards((list) => (list ? applyLayoutToBoards(list, layout) : list));
  }, []);

  const handleLayoutChange = useCallback(
    async (layout: BoardLayout) => {
      if (mobileRef.current) return;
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
    expectedSigRef.current = null;
    setStatus('idle');
    setCanvasLoaded(false);
    setCanvasError(null);
    try {
      const payload = await readBoard(cur.path, 'ref');
      const content = await hydrateScene(ensureScene(payload.content));
      baselineRef.current = baselineOf(payload.content);
      lastSeenRef.current = stampOf(payload);
      setCurrent({
        path: payload.path,
        title: payload.title || pathToTitle(payload.path),
        rev: payload.rev,
        content,
      });
      setSyncTick((t) => t + 1);
      toast.success('已载入最新版本');
    } catch (err) {
      toast.error(errMsg(err));
    }
  }, []);

  const handleMobileSelect = useCallback(
    (path: string) => {
      void openBoard(path);
    },
    [openBoard],
  );

  const handleMobileFit = useCallback(() => {
    apiRef.current?.scrollToContent(undefined, {fitToContent: true});
  }, []);

  return (
    <Layout title="私有白板" description="仅自己可见的白板">
      <Toaster position="top-center" toastOptions={{duration: 4000}} />
      {isMobile && mounted && authed ? (
        <NavbarSecondaryMenuFiller
          component={MobileBoardMenu}
          props={{
            boards,
            groups,
            issues: boardIssues,
            activePath: current?.path ?? null,
            loading: loadingList,
            onSelect: handleMobileSelect,
            onFit: handleMobileFit,
          }}
        />
      ) : null}
      {!mounted || checking ? null : !authed ? (
        <LoginForm
          title="私有白板"
          onSubmit={async (key) => {
            await unlock(key);
            setAuthed(true);
            toast.success('已解锁');
          }}
        />
      ) : (
        <div className={styles.shell}>
          <div className={styles.body}>
            {!isMobile ? (
              <BoardList
                boards={boards}
                groups={groups}
                issues={boardIssues}
                activePath={current?.path ?? null}
                loading={loadingList}
                collapsed={collapsed}
                onSelect={(p) => void openBoard(p)}
                onCreate={() => setDialog({mode: 'create'})}
                onFit={() => {
                  apiRef.current?.scrollToContent(undefined, {fitToContent: true});
                }}
                onInfo={(b) => setInfoTarget(b)}
                onRename={(b) => setDialog({mode: 'rename', board: b})}
                onDelete={(b) => setDeleteTarget(b)}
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
            ) : null}

            <div className={styles.contentCol}>
              <div className={styles.canvasArea}>
                {current && !canvasError ? (
                  <BrowserOnly fallback={null}>
                    {() => (
                      <Suspense fallback={null}>
                        <BoardCanvas
                          path={current.path}
                          content={current.content}
                          revision={syncTick}
                          onChange={handleCanvasChange}
                          onReady={(api) => {
                            apiRef.current = api;
                          }}
                          onLoaded={() => setCanvasLoaded(true)}
                          onError={reportCanvasError}
                          hidden={canvasHidden}
                          readOnly={isMobile}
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
                      {isMobile
                        ? boards && boards.length > 0
                          ? '点左上角菜单按钮，选择一块白板查看。'
                          : '还没有白板，请在电脑端新建。'
                        : boards && boards.length > 0
                          ? '从左侧选择一块，或新建一块空白白板。'
                          : '点左上角的 + 开始第一块白板。'}
                    </p>
                    {!isMobile ? (
                      <button
                        type="button"
                        className={styles.emptyAction}
                        onClick={() => setDialog({mode: 'create'})}>
                        新建白板
                      </button>
                    ) : null}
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
          <BoardInfoModal
            open={infoTarget !== null}
            board={shownInfo}
            onCancel={() => setInfoTarget(null)}
          />
          <DeleteBoardDialog
            open={deleteTarget !== null}
            title={shownDelete?.title ?? ''}
            busy={deleteBusy}
            onCancel={() => {
              if (!deleteBusy) setDeleteTarget(null);
            }}
            onConfirm={() => void handleDelete()}
          />
        </div>
      )}
    </Layout>
  );
}
