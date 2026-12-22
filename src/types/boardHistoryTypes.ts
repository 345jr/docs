export type HistorySource = 'manual' | 'ai' | 'other' | '';

export type HistoryHint = {
  source: HistorySource;
  client?: string;
  session_id?: string;
  task_id?: string;
  message?: string;
  op?: string;
};

export type DiffCount = {
  added: number;
  removed: number;
  moved: number;
  modified: number;
};

export type ChangeSummary = {
  total: DiffCount;
  categories?: Record<string, DiffCount>;
  added_ids?: string[];
  removed_ids?: string[];
  reordered?: number;
  files_changed?: number;
  title_changed?: boolean;
  background_changed?: boolean;
  meaningful?: boolean;
};

export type HistoryBookmark = {
  rev: number;
  name: string;
  created_at?: string;
  updated_at?: string;
};

export type HistoryVersion = {
  rev: number;
  parent_rev: number;
  created_at: string;
  source: string;
  client: string;
  session_id?: string;
  task_id?: string;
  group_id: string;
  op: string;
  message: string;
  summary?: ChangeSummary;
  encoding?: string;
  restore_from?: number;
  bookmark?: string;
  current?: boolean;
};

export type HistoryGroup = {
  group_id: string;
  started_at: string;
  ended_at: string;
  first_rev: number;
  last_rev: number;
  source: string;
  client: string;
  session_id?: string;
  task_id?: string;
  op: string;
  summary?: ChangeSummary;
  deleted?: boolean;
  closed?: boolean;
  count?: number;
  bookmark?: HistoryBookmark | null;
  has_delete?: boolean;
  is_current?: boolean;
};

export type HistoryPage = {
  board_id: string;
  current_rev: number;
  history_available: boolean;
  groups: HistoryGroup[];
  next_cursor?: string;
  first_rev?: number;
  total_groups?: number;
};

export type HistoryEntriesPage = {
  board_id: string;
  group_id: string;
  entries: HistoryVersion[];
  next_cursor?: string;
};

export type HistoryReadResult = {
  board_id: string;
  rev: number;
  parent_rev: number;
  title: string;
  content: string;
  created_at: string;
  source: string;
  client: string;
  message: string;
  checksum: string;
  restore_from?: number;
};

export type HistoryDeletedEvent = {
  id: number;
  rev: number;
  prev_rev: number;
  group_id: string;
  element_ids: string[];
  count: number;
  message?: string;
  created_at: string;
};

export type HistoryDeletedPage = {
  board_id: string;
  events: HistoryDeletedEvent[];
  next_cursor?: string;
};

export type DiffElement = {
  id: string;
  type: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  to_x?: number;
  to_y?: number;
  text?: string;
};

export type HistoryDiff = {
  from_rev: number;
  to_rev: number;
  summary: ChangeSummary;
  added: DiffElement[];
  removed: DiffElement[];
  moved: DiffElement[];
  modified: DiffElement[];
  ids_mismatch: boolean;
  full_redraw: boolean;
  recommended: string;
  from_meta?: HistoryVersion;
  to_meta?: HistoryVersion;
};

export type RestoreResult = {
  ok: boolean;
  board_id: string;
  rev: number;
  unchanged?: boolean;
  message?: string;
  restored: number;
  skipped: number;
  restored_ids?: string[];
  skipped_ids?: string[];
  dependencies?: string[];
  warnings?: string[];
  updated_at?: string;
};

export type HistoryStats = {
  board_id: string;
  versions: number;
  snapshots: number;
  first_rev: number;
  latest_rev: number;
  first_at?: string;
  history_bytes: number;
  snapshot_bytes: number;
  delta_bytes: number;
  deleted_events: number;
  bookmarks: number;
};

export type TrashBoard = {
  board_id: string;
  path: string;
  title: string;
  rev: number;
  created_at: string;
  deleted_at: string;
  size: number;
  elements: number;
  has_history: boolean;
};

export type TrashPage = {
  boards: TrashBoard[];
  next_cursor?: string;
};

export type LocalDraft = {
  key: string;
  boardId: string;
  sessionId: string;
  tabId: string;
  seq: number;
  path: string;
  title: string;
  baseRev: number;
  requestId: string;
  createdAt: number;
  scene: string;
  kind: 'before-delete' | 'after-delete' | 'edit';
  beforeScenes?: {
    scene: string;
    requestId: string;
    title: string;
  }[];
};

export type HistoryFilter = 'all' | 'named' | 'ai' | 'deleted';