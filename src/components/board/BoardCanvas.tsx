/**
 * Excalidraw 画布的浏览器端封装。
 *
 * 只有这个文件 import `@excalidraw/excalidraw`，且必须由调用方用
 * BrowserOnly + React.lazy 引入：
 *   1. Excalidraw 依赖 canvas / window，SSR 会直接炸（上游明确要求客户端渲染）；
 *   2. 整包 ~1MB gzip，不能让首页/文档页替它买单。
 *
 * 样式与字体不在 import 里，由 `plugins/excalidraw-assets` 拷到版本化目录，
 * 这里在画布挂载前注入 <link> 并设置 window.EXCALIDRAW_ASSET_PATH。
 */

import React, {useCallback, useEffect, useRef, useState} from 'react';
import {usePluginData} from '@docusaurus/useGlobalData';
import useBaseUrl from '@docusaurus/useBaseUrl';
import {useColorMode} from '@docusaurus/theme-common';
import type {BoardCanvasProps, ExcalidrawApi} from '../../types/boardTypes';
import {ensureScene} from '../../utils/boardScene';
import {findSceneIssue} from '../../utils/boardValidate';
import {changeSignature} from '../../utils/boardPatch';
import type {Scene} from '../../utils/boardPatch';
import styles from './styles.module.css';

const SCENE_ERROR_PATTERN =
  /order key|restore|scene|element|excalidraw|invalid|unexpected token/i;

const PAINT_TIMEOUT_MS = 15000;

type BoundaryProps = {
  onError: (message: string) => void;
  children: React.ReactNode;
};

class CanvasErrorBoundary extends React.Component<BoundaryProps, {broken: boolean}> {
  state = {broken: false};

  static getDerivedStateFromError(): {broken: boolean} {
    return {broken: true};
  }

  componentDidCatch(error: unknown): void {
    this.props.onError(error instanceof Error ? error.message : String(error));
  }

  render(): React.ReactNode {
    return this.state.broken ? null : this.props.children;
  }
}

type AssetsData = {
  version: string;
  baseDir: string;
  /** 相对 baseUrl，如 assets/excalidraw/0.18.1/index.css */
  stylesheet: string;
  /** 末尾带斜杠，如 assets/excalidraw/0.18.1/ */
  fontsPath: string;
};

/**
 * 按需注入白板样式表，同一页面多次挂载只注入一次。
 * 用 <link> 而不是 import：见 plugins/excalidraw-assets 顶部注释。
 */
const styleCache = new Map<string, Promise<void>>();

function loadStylesheet(href: string): Promise<void> {
  const cached = styleCache.get(href);
  if (cached) return cached;
  const p = new Promise<void>((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => reject(new Error(`样式加载失败: ${href}`));
    document.head.appendChild(link);
  });
  styleCache.set(href, p);
  return p;
}

/**
 * 内容签名：只取 elements 与 files，忽略 appState。
 *
 * appState 里混着 scrollX/zoom/选中态等视图信息（部分还会随交互变化），
 * 用整份 JSON 做签名会把「滚动画布」也当成改动。这里更进一步——连
 * JSON.stringify 都不做，只读每个元素的 id / version / versionNonce，
 * 拖动时每帧都能便宜地跑一遍。
 */
function sceneSignature(content: string): string {
  try {
    const s = JSON.parse(content) as Record<string, unknown>;
    const elements = Array.isArray(s.elements) ? s.elements : [];
    const files =
      s.files && typeof s.files === 'object' && !Array.isArray(s.files)
        ? (s.files as Record<string, unknown>)
        : {};
    return changeSignature(elements, files);
  } catch {
    // 解析失败时退回全文比较，宁可多存一次也不要丢改动
    return content;
  }
}

/** 模块级缓存：动态 import 只跑一次。 */
type ExcalidrawModule = typeof import('@excalidraw/excalidraw');
let modulePromise: Promise<ExcalidrawModule> | null = null;

function loadExcalidraw(): Promise<ExcalidrawModule> {
  if (!modulePromise) modulePromise = import('@excalidraw/excalidraw');
  return modulePromise;
}

/**
 * 场景 JSON → Excalidraw 的 initialData。
 * 解析失败时返回空场景，保证画布一定挂得上（坏数据不应该白屏）。
 */
function toInitialData(content: string): Record<string, unknown> {
  try {
    const scene: unknown = JSON.parse(ensureScene(content));
    if (!scene || typeof scene !== 'object' || Array.isArray(scene)) {
      return {elements: []};
    }
    const s = scene as Record<string, unknown>;
    const asObject = (v: unknown): Record<string, unknown> =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? (v as Record<string, unknown>)
        : {};
    return {
      elements: Array.isArray(s.elements) ? s.elements : [],
      appState: asObject(s.appState),
      files: asObject(s.files),
      scrollToContent: true,
    };
  } catch {
    return {elements: []};
  }
}

