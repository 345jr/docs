import React, {useMemo, useState} from 'react';
import {Dialog} from '@base-ui/react/dialog';
import type {LocalDraft} from '../../types/boardHistoryTypes';
import {formatHM, localDayKey} from '../../utils/boardHistory';
import boardStyles from './styles.module.css';
import styles from './history.module.css';

type Props = {
  open: boolean;
  drafts: LocalDraft[];
  currentContent: string;
  busy: boolean;
  onClose: () => void;
  onDiscard: (drafts: LocalDraft[]) => void;
  onRestore: (draft: LocalDraft) => void;
  onSaveAs: (draft: LocalDraft) => void;
};

type DiffSummary = {
  elements: number;
  added: number;
  removed: number;
  modified: number;
  files: number;
};

function sceneElements(content: string): Record<string, unknown>[] {
  try {
    const doc = JSON.parse(content) as {elements?: unknown};
    return Array.isArray(doc.elements)
      ? (doc.elements as Record<string, unknown>[]).filter((e) => e && e.isDeleted !== true)
      : [];
  } catch {
    return [];
  }
}

function summarizeDiff(content: string, draftScene: string): DiffSummary | null {
  try {
    const base = new Map<string, Record<string, unknown>>();
    for (const el of sceneElements(content)) {
      if (typeof el.id === 'string') base.set(el.id, el);
    }
    const draft = new Map<string, Record<string, unknown>>();
    for (const el of sceneElements(draftScene)) {
      if (typeof el.id === 'string') draft.set(el.id, el);
    }
    let added = 0;
    let removed = 0;
    let modified = 0;
    for (const [id, el] of draft) {
      const prev = base.get(id);
      if (!prev) {
        added += 1;
        continue;
      }
      if (
        prev.version !== el.version ||
        prev.versionNonce !== el.versionNonce ||
        prev.text !== el.text ||
        prev.x !== el.x ||
        prev.y !== el.y
      ) {
        modified += 1;
      }
    }
    for (const id of base.keys()) {
      if (!draft.has(id)) removed += 1;
    }
    return {elements: draft.size, added, removed, modified, files: 0};
  } catch {
    return null;
  }
}

export default function LocalDraftDialog({
  open,
  drafts,
  currentContent,
  busy,
  onClose,
  onDiscard,
  onRestore,
  onSaveAs,
}: Props): React.ReactNode {
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [showDiff, setShowDiff] = useState(false);
  const sorted = useMemo(
    () => [...drafts].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    [drafts],
  );
  const selected =
    sorted.find((d) => d.key === selectedKey) || sorted[0] || null;
  const diff = useMemo(
    () => (selected && showDiff ? summarizeDiff(currentContent, selected.scene) : null),
    [currentContent, selected, showDiff],
  );

  if (!selected) return null;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next && !busy) onClose();
      }}>
      <Dialog.Portal>
        <Dialog.Backdrop className={boardStyles.modalBackdrop} />
        <Dialog.Popup className={boardStyles.modal} aria-label="发现本地草稿">
          <div className={boardStyles.modalHeader}>
            <Dialog.Title className={boardStyles.modalTitle} render={<h3 />}>
              发现未同步的本地草稿
            </Dialog.Title>
            <Dialog.Close className={boardStyles.modalClose} title="关闭（Esc）">
              ×
            </Dialog.Close>
          </div>
          <div className={boardStyles.modalBody}>
            <p className={styles.draftIntro}>
              上次编辑的内容还没有确认保存到服务器，本机保存了草稿。可以选择恢复、另存为新白板或放弃。
            </p>
            {sorted.length > 1 ? (
              <div className={styles.draftList} role="listbox" aria-label="草稿列表">
                {sorted.map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    role="option"
                    aria-selected={d.key === selected.key}
                    className={
                      d.key === selected.key ? styles.draftItemActive : styles.draftItem
                    }
                    onClick={() => {
                      setSelectedKey(d.key);
                      setShowDiff(false);
                    }}>
                    <span>
                      {localDayKey(d.createdAt)} {formatHM(d.createdAt)} 的草稿 · 基于 V
                      {d.baseRev}
                    </span>
                    <span className={styles.draftItemMeta}>
                      {d.kind === 'edit' ? '编辑中' : d.kind === 'before-delete' ? '删除前' : '删除后'}{' '}
                      · {d.path}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className={styles.draftMeta}>
                保存时间：{localDayKey(selected.createdAt)} {formatHM(selected.createdAt)} · 基于 V
                {selected.baseRev} · {selected.path}
              </p>
            )}
            {showDiff ? (
              diff ? (
                <div className={styles.draftDiffBox}>
                  <div>与当前白板相比：新增 {diff.added} 个，删除 {diff.removed} 个，修改 {diff.modified} 个元素</div>
                  <div className={styles.draftItemMeta}>
                    草稿共 {diff.elements} 个元素；尺寸较大的图片可能未包含在统计内
                  </div>
                </div>
              ) : (
                <div className={styles.draftDiffBox}>草稿内容无法解析，建议另存后检查</div>
              )
            ) : null}
          </div>
          <div className={boardStyles.modalFooter}>
            <div className={styles.draftFooterLeft}>
              <button
                type="button"
                className={boardStyles.btn}
                disabled={busy}
                onClick={() => onDiscard(sorted)}>
                放弃草稿
              </button>
              <button
                type="button"
                className={boardStyles.btn}
                disabled={busy}
                onClick={() => setShowDiff((v) => !v)}>
                {showDiff ? '收起差异' : '查看差异'}
              </button>
            </div>
            <div className={styles.draftFooterRight}>
              <button
                type="button"
                className={boardStyles.btn}
                disabled={busy}
                onClick={() => onSaveAs(selected)}>
                另存为草稿板
              </button>
              <button
                type="button"
                className={`${boardStyles.btn} ${boardStyles.btnPrimary}`}
                disabled={busy}
                onClick={() => onRestore(selected)}>
                {busy ? '处理中…' : '恢复草稿'}
              </button>
            </div>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}