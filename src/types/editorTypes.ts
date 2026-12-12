import type {RefObject, ReactNode} from 'react';
import type {Node} from '@xyflow/react';
import type {Editor} from '@tiptap/react';

export type NewDraft = {
  path: string;
  fm: FrontMatter;
  body: string;
};

export type FrontMatter = Record<string, any>;

export type ArticleMeta = {
  fm: FrontMatter;
  category: string;
  fileName: string;
  ext: string;
  message: string;
};

export type CategoryOption = {
  path: string;
  label: string;
  depth: number;
};

export type NewCategoryInput = {
  path: string;
  label: string;
  description?: string;
};

export type PipelineRun = {
  head_sha?: string;
  status?: string;
  conclusion?: string | null;
};

export type PipelineStatus = {
  busy?: boolean;
  runs?: PipelineRun[];
};

export type Pipeline = {
  status: PipelineStatus | null;
  refresh: () => Promise<PipelineStatus | null>;
};

export type ArticleEditorProps = {
  token: string | null;
  path?: string | null;
  draft: NewDraft | null;
  categories: CategoryOption[];
  pipeline: Pipeline;
  scrollRef: RefObject<HTMLElement | null>;
  onSelect: (path: string | null) => void;
  onTreeChange: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onDraftSaved: (path: string) => void;
  pv: boolean;
  zen: boolean;
  onToggleZen: () => void;
};

export type TreeNode = {
  path: string;
  is_dir: boolean;
  label?: string;
  title?: string;
  name?: string;
  children?: TreeNode[];
};

export type SerializedNode =
  | {path: string; is_dir: true; children?: SerializedNode[]}
  | {path: string; is_dir: false};

export type BoardItem = {
  id: string;
  label: string;
  isDir: boolean;
  parentId: string | null;
};

export type SortNodeData = {label: string; isDir: boolean};

export type SortNode = Node<SortNodeData>;

export type SortDragState = {draggingId: string | null; dropTargetId: string | null};

export type CategorySelectProps = {
  value: string;
  onChange: (path: string) => void;
  categories: CategoryOption[];
  rootLabel?: string;
};

export type NewArticleProps = {
  categories: CategoryOption[];
  isPrivate: boolean;
  onCreate: (draft: NewDraft) => void;
  onCancel: () => void;
};

export type NewCategoryProps = {
  categories: CategoryOption[];
  isPrivate: boolean;
  onCreate: (input: NewCategoryInput) => Promise<boolean> | boolean;
  onCancel: () => void;
};

export type BuildStepState = 'done' | 'active' | 'pending' | 'fail';

export type BuildStepsProps = {
  phase: string;
  activeStep: number;
  inline?: boolean;
};

export type SortManagerProps = {
  open: boolean;
  tree: TreeNode[];
  token: string | null;
  pipeline: Pipeline;
  onTreeChange?: () => void;
  onClose: () => void;
};

export type CaretStyle = 'line' | 'block' | 'underline' | 'outline';

export type SmoothCaretProps = {
  editor: Editor | null;
  caretStyle: CaretStyle;
};

export type TreeItemProps = {
  node: TreeNode;
  active?: string | null;
  onSelect: (path: string) => void;
};

export type CategoryItemProps = TreeItemProps;

export type FileTreeProps = {
  tree: TreeNode[];
  active?: string | null;
  onSelect: (path: string) => void;
};

export type LoginProps = {onLogin: (token: string) => void};

export type TopBuildStatusProps = {pipeline: Pipeline};

export type EditorHandle = {view: {dom: HTMLElement}};

export type TiptapBodyProps = {
  initialMarkdown: string;
  onChange: (md: string) => void;
  editorRef: RefObject<EditorHandle | null>;
  caretStyle: CaretStyle;
};

export type ToolbarProps = {editor: Editor};

export type ToolBtnProps = {
  icon: ReactNode;
  title: string;
  active?: boolean;
  onClick: () => void;
};

export type TagsFieldProps = {
  value?: string | string[];
  onChange: (tags: string[]) => void;
};

export type MetaFormProps = {
  fm: FrontMatter;
  setFm: (updater: (prev: FrontMatter) => FrontMatter) => void;
};
