import React, {useEffect, useMemo, useState} from 'react';
import {useLocation} from '@docusaurus/router';
import clsx from 'clsx';
import Layout from '@theme/Layout';
import Link from '@docusaurus/Link';
import IconHome from '@theme/Icon/Home';
import {
  HtmlClassNameProvider,
  ThemeClassNames,
  useWindowSize,
} from '@docusaurus/theme-common';
import {DocsSidebarProvider} from '@docusaurus/plugin-content-docs/client';
import DocRootLayout from '@theme/DocRoot/Layout';
import TOC from '@theme/TOC';
import TOCCollapsible from '@theme/TOCCollapsible';
import {marked} from 'marked';
import type {Tokens} from 'marked';
import toast, {Toaster} from 'react-hot-toast';
import MarkdownView from '../components/private/MarkdownView';
import LoginForm from '../components/LoginForm';
import {fetchTree, readDoc} from '../utils/privateClient';
import {UNAUTHORIZED_EVENT, probeSession, unlock} from '../utils/privateAuth';
import type {
  CategoryIndexProps,
  Crumb,
  DocEntry,
  FileEntry,
  PrivateBreadcrumbsProps,
  SidebarItem,
  TocItem,
} from '../types/privateTypes';
import styles from './private.styles.module.css';

function extractTitle(raw: string): string | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw);
  if (!m) return null;
  const line = m[1].split('\n').find((l) => /^title\s*:/.test(l.trim()));
  if (!line) return null;
  const v = line.slice(line.indexOf(':') + 1).trim();
  return (v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))
    ? v.slice(1, -1)
    : v;
}

function stripFrontMatter(raw: string): string {
  const m = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(raw);
  return m ? raw.slice(m[0].length) : raw;
}

