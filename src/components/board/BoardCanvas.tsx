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

const SEARCH_ZH: Record<string, string> = {
  'Find on canvas': '在画布中查找',
  'Find text on canvas...': '在画布中查找文本…',
  'No matches found...': '未找到匹配内容',
};

const RESULT_COUNT_PATTERN = /^(\s*\d+\s*\/\s*)?(\d+) results?\s*$/;

function localizeCanvasText(root: HTMLElement): void {
  const input = root.querySelector<HTMLInputElement>('.layer-ui__search input');
  if (input) {
    const placeholder = SEARCH_ZH[input.placeholder];
    if (placeholder) input.placeholder = placeholder;
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const text = node.nodeValue ?? '';
    const trimmed = text.trim();
    const mapped = SEARCH_ZH[trimmed];
    if (mapped) {
      node.nodeValue = text.replace(trimmed, mapped);
    } else if (RESULT_COUNT_PATTERN.test(trimmed)) {
      node.nodeValue = trimmed.replace(
        RESULT_COUNT_PATTERN,
        (_match, prefix: string | undefined, count: string) =>
          `${prefix ?? ''}${count} 个结果`,
      );
    }
    node = walker.nextNode();
  }
}

const searchIcon = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true">
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </svg>
);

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
  stylesheet: string;
  fontsPath: string;
};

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
    return content;
  }
}

type ExcalidrawModule = typeof import('@excalidraw/excalidraw');
let modulePromise: Promise<ExcalidrawModule> | null = null;

function loadExcalidraw(): Promise<ExcalidrawModule> {
  if (!modulePromise) modulePromise = import('@excalidraw/excalidraw');
  return modulePromise;
}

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
  revision,
  onChange,
  onReady,
  onLoaded,
  onError,
  hidden = false,
  readOnly = false,
  onViewport,
  initialViewport,
}: BoardCanvasProps): React.ReactNode {
  const assets = usePluginData('excalidraw-assets') as AssetsData;
  const stylesheetHref = useBaseUrl(assets.stylesheet);
  const fontsPath = useBaseUrl(assets.fontsPath);
  const {colorMode} = useColorMode();
  const theme = colorMode === 'dark' ? 'dark' : 'light';
  const [ready, setReady] = useState(false);
  const [issue, setIssue] = useState<string | null>(null);
  const [mod, setMod] = useState<ExcalidrawModule | null>(null);
  const paintedRef = useRef(false);
  const reportedRef = useRef(false);
  const validatedRef = useRef(false);
  const hostRef = useRef<HTMLDivElement | null>(null);

  const report = useCallback(
    (message: string) => {
      if (reportedRef.current) return;
      reportedRef.current = true;
      setIssue(message);
      onError?.(message);
    },
    [onError],
  );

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

  const initialRef = useRef<Record<string, unknown> | null>(null);
  if (initialRef.current === null) {
    const base = toInitialData(content);
    if (initialViewport) {
      const appState = (base.appState as Record<string, unknown> | undefined) || {};
      base.appState = {...appState, ...initialViewport};
    }
    initialRef.current = base;
  }
  const lastSigRef = useRef<string | null>(null);
  if (lastSigRef.current === null) lastSigRef.current = sceneSignature(content);
  const apiRef = useRef<ExcalidrawApi | null>(null);
  const appliedRevisionRef = useRef<number | undefined>(revision);

  // 移动端只读查看时，首次打开自动缩小到能看见整块白板。
  const fittedPathRef = useRef<string | null>(null);
  useEffect(() => {
    if (!readOnly || !ready || issue) return undefined;
    if (fittedPathRef.current === path) return undefined;
    const timer = window.setTimeout(() => {
      const api = apiRef.current;
      if (!api) return;
      fittedPathRef.current = path;
      api.scrollToContent(undefined, {fitToContent: true, animate: false});
    }, 180);
    return () => window.clearTimeout(timer);
  }, [readOnly, ready, issue, path]);

  useEffect(() => {
    if (!ready || issue) return;
    if (appliedRevisionRef.current === revision) return;
    const next = toInitialData(content);
    initialRef.current = next;
    const api = apiRef.current;
    if (!api) return;
    appliedRevisionRef.current = revision;
    const files = (next.files ?? {}) as Record<string, unknown>;
    api.updateScene({elements: next.elements, captureUpdate: 'never'});
    const binary: Record<string, unknown>[] = [];
    for (const [id, file] of Object.entries(files)) {
      const f = (file ?? {}) as Record<string, unknown>;
      const dataURL = f.dataURL;
      if (typeof dataURL !== 'string' || !dataURL.startsWith('data:')) continue;
      binary.push({...f, id: typeof f.id === 'string' ? f.id : id});
    }
    if (binary.length > 0) api.addFiles(binary);
  }, [revision, content, ready, issue]);

  useEffect(() => {
    (window as unknown as {EXCALIDRAW_ASSET_PATH?: string}).EXCALIDRAW_ASSET_PATH =
      fontsPath;
    let cancelled = false;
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

  useEffect(() => {
    if (!ready || !mod) return undefined;
    const host = hostRef.current;
    if (!host) return undefined;
    let frame = 0;
    const run = () => {
      frame = 0;
      localizeCanvasText(host);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(run);
    };
    schedule();
    const observer = new MutationObserver(schedule);
    observer.observe(host, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['placeholder'],
    });
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [ready, mod]);

  if (issue) return null;

  if (!ready || !mod) return null;

  const {Excalidraw, MainMenu, serializeAsJSON} = mod;
  const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

  return (
    <div
      ref={hostRef}
      className={readOnly ? `${styles.canvasHost} ${styles.viewOnly}` : styles.canvasHost}
      data-obscured={hidden ? '' : undefined}>
      <CanvasErrorBoundary onError={report}>
        <Excalidraw
          key={path}
          langCode="zh-CN"
          aiEnabled={false}
          theme={theme}
          viewModeEnabled={readOnly}
          initialData={initialRef.current}
          excalidrawAPI={(api) => {
            apiRef.current = api as unknown as ExcalidrawApi;
            onReady(api as unknown as ExcalidrawApi);
          }}
          onChange={(elements, appState, files) => {
            paintedRef.current = true;
            if (onViewport) {
              const a = appState as unknown as Record<string, unknown>;
              onViewport({scrollX: a.scrollX, scrollY: a.scrollY, zoom: a.zoom});
            }
            if (readOnly) return;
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
          }}>
          <MainMenu>
            <MainMenu.DefaultItems.LoadScene />
            <MainMenu.DefaultItems.SaveToActiveFile />
            <MainMenu.DefaultItems.Export />
            <MainMenu.DefaultItems.SaveAsImage />
            <MainMenu.Item
              icon={searchIcon}
              shortcut={isMac ? 'Cmd+F' : 'Ctrl+F'}
              data-testid="search-menu-button"
              onSelect={() => {
                apiRef.current?.updateScene({
                  appState: {openSidebar: {name: 'default', tab: 'search'}},
                });
              }}>
              在画布中查找
            </MainMenu.Item>
            <MainMenu.DefaultItems.Help />
            <MainMenu.DefaultItems.ClearCanvas />
            <MainMenu.Separator />
            <MainMenu.DefaultItems.ChangeCanvasBackground />
          </MainMenu>
        </Excalidraw>
      </CanvasErrorBoundary>
    </div>
  );
}