export default function BoardCanvas({
  path,
  content,
  onChange,
  onReady,
  onLoaded,
  onError,
  hidden = false,
}: BoardCanvasProps): React.ReactNode {
  const assets = usePluginData('excalidraw-assets') as AssetsData;
  // 必须走 useBaseUrl：相对路径会被解析成「当前页面目录 + 相对路径」，
  // 在 /whiteboard/<文件名> 下就变成 /whiteboard/assets/... 而 404。
  // useBaseUrl 返回的是绝对路径（含 baseUrl 前缀），两种页面都能用。
  const stylesheetHref = useBaseUrl(assets.stylesheet);
  const fontsPath = useBaseUrl(assets.fontsPath);
  // colorMode 只在客户端可用（SSG 阶段没有 ColorModeProvider）。
  // 本组件由 BrowserOnly 包住，所以放在这里取是安全的；
  // 放在页面顶层会让 `docusaurus build` 的 SSG 直接抛 ReactContextError。
  const {colorMode} = useColorMode();
  const theme = colorMode === 'dark' ? 'dark' : 'light';
  const [ready, setReady] = useState(false);
  const [issue, setIssue] = useState<string | null>(null);
  const [mod, setMod] = useState<ExcalidrawModule | null>(null);
  const paintedRef = useRef(false);
  const reportedRef = useRef(false);
  const validatedRef = useRef(false);

  const report = useCallback(
    (message: string) => {
      if (reportedRef.current) return;
      reportedRef.current = true;
      setIssue(message);
      onError?.(message);
    },
    [onError],
  );

  // 整包与样式就绪后通知页面：页面据此把统一的 loading 淡出。
  // 不能只依赖 Suspense 的 fallback —— 那会在「模块已下载但还没渲染」的
  // 一两帧里露出另一套占位，视觉上就是闪一下。
  useEffect(() => {
    if (ready && mod) onLoaded?.();
  }, [ready, mod, onLoaded]);

  useEffect(() => {
    if (validatedRef.current) return;
    validatedRef.current = true;
    const found = findSceneIssue(content);
    if (found) report(`${found.message}：${found.detail}`);
  }, [content, report]);

  useEffect(() => {
    const onRejection = (event: PromiseRejectionEvent) => {
      if (paintedRef.current || reportedRef.current) return;
      const reason: unknown = event.reason;
      const message = reason instanceof Error ? reason.message : String(reason);
      if (!SCENE_ERROR_PATTERN.test(message)) return;
      report(message);
    };
    window.addEventListener('unhandledrejection', onRejection);
    return () => window.removeEventListener('unhandledrejection', onRejection);
  }, [report]);

  useEffect(() => {
    if (!ready || !mod || issue) return undefined;
    const timer = window.setTimeout(() => {
      if (!paintedRef.current) report('画布迟迟没有完成渲染');
    }, PAINT_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [ready, mod, issue, report]);

  // 初始场景只取一次：之后内容变化由画布自己管。若每次保存后都用服务端
  // 内容重建 initialData，用户正在画的图会被重置回上一版。
  const initialRef = useRef<Record<string, unknown> | null>(null);
  if (initialRef.current === null) initialRef.current = toInitialData(content);
  // 上一次已知的内容签名：挂载时先用初始场景打底，避免画布初始化
  // 立刻触发一次「内容变了」的假保存。
  const lastSigRef = useRef<string | null>(null);
  if (lastSigRef.current === null) lastSigRef.current = sceneSignature(content);

  useEffect(() => {
    // EXCALIDRAW_ASSET_PATH 必须在整包被求值前设好：它决定字体从哪拉，
    // 未设置时上游会退到 esm.sh CDN。
    (window as unknown as {EXCALIDRAW_ASSET_PATH?: string}).EXCALIDRAW_ASSET_PATH =
      fontsPath;
    let cancelled = false;
    // 样式与模块并行拉，两者都就绪才挂载画布（否则首帧没有样式，闪一下）
    Promise.all([loadStylesheet(stylesheetHref), loadExcalidraw()])
      .then(([, m]) => {
        if (cancelled) return;
        setMod(m);
        setReady(true);
      })
      .catch((err: Error) => {
        if (!cancelled) report(`白板组件加载失败：${err.message}`);
      });
    return () => {
      cancelled = true;
    };
  }, [fontsPath, stylesheetHref, report]);

  if (issue) return null;

  // 等待期间不渲染任何占位：页面的统一 loading 正盖在上面，
  // 这里再画一层文字就会在淡出瞬间露出「第二套样式」。
  if (!ready || !mod) return null;

  const {Excalidraw, serializeAsJSON} = mod;

  return (
    <div className={styles.canvasHost} data-obscured={hidden ? '' : undefined}>
      <CanvasErrorBoundary onError={report}>
        <Excalidraw
          key={path}
          langCode="zh-CN"
          theme={theme}
          initialData={initialRef.current}
          // 这里不标注参数类型，交给 ExcalidrawProps 的上下文推导：
          // 上游用的是 OrderedExcalidrawElement / AppState / BinaryFiles，
          // 手写宽松类型（unknown / Record）会因为逆变而无法赋值。
          excalidrawAPI={(api) => onReady(api as unknown as ExcalidrawApi)}
          onChange={(elements, appState, files) => {
            paintedRef.current = true;
            // onChange 也会被「滚动 / 选中 / hover」这类纯视图变化触发，
            // 只有 elements + files 变了才是真的内容变化，否则会刚存完就变脏、
            const sig = changeSignature(elements, files as Record<string, unknown>);
            if (sig === lastSigRef.current) return;
            lastSigRef.current = sig;
            onChange({
              elements,
              appState: appState as unknown as Record<string, unknown>,
              files: files as unknown as Record<string, unknown>,
              serialize: () =>
                JSON.parse(
                  serializeAsJSON(
                    elements as never,
                    appState as never,
                    files as never,
                    'local',
                  ),
                ) as Scene,
            });
          }}
        />
      </CanvasErrorBoundary>
    </div>
  );
}
