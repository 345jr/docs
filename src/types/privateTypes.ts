export type FileEntry = {
  path: string;
  name: string;
  is_dir: boolean;
  label?: string;
  title?: string;
  children?: FileEntry[];
};

export type CallOptions = {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
};

export type UnlockPayload = {token: string; error?: string};

export type DocEntry = {
  path: string;
  title: string;
  content: string;
};

export type SidebarItem =
  | {
      type: 'category';
      label: string;
      collapsible: true;
      collapsed: false;
      href: string;
      items: SidebarItem[];
    }
  | {
      type: 'link';
      href: string;
      label: string;
    };

export type Crumb = {
  label: string;
  href: string | null;
};

export type TocItem = {
  id: string;
  value: string;
  level: number;
};

export type SaveDocArgs = {
  path: string;
  content: string;
};

export type MoveDocArgs = {
  path: string;
  newPath: string;
  content?: string;
};

export type SaveCategoryArgs = {
  path: string;
  label: string;
  description?: string;
};

export type PrivateBreadcrumbsProps = {
  crumbs?: Crumb[];
};

export type CategoryIndexProps = {
  node: FileEntry;
};

export type MarkdownViewProps = {
  content?: string;
  title?: string | null;
};
