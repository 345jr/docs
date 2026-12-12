/**
 * 私有白板功能的共享类型：`pages/whiteboard.tsx` + `utils/boardClient.ts`。
 *
 * 与 `privateTypes.ts` 分开——白板是另一套后端存储（`data/private-boards`）
 * 和另一套接口（`/editor/api/boards/*`），只是共用同一个 session token
 * （编辑器 unlock 签发的 `docs-editor-token`）。
 *
 * ⚠️ 别放进 `src/pages/`：Docusaurus 会把该目录下每个文件当路由
 * （详见 `editorTypes.ts` 头部注释）。
 */

import type {ReactNode} from 'react';
import type {Scene} from '../utils/boardPatch';

// ── 后端数据 ─────────────────────────────────────────

/** 侧栏分组。「精选」是内置分组（`builtin`），不可改名、删除。 */
export type BoardGroup = {
  /** 分组 id：内置精选固定为 `featured`，自定义分组由前端生成 */
  id: string;
  name: string;
  /** 图标名，对应 `components/board/boardGroupIcons.tsx` 里的登记表 */
  icon: string;
  /** `#rrggbb` */
  color: string;
  builtin?: boolean;
};

/** 一块板属于哪个分组；`group` 为空串表示不属于任何分组。 */
export type BoardMember = {
  path: string;
  group: string;
};

/** 侧栏布局：分组（含顺序）+ 成员（含组内顺序）。整表提交，见 `/boards/layout`。 */
export type BoardLayout = {
  groups: BoardGroup[];
  members: BoardMember[];
};

/** `GET /boards` 返回的一行。顺序即侧栏顺序：有分组的按分组与组内顺序，其余按 `updated_at` 降序。 */
export type BoardSummary = {
  /** 相对私有白板根目录的路径，形如 `2026-11-01-架构图.excalidraw` */
  path: string;
  /** 展示用标题（取自场景 JSON 顶层 `_title`，缺失时退回文件名） */
  title: string;
  /** 字节数，前端用来提示「文件较大」 */
  size: number;
  /** RFC3339，用于列表的「更新于」与排序 */
  updated_at: string;
  /** 是否在「精选」分组里（等价于 `group === 'featured'`）；老后端不返回该字段，按 false 处理 */
  featured?: boolean;
  /** 所属分组 id；缺失或空串表示不属于任何分组。老后端不返回该字段。 */
  group?: string;
};

/** `GET /boards/read` 返回体：场景 JSON 原文 + 标题 + 版本号。 */
export type BoardPayload = {
  path: string;
  title: string;
  /** 场景 JSON 原文（字符串，前端 JSON.parse 后交给 Excalidraw） */
  content: string;
  /** 服务端写入序号，用于并发检测（见 saveBoard 的 base_rev） */
  rev: number;
};

// ── 前端状态 ─────────────────────────────────────────

/** 画布内容：`.excalidraw` 场景 JSON 字符串（含 elements / appState / files） */
export type BoardScene = {
  /** `.excalidraw` 场景 JSON 字符串 */
  content: string;
  /** 白板标题，落在场景 JSON 顶层 `_title` */
  title: string;
};

/**
 * 保存状态机：
 * idle     — 无改动
 * dirty    — 有改动待保存（防抖计时中）
 * saving   — 请求在飞
 * saved    — 刚保存成功（短暂显示后回 idle）
 * error    — 保存失败，等下一次改动或手动重试
 * conflict — 服务端 rev 变了（别处改过），暂停自动保存，等用户决定
 */
export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict';

// ── boardClient 的入参 ───────────────────────────────

/** `boardClient.call()` 的可选参数（与私有文档 `CallOptions` 同构，各自独立） */
export type CallOptions = {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
};

export type RenameBoardArgs = {
  path: string;
  newPath: string;
  title?: string;
};

export type CreateBoardArgs = {
  path: string;
  title?: string;
};

// ── 组件 props ───────────────────────────────────────

/** 侧栏白板列表 */
export type BoardListProps = {
  boards: BoardSummary[] | null;
  /** 分组（顺序即侧栏顺序），至少包含内置的「精选」 */
  groups: BoardGroup[];
  activePath: string | null;
  loading: boolean;
  collapsed: boolean;
  headerStatus?: ReactNode;
  onSelect: (path: string) => void;
  onCreate: () => void;
  /** 适应画布（缩放到全部内容），无打开白板时禁用 */
  onFit: () => void;
  onRename: (board: BoardSummary) => void;
  onDelete: (board: BoardSummary) => void;
  /**
   * 侧栏布局变了（拖拽排序、跨分组拖动、右键移动、分组增删改排序）。
   * 整表提交，调用方负责乐观更新与落盘。
   */
  onLayoutChange: (layout: BoardLayout) => void;
  onToggleCollapse: () => void;
};

export type CanvasChange = {
  elements: readonly unknown[];
  appState: Record<string, unknown>;
  files: Record<string, unknown>;
  serialize: () => Scene;
};

/** 画布容器：Excalidraw 只在浏览器挂载，SSR 阶段由 BrowserOnly 兜住 */
export type BoardCanvasProps = {
  /** 切换白板时用，作为 React key 强制重建画布 */
  path: string;
  /** 场景 JSON 原文，交给 initialData 解析 */
  content: string;
  onChange: (change: CanvasChange) => void;
  /** 首次挂载拿到 excalidrawAPI，用于读取当前场景与滚动位置 */
  onReady: (api: ExcalidrawApi) => void;
  /**
   * 样式表与整包都就绪（即将渲染画布）时回调。
   * 页面据此把统一的 loading 淡出，避免两套占位交替造成闪烁。
   */
  onLoaded?: () => void;
  /**
   * 画布无法渲染（数据格式错误、整包加载失败、渲染异常）时回调。
   * 页面据此撤掉 loading，换成错误提示，避免一直转圈。
   */
  onError?: (message: string) => void;
  /**
   * 上面还有 loading 盖着。此时画布不淡入，等 loading 真正开始淡出再露出来，
   * 两者才不会抢帧。
   */
  hidden?: boolean;
};

/**
 * Excalidraw 的命令式 API 里本项目用到的子集。
 *
 * 不从 `@excalidraw/excalidraw` 直接 import 类型：那会把整包类型拉进
 * 每个引用 `boardTypes.ts` 的文件（包括不需要画布的列表页），
 * 拖慢 tsc 并让 `src/` 的依赖图变脏。这里只声明实际调用的方法。
 */
export type ExcalidrawApi = {
  getSceneElements: () => readonly unknown[];
  getAppState: () => Record<string, unknown>;
  getFiles: () => Record<string, unknown>;
  scrollToContent: (target?: unknown, opts?: Record<string, unknown>) => void;
  updateScene: (scene: Record<string, unknown>) => void;
};

/** 侧栏底部的保存状态灯 */
export type SaveIndicatorProps = {
  status: SaveStatus;
  /** 上次成功保存的时间戳（ms），null 表示本次会话还没存过 */
  savedAt: number | null;
  onRetry: () => void;
  onReload: () => void;
};
