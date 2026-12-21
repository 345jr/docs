import React, {useCallback, useEffect, useState} from 'react';
import {Dialog} from '@base-ui/react/dialog';
import {fetchBoardInfo} from '../../utils/boardClient';
import {formatBytes} from '../../utils/boardScene';
import type {BoardInfo, BoardSummary} from '../../types/boardTypes';
import styles from './styles.module.css';

type Props = {
  open: boolean;
  board: BoardSummary | null;
  onCancel: () => void;
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDateTime(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export default function BoardInfoModal({open, board, onCancel}: Props): React.ReactNode {
  const [info, setInfo] = useState<BoardInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boardPath = board?.path ?? '';

  const load = useCallback(async () => {
    if (!boardPath) return;
    setLoading(true);
    setError(null);
    try {
      setInfo(await fetchBoardInfo(boardPath));
    } catch (e) {
      setInfo(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [boardPath]);

  useEffect(() => {
    if (!open || !boardPath) return;
    setInfo(null);
    setError(null);
    void load();
  }, [open, boardPath, load]);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next) onCancel();
      }}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.modalBackdrop} />
        <Dialog.Popup
          className={`${styles.modal} ${styles.infoModal}`}
          aria-label="白板属性">
          <div className={styles.modalHeader}>
            <Dialog.Title className={styles.modalTitle} render={<h3 />}>
              白板属性
            </Dialog.Title>
            <Dialog.Close className={styles.modalClose} title="关闭（Esc）">
              ×
            </Dialog.Close>
          </div>

          <div className={styles.modalBody}>
            <div className={styles.infoName}>{board?.title ?? info?.title ?? ''}</div>
            <div className={styles.infoPath}>{info?.path ?? board?.path ?? ''}</div>

            {loading ? <p className={styles.infoHint}>正在读取属性…</p> : null}

            {error ? (
              <div className={styles.infoError}>
                <p>读取失败：{error}</p>
                <button type="button" className={styles.btn} onClick={() => void load()}>
                  重试
                </button>
              </div>
            ) : null}

            {info && !loading && !error ? (
              <dl className={styles.infoList}>
                <div className={styles.infoRow}>
                  <dt>人看版</dt>
                  <dd>
                    {formatBytes(info.human_bytes)}
                    <span className={styles.infoSub}>
                      board.excalidraw · {info.elements} 个元素
                    </span>
                  </dd>
                </div>
                <div className={styles.infoRow}>
                  <dt>Agent 看版</dt>
                  <dd>
                    {info.agent_bytes > 0 ? formatBytes(info.agent_bytes) : '还没生成'}
                    <span className={styles.infoSub}>agent.md</span>
                  </dd>
                </div>
                <div className={styles.infoRow}>
                  <dt>磁盘占用</dt>
                  <dd>
                    {formatBytes(info.disk_bytes)}
                    <span className={styles.infoSub}>白板目录里的全部文件</span>
                  </dd>
                </div>
                <div className={styles.infoRow}>
                  <dt>图片</dt>
                  <dd>
                    {info.images} 张
                    <span className={styles.infoSub}>原图存 R2，不占白板文件</span>
                  </dd>
                </div>
                <div className={styles.infoRow}>
                  <dt>创建时间</dt>
                  <dd>{formatDateTime(info.created_at)}</dd>
                </div>
                <div className={styles.infoRow}>
                  <dt>最近编辑</dt>
                  <dd>
                    {formatDateTime(info.updated_at)}
                    <span className={styles.infoSub}>当前版本 rev {info.rev}</span>
                  </dd>
                </div>
              </dl>
            ) : null}
          </div>

          <div className={styles.modalFooter}>
            <Dialog.Close className={styles.btn}>关闭</Dialog.Close>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
