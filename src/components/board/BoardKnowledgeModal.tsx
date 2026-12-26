import React, {useCallback, useEffect, useState} from 'react';
import {Dialog} from '@base-ui/react/dialog';
import {fetchBoardKnowledge} from '../../utils/boardClient';
import type {BoardSummary} from '../../types/boardTypes';
import styles from './styles.module.css';

type Props = {
  open: boolean;
  board: BoardSummary | null;
  onCancel: () => void;
};

export default function BoardKnowledgeModal({open, board, onCancel}: Props): React.ReactNode {
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const boardPath = board?.path ?? '';

  const load = useCallback(async () => {
    if (!boardPath) return;
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      setContent(await fetchBoardKnowledge(boardPath));
    } catch (e) {
      setContent('');
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [boardPath]);

  useEffect(() => {
    if (!open || !boardPath) return;
    setContent('');
    setError(null);
    void load();
  }, [open, boardPath, load]);

  const copy = async () => {
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError('复制失败，请手动选择文本复制');
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next) onCancel();
      }}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.modalBackdrop} />
        <Dialog.Popup
          className={`${styles.modal} ${styles.knowledgeModal}`}
          aria-label="内容摘要">
          <div className={styles.modalHeader}>
            <div>
              <Dialog.Title className={styles.modalTitle} render={<h3 />}>
                内容摘要
              </Dialog.Title>
              <div className={styles.knowledgeSubtitle}>给 AI 看的结构化内容</div>
            </div>
            <Dialog.Close className={styles.modalClose} title="关闭（Esc）">
              ×
            </Dialog.Close>
          </div>

          <div className={styles.knowledgeMeta}>
            <strong>{board?.title ?? ''}</strong>
            <span>{board?.path ?? ''}</span>
          </div>

          <div className={styles.knowledgeBody}>
            {loading ? <p className={styles.infoHint}>正在读取内容摘要…</p> : null}
            {error ? (
              <div className={styles.infoError}>
                <p>读取失败：{error}</p>
                <button type="button" className={styles.btn} onClick={() => void load()}>
                  重试
                </button>
              </div>
            ) : null}
            {content && !loading && !error ? (
              <pre className={styles.knowledgeContent}>{content}</pre>
            ) : null}
          </div>

          <div className={styles.modalFooter}>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={() => void copy()}
              disabled={!content || loading}>
              {copied ? '已复制' : '复制内容'}
            </button>
            <Dialog.Close className={styles.btn}>关闭</Dialog.Close>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
