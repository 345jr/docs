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
// 刻意用相对路径而非 `@site/` 别名：站点没有 tsconfig，`@site/*` 只由打包器
// 解析，tsc 会报 TS2307 并让下游参数退化成隐式 any（同 private.tsx）。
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
  saveBoardPatch,
  saveBoardScene,
  saveFeaturedOrder,
  setBoardFeatured,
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
import type {
  BoardSummary,
  CanvasChange,
  ExcalidrawApi,
  SaveStatus,
} from '../types/boardTypes';
import boardStyles from '../components/board/styles.module.css';
import styles from './whiteboard.module.css';

/**
 * 私有白板页：登录门 → 左侧白板列表 → 右侧 Excalidraw 画布。
 *
 * - 鉴权与私有文档、在线编辑完全共用：同一个 `docs-editor-token`，
 *   同一个 401 广播事件，登录过一次三处互通。
 * - 画布只在浏览器加载（BrowserOnly + lazy），样式与字体由
 *   `plugins/excalidraw-assets` 版本化托管，不进全局 styles.css。
 * - 布局是纯左右两栏：左侧栏占满导航栏以下的高度，右侧是画布。没有横贯
 *   整屏的顶栏，标题编辑 / 路径走列表行内菜单，保存状态挂在侧栏顶部右侧。
 * - 边画边存：改动后防抖 1.2s 落盘，侧栏状态灯常驻；切板/关页面前会强制落盘。
 * - 每块白板是真实路径 `/whiteboard/<文件名>`，刷新/收藏/新标签页都成立。
 */

const BoardCanvas = lazy(() => import('../components/board/BoardCanvas'));

/** 改动后多久落盘（ms）。Excalidraw 拖动时 onChange 很密集，防抖必须给足。 */
const SAVE_DEBOUNCE_MS = 1200;

/** loading 至少展示多久（ms），避免一闪而过。 */
const MIN_LOADING_MS = 320;

/** 侧栏「已保存」状态保持多久再淡出（ms）。 */
const SAVED_HINT_MS = 4000;

/** 画布迟迟没就绪时，多久之后给出提示而不是继续转圈（ms）。 */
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

/**
 * 按精选顺序重排列表：精选在前（严格按 `paths` 的顺序），
 * 其余（含刚取消精选的板）按更新时间降序，与服务端的排法一致。
 * 服务端返回的顺序才是权威，本地只做一次贴合。
 */
function applyPins(list: BoardSummary[], paths: string[]): BoardSummary[] {
  const pinned = new Set(paths);
  const byPath = new Map(list.map((b) => [b.path, b]));
  const head: BoardSummary[] = [];
  for (const p of paths) {
    const board = byPath.get(p);
    if (board) head.push({...board, featured: true});
  }
  const tail = list
    .filter((b) => !pinned.has(b.path))
    .map((b) => (b.featured ? {...b, featured: false} : b))
    // 取消精选的板要回到它按更新时间该在的位置，而不是停在精选组下方第一位；
    // 服务端普通列表本来就是 updated_at 降序，这里照同一规则排一次。
    .sort((a, b) => {
      if (a.updated_at !== b.updated_at) return a.updated_at < b.updated_at ? 1 : -1;
      return a.path < b.path ? -1 : 1;
    });
  return [...head, ...tail];
}

/** 普通（未精选）白板在列表里的插入点：精选组之后的第一位。 */
function restInsertIndex(list: BoardSummary[]): number {
  const idx = list.findIndex((b) => b.featured !== true);
  return idx === -1 ? list.length : idx;
}

// ── 命名对话框（新建 / 重命名共用）────────────────────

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

// ── 主页面 ────────────────────────────────────────────

