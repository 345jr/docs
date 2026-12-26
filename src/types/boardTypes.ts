import type {ReactNode} from 'react';
import type {Scene} from '../utils/boardPatch';
import type {HistoryHint} from '../types/boardHistoryTypes';

export type BoardGroup = {
  id: string;
  name: string;
  icon: string;
  color: string;
  builtin?: boolean;
};

export type BoardMember = {
  path: string;
  group: string;
};

export type BoardLayout = {
  groups: BoardGroup[];
  members: BoardMember[];
  featured: string[];
};

export type BoardSummary = {
  path: string;
  title: string;
  size: number;
  updated_at: string;
  featured?: boolean;
  group?: string;
  featuredRank?: number;
  groupRank?: number;
  board_id?: string;
};

export type BoardInfo = {
  path: string;
  board_id?: string;
  history_available?: boolean;
  first_rev?: number;
  projection_error?: string;
  title: string;
  rev: number;
  created_at: string;
  updated_at: string;
  human_bytes: number;
  agent_bytes: number;
  disk_bytes: number;
  elements: number;
  images: number;
};

export type BoardPayload = {
  path: string;
  board_id?: string;
  history_available?: boolean;
  first_rev?: number;
  title: string;
  content: string;
  rev: number;
  updated_at?: string;
  size?: number;
};

export type BoardScene = {
  content: string;
  title: string;
};

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict';

export type CallOptions = {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
};

export type RenameBoardArgs = {
  path: string;
  newPath: string;
  title?: string;
  boardId?: string;
  requestId?: string;
  history?: HistoryHint;
};

export type CreateBoardArgs = {
  path: string;
  title?: string;
  requestId?: string;
  history?: HistoryHint;
};

export type BoardListProps = {
  boards: BoardSummary[] | null;
  groups: BoardGroup[];
  issues?: Record<string, string>;
  activePath: string | null;
  loading: boolean;
  collapsed: boolean;
  variant?: 'sidebar' | 'mobile';
  readOnly?: boolean;
  headerStatus?: ReactNode;
  searchAction?: ReactNode;
  onSelect: (path: string) => void;
  onCreate: () => void;
  onFit: () => void;
  onInfo: (board: BoardSummary) => void;
  onSummary: (board: BoardSummary) => void;
  onRename: (board: BoardSummary) => void;
  onDelete: (board: BoardSummary) => void;
  onLayoutChange: (layout: BoardLayout) => void;
  onToggleCollapse: () => void;
};

export type CanvasChange = {
  elements: readonly unknown[];
  appState: Record<string, unknown>;
  files: Record<string, unknown>;
  serialize: () => Scene;
};

export type BoardCanvasProps = {
  path: string;
  content: string;
  revision?: number;
  onChange: (change: CanvasChange) => void;
  onReady: (api: ExcalidrawApi) => void;
  onLoaded?: () => void;
  onError?: (message: string) => void;
  hidden?: boolean;
  readOnly?: boolean;
  onViewport?: (appState: Record<string, unknown>) => void;
  initialViewport?: Record<string, unknown> | null;
};

export type ExcalidrawApi = {
  getSceneElements: () => readonly unknown[];
  getAppState: () => Record<string, unknown>;
  getFiles: () => Record<string, unknown>;
  scrollToContent: (target?: unknown, opts?: Record<string, unknown>) => void;
  updateScene: (scene: Record<string, unknown>) => void;
  addFiles: (files: Record<string, unknown>[]) => void;
};

export type SaveIndicatorProps = {
  status: SaveStatus;
  savedAt: number | null;
  onRetry: () => void;
  onReload: () => void;
};