function extractLeadingTitle(content: string): {body: string; title: string | null} {
  const m = /^#[ \t]+([^\n]*)\n?/.exec(content);
  if (!m) return {body: content, title: null};
  const title = m[1].replace(/\s+#+\s*$/, '').trim();
  if (!title) return {body: content, title: null};
  return {body: content.slice(m[0].length).replace(/^\n+/, ''), title};
}

const stripExt = (p: string) => p.replace(/\.mdx?$/, '');

function toSidebarItems(nodes: FileEntry[] | null | undefined): SidebarItem[] {
  return (nodes || [])
    .filter((n) => n.is_dir || /\.mdx?$/i.test(n.name))
    .map((n) =>
      n.is_dir
        ? {
            type: 'category',
            label: n.label || n.name,
            collapsible: true,
            collapsed: false,
            href: `/private/${n.path}`,
            items: toSidebarItems(n.children),
          }
        : {
            type: 'link',
            href: `/private/${stripExt(n.path)}`,
            label: n.title || stripExt(n.name),
          },
    );
}

function findDocBySlug(
  nodes: FileEntry[] | null | undefined,
  slug: string,
): FileEntry | null {
  for (const n of nodes || []) {
    if (!n.is_dir) {
      if (stripExt(n.path) === slug) return n;
    } else {
      const hit: FileEntry | null = findDocBySlug(n.children, slug);
      if (hit) return hit;
    }
  }
  return null;
}

function findCategoryBySlug(
  nodes: FileEntry[] | null | undefined,
  slug: string,
): FileEntry | null {
  for (const n of nodes || []) {
    if (!n.is_dir) continue;
    if (n.path === slug) return n;
    const hit: FileEntry | null = findCategoryBySlug(n.children, slug);
    if (hit) return hit;
  }
  return null;
}

function docLabel(node: FileEntry): string {
  return node.title || stripExt(node.name);
}

function findCategoryByPath(
  nodes: FileEntry[] | null | undefined,
  path: string,
): FileEntry | null {
  for (const n of nodes || []) {
    if (!n.is_dir) continue;
    if (n.path === path) return n;
    const hit: FileEntry | null = findCategoryByPath(n.children, path);
    if (hit) return hit;
  }
  return null;
}

function buildCrumbs(tree: FileEntry[], slug: string, currentLabel: string): Crumb[] {
  const parts = slug.split('/');
  const dirParts = parts.slice(0, -1);
  const items: Crumb[] = [];
  const acc: string[] = [];
  for (const p of dirParts) {
    acc.push(p);
    const path = acc.join('/');
    const node = findCategoryByPath(tree, path);
    items.push({label: node ? node.label || node.name : p, href: `/private/${path}`});
  }
  items.push({label: currentLabel, href: null});
  return items;
}

function PrivateBreadcrumbs({crumbs}: PrivateBreadcrumbsProps) {
  if (!crumbs || crumbs.length === 0) return null;
  return (
    <nav
      className={clsx(ThemeClassNames.docs.docBreadcrumbs, styles.breadcrumbsContainer)}
      aria-label="Breadcrumbs">
      <ul className="breadcrumbs">
        <li className="breadcrumbs__item">
          <Link aria-label="首页" className="breadcrumbs__link" href="/">
            <IconHome className={styles.breadcrumbHomeIcon} />
          </Link>
        </li>
        {crumbs.map((c, i) => {
          const isLast = i === crumbs.length - 1;
          return (
            <li
              key={c.href || c.label}
              className={clsx('breadcrumbs__item', {
                'breadcrumbs__item--active': isLast,
              })}>
              {c.href ? (
                <Link className="breadcrumbs__link" href={c.href}>
                  <span>{c.label}</span>
                </Link>
              ) : (
                <span className="breadcrumbs__link">{c.label}</span>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function slugifyHeading(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

function extractToc(content?: string): TocItem[] {
  try {
    return marked
      .lexer(content || '')
      .filter((t): t is Tokens.Heading => t.type === 'heading')
      .filter((h) => h.depth >= 2 && h.depth <= 3)
      .map((h) => ({id: slugifyHeading(h.text), value: h.text, level: h.depth}));
  } catch {
    return [];
  }
}

function CategoryIndex({node}: CategoryIndexProps) {
  const items = (node.children || []).filter(
    (n) => n.is_dir || /\.mdx?$/i.test(n.name),
  );
  return (
    <div>
      <header>
        <h1 className={styles.indexTitle}>{node.label || node.name}</h1>
      </header>
      {items.length === 0 ? (
        <p className={styles.placeholder}>这个分类下还没有文档。</p>
      ) : (
        <div className="row">
          {items.map((n) => (
            <div key={n.path} className={clsx('col col--6', styles.cardCol)}>
              <Link
                className={clsx('card padding--lg', styles.card)}
                to={`/private/${n.is_dir ? n.path : stripExt(n.path)}`}>
                <h2 className={styles.cardTitle}>
                  <span className={styles.cardIcon}>{n.is_dir ? '🗃' : '📄️'}</span>
                  {n.is_dir
                    ? n.label || n.name
                    : n.title || stripExt(n.name)}
                </h2>
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function PrivatePage() {
  const location = useLocation();
  const windowSize = useWindowSize();

  const [mounted, setMounted] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [tree, setTree] = useState<FileEntry[] | null>(null);
  const [doc, setDoc] = useState<DocEntry | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(false);

  const slug = (() => {
    try {
      return decodeURIComponent(location.pathname.replace(/^\/private\/?/, ''));
    } catch {
      return location.pathname.replace(/^\/private\/?/, '');
    }
  })();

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
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      setAuthed(false);
      setTree(null);
      setDoc(null);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  useEffect(() => {
    if (!authed) return undefined;
    let cancelled = false;
    fetchTree()
      .then((items) => {
        if (!cancelled) setTree(items || []);
      })
      .catch((err: Error) => {
        if (!cancelled) toast.error(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [authed]);

  useEffect(() => {
    if (!authed || !tree) return undefined;
    if (!slug || findCategoryBySlug(tree, slug)) {
      setDoc(null);
      setLoadingDoc(false);
      return undefined;
    }
    const node = findDocBySlug(tree, slug);
    if (!node) {
      setDoc(null);
      return undefined;
    }
    if (doc?.path === node.path) return undefined;
    let cancelled = false;
    setLoadingDoc(true);
    readDoc(node.path)
      .then((raw) => {
        if (cancelled) return;
        const {body, title} = extractLeadingTitle(stripFrontMatter(raw));
        setDoc({
          path: node.path,
          title: title || extractTitle(raw) || docLabel(node),
          content: body,
        });
        setLoadingDoc(false);
      })
      .catch((err: Error) => {
        if (!cancelled) {
          toast.error(err.message);
          setLoadingDoc(false);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, tree, authed]);

  const sidebarItems = useMemo(() => toSidebarItems(tree), [tree]);
  const category = useMemo(
    () => (slug ? findCategoryBySlug(tree, slug) : null),
    [slug, tree],
  );
  const toc = useMemo(() => extractToc(doc?.content), [doc]);

  const crumbs = useMemo(() => {
    if (!slug || !tree) return [];
    if (category) {
      return buildCrumbs(tree, `${slug}/x`, category.label || category.name);
    }
    if (doc) return buildCrumbs(tree, slug, doc.title);
    return [];
  }, [slug, tree, category, doc]);

  useEffect(() => {
    document.title = doc
      ? `${doc.title} | Lopop Docs`
      : category
        ? `${category.label || category.name} | Lopop Docs`
        : '私有文档 | Lopop Docs';
  }, [doc, category]);

  const tocDesktop =
    toc.length > 0 && (windowSize === 'desktop' || windowSize === 'ssr') ? (
      <TOC
        toc={toc}
        minHeadingLevel={2}
        maxHeadingLevel={3}
        className={ThemeClassNames.docs.docTocDesktop}
      />
    ) : undefined;
  const tocMobile =
    toc.length > 0 ? (
      <TOCCollapsible
        toc={toc}
        minHeadingLevel={2}
        maxHeadingLevel={3}
        className={clsx(ThemeClassNames.docs.docTocMobile, styles.tocMobile)}
      />
    ) : undefined;

  return (
    <Layout title="私有文档" description="仅自己可见的私有文档">
      <Toaster position="top-center" toastOptions={{duration: 4000}} />
      {!mounted || checking ? null : !authed ? (
        <LoginForm
          title="私有文档"
          onSubmit={async (key) => {
            await unlock(key);
            setAuthed(true);
            toast.success('已解锁');
          }}
        />
      ) : (
        <HtmlClassNameProvider
          className={clsx(ThemeClassNames.wrapper.docsPages, ThemeClassNames.page.docsDocPage)}>
          <DocsSidebarProvider name="private" items={sidebarItems}>
            <DocRootLayout>
              <div className="row">
                <div className={clsx('col', styles.docItemCol)}>
                  <div className={styles.docItemContainer}>
                    <article>
                      <PrivateBreadcrumbs crumbs={crumbs} />
                      {tocMobile}
                      {category ? (
                        <CategoryIndex node={category} />
                      ) : loadingDoc ? (
                        <p className={styles.placeholder}>加载中…</p>
                      ) : doc ? (
                        <MarkdownView content={doc.content} title={doc.title} />
                      ) : slug ? (
                        <p className={styles.placeholder}>没有找到这篇私有文档。</p>
                      ) : (
                        <p className={styles.placeholder}>
                          {tree && tree.length > 0
                            ? '从左侧选择一篇文档。'
                            : '还没有私有文档。在「在线编辑」中切到私有模式即可新建。'}
                        </p>
                      )}
                    </article>
                  </div>
                </div>
                {tocDesktop && <div className="col col--3">{tocDesktop}</div>}
              </div>
            </DocRootLayout>
          </DocsSidebarProvider>
        </HtmlClassNameProvider>
      )}
    </Layout>
  );
}