export default function WhiteboardPage(): React.ReactNode {
  const location = useLocation();

  const [mounted, setMounted] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [boards, setBoards] = useState<BoardSummary[] | null>(null);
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
  /** 画布样式 + 整包已就绪，Excalidraw 即将渲染。 */
  const [canvasLoaded, setCanvasLoaded] = useState(false);
  /** 画布渲染失败的原因（数据格式错误 / 加载失败 / 超时），非空时显示错误提示。 */
  const [canvasError, setCanvasError] = useState<string | null>(null);

  const reportCanvasError = useCallback((message: string) => {
    setCanvasError(message);
  }, []);

  /**
   * 对话框退场期间沿用最后一次非空的配置。
   *
   * 关闭时 `setDialog(null)` 会立即生效，但 Base UI 还要把弹窗渲染 ~150ms
   * 做退场动画（`data-ending-style`）。若直接从 `dialog` 推导 mode/标题，
   * 这段时间会落到 `create` 分支——用户看到的就是「点取消的一瞬间标题从
   * 重命名白板闪成新建白板」。用 ref 留住上一次的值即可。
   */
  const lastDialogRef = useRef<
    {mode: 'create'} | {mode: 'rename'; board: BoardSummary} | null
  >(null);
  if (dialog) lastDialogRef.current = dialog;
  const shownDialog = dialog ?? lastDialogRef.current;

  // 待保存内容：画布回调写这里，防抖计时器统一落盘
  const pendingRef = useRef<{change: CanvasChange; title: string} | null>(null);
  const timerRef = useRef<number | null>(null);
  const currentRef = useRef<Current | null>(null);
  const baselineRef = useRef<SceneBaseline | null>(null);
  const apiRef = useRef<ExcalidrawApi | null>(null);
  const savedHintRef = useRef<number | null>(null);
  /** 正在加载的白板路径：用于抑制重复的 openBoard（见 openBoard 注释） */
  const loadingRef = useRef<string | null>(null);

  currentRef.current = current;

  /**
   * 地址栏同步：用 `history.replaceState` 而不是 `history.replace`。
   *
   * `/whiteboard` 与 `/whiteboard/*` 是两条独立路由，`history.replace` 会让
   * 路由重新匹配，`<WhiteboardPage>` 整个被卸载重建——所有 state 归零、
   * 列表重新请求、画布重新挂载。用户看到的就是「刚打开就闪一下、列表重来」。
   * `replaceState` 只改地址、不通知路由，页面组件原样保留。
   */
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

  /**
   * 实际生效的 slug。
   *
   * `slug` 派生自 router 的 location，而 `replacePath` 用 replaceState 改地址
   * 不会让 router 重新渲染，两者会短暂不一致。所以维护一份自己的 currentSlug：
   * replacePath 时同步写、地址被外部改变（前进/后退）时跟 router 对齐。
   */
  const [currentSlug, setCurrentSlug] = useState('');
  useEffect(() => {
    setCurrentSlug(slug);
  }, [slug]);

  useEffect(() => {
    setMounted(true);
    setToken(getToken());
    // 移动端侧栏默认收起：260px 的侧栏在 390px 屏上会盖掉大半个画布，
    // 而白板的首要用途是看/画内容，不是切列表。
    if (window.matchMedia('(max-width: 996px)').matches) setCollapsed(true);
  }, []);

  // session 失效（含在编辑器/私有文档那边失效）时回到登录页
  useEffect(() => {
    const onUnauthorized = () => {
      setToken(null);
      setBoards(null);
      setCurrent(null);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  // ── 列表 ──────────────────────────────────────────

  const reloadList = useCallback(async () => {
    setLoadingList(true);
    try {
      setBoards(await fetchBoards());
    } catch (err) {
      // 401 已由 boardClient 广播处理，这里只提示其余错误
      if (getToken()) toast.error(errMsg(err));
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    void reloadList();
  }, [token, reloadList]);

  // ── 保存 ──────────────────────────────────────────

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  /** 立刻把待保存内容落盘。force=true 时忽略冲突检测（用户选了「覆盖保存」）。 */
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
        // 保存期间可能有新的改动进来：只在没有新 pending 时清状态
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
            // 精选组内的顺序由精选决定，不能因为保存就跳到第一；
            // 普通白板保存后回到「普通组第一位」（服务端按 updated_at 排序）。
            if (hit.featured) {
              return list.map((b) => (b.path === cur.path ? next : b));
            }
            const rest = list.filter((b) => b.path !== cur.path);
            const pos = restInsertIndex(rest);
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

  /** 画布改动：记 pending，重置防抖计时器。 */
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

  // 组件卸载 / 切板前兜底：有未保存内容就尽力落一次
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

  // 关标签页 / 刷新时提醒（浏览器不支持自定义文案，只能给默认提示）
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

  // ── 打开白板 ──────────────────────────────────────

  const openBoard = useCallback(
    async (path: string) => {
      if (path === currentRef.current?.path) return;
      // 同一块板正在加载：不要重复置 loading 态，否则会把加载中的文案
      // 打断成「正在加载 → 正在打开白板」来回跳。
      if (loadingRef.current === path) return;
      loadingRef.current = path;
      // 必须在清 current 之前复位：否则 current 换了新内容、canvasLoaded
      // 还是上一块的 true，loading 会瞬间被判为「不必显示」而不淡入，
      // 画布则从 0 淡入——看起来就像切换时闪了一下。
      setCanvasLoaded(false);
      setCanvasError(null);
      // 切板前先把当前改动落盘，避免丢内容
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
        // 移动端选完白板就把列表收起来，把整屏让给画布
        if (window.matchMedia('(max-width: 996px)').matches) setCollapsed(true);
      } catch (err) {
        toast.error(errMsg(err));
        // 文件不存在（被别处删掉）时退回空态并刷新列表
        void reloadList();
      } finally {
        loadingRef.current = null;
        setLoadingBoard(false);
      }
    },
    [flush, reloadList],
  );

  // URL → 打开对应白板；列表就绪后才知道这块板还在不在
  useEffect(() => {
    if (!token || !boards) return;
    if (!currentSlug) {
      // 根路径：自动打开最近一块，没有就停在空态
      if (!currentRef.current && boards.length > 0) {
        void openBoard(boards[0].path);
      }
      return;
    }
    if (currentRef.current?.path === currentSlug) return;
    // 列表里没有这个 slug 就别读了：典型场景是刚删掉当前白板——那时
    // setBoards 已生效但 history.replace 还没刷新 location，effect 会拿
    // 旧 slug 再读一次已删除的文件，弹出一个莫名其妙的「不存在」错误。
    // 顺带也处理了「别处删掉了这块板」：停在空态而不是报错。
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

  // 打开的白板同步到地址栏（便于刷新与收藏）
  const lastPushedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!current) return;
    if (lastPushedRef.current === current.path) return;
    lastPushedRef.current = current.path;
    const target = `/whiteboard/${encodeURIComponent(current.path)}`;
    replacePath(target);
    setCurrentSlug(current.path);
  }, [current, replacePath]);

  /**
   * 还没决定该显示什么：列表没回来、或列表就绪但正在自动打开首块白板。
   *
   * 早先这段窗口期会落到「还没有打开白板」的空态上——从其它栏目切进来时
   * 列表请求有几百毫秒延迟，用户先看到「没有白板」再跳成画布，就是那一闪。
   * 现在这段窗口期一律渲染居中 loading，等真的有结论（打开/真空态）再切。
   */
  const booting =
    !boards ||
    (!current &&
      !loadingBoard &&
      !currentSlug &&
      boards.length > 0);

  /**
   * 画布区是否还没到「能看」的状态。
   *
   * 一条链上的每一段都要算进来，否则各阶段各闪各的：
   *   拉列表 → 读白板（loadingBoard）→ 下载 Excalidraw 整包（canvasLoaded）
   * 任何一段没完成，都由同一个 loading 盖住，视觉上只有一次出现、一次淡出。
   */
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

  /**
   * loading 的最短展示时间。
   *
   * 切换白板时 readBoard 往往在一个动画帧内就返回，`waiting` 从 true 变回
   * false 快于一次 CSS 过渡，loading 会「还没浮现就被撤掉」，画布独自淡入，
   * 观感上就是闪一下。这里给足一个下限，让每次进入都完成一次
   * 「浮现 → 保持 → 交叉淡出」的完整动作。
   */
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

  // 用同步派生（而不是 showLoading || waiting）：showLoading 靠 effect 置位，
  // 会晚一帧，那一帧 loading 不可见而画布已淡入完毕。
  const canvasPending = waiting || showLoading;
  // 只要「和画布比谁先到位」这件事还没结束，就压住画布淡入
  const canvasHidden = waiting;

  // 浏览器标题
  useEffect(() => {
    document.title = current
      ? `${current.title} | 私有白板`
      : '私有白板 | Lopop Docs';
  }, [current]);

  // ── 新建 / 重命名 / 删除 ──────────────────────────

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
        // 本地先插入列表（新建的没有精选，落在精选组之后的第一位）
        const createdRow: BoardSummary = {
          path: created.path,
          title: created.title || title,
          size: byteSize(createdContent),
          updated_at: new Date().toISOString(),
        };
        setBoards((list) => {
          const arr = (list || []).filter((b) => b.path !== created.path);
          const pos = restInsertIndex(arr);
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
        // 先本地改写列表：服务端列表刷新是异步的，等它回来之前侧栏会短暂
        // 显示旧名字（用户看到的就是「改名没生效」）。
        setBoards((list) =>
          (list || []).map((b) =>
            b.path === target.path ? {...b, path: res.path, title} : b,
          ),
        );
        // 改的是当前打开的这块：更新本地状态与地址栏
        if (currentRef.current?.path === target.path) {
          setCurrent((c) => (c ? {...c, path: res.path, title} : c));
          // 允许地址栏跟着改到新路径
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
          // 先改地址栏再清 current：反过来会让 effect 用旧 slug 多读一次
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

  // ── 精选 ──────────────────────────────────────────

  const handleFeature = useCallback(
    async (board: BoardSummary, featured: boolean) => {
      try {
        const paths = await setBoardFeatured(board.path, featured);
        setBoards((list) => (list ? applyPins(list, paths) : list));
        toast.success(featured ? '已加入精选' : '已取消精选');
      } catch (err) {
        toast.error(errMsg(err));
        void reloadList();
      }
    },
    [reloadList],
  );

  /** 精选组内拖拽：先按新顺序乐观重排，再整表提交。 */
  const handleReorderFeatured = useCallback(
    async (paths: string[]) => {
      setBoards((list) => (list ? applyPins(list, paths) : list));
      try {
        const saved = await saveFeaturedOrder(paths);
        setBoards((list) => (list ? applyPins(list, saved) : list));
      } catch (err) {
        toast.error(`精选顺序保存失败：${errMsg(err)}`);
        void reloadList();
      }
    },
    [reloadList],
  );

  // 重载：把服务端最新内容拉回来（冲突时用）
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

  // ── 渲染 ──────────────────────────────────────────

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
              onFeature={(b, featured) => void handleFeature(b, featured)}
              onReorderFeatured={(paths) => void handleReorderFeatured(paths)}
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

                {/* 统一 loading：列表、读白板、下载整包三个阶段共用同一个节点，
                    只换文案。它常驻在 DOM 里靠 data-hidden 淡出，不参与条件渲染，
                    所以不会出现「换一个占位再换回来」的中间帧。 */}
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
