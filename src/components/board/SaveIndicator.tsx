import React from 'react';
import clsx from 'clsx';
import type {SaveIndicatorProps} from '../../types/boardTypes';
import styles from './styles.module.css';

function formatClock(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function SaveIndicator({
  status,
  savedAt,
  onRetry,
  onReload,
}: SaveIndicatorProps): React.ReactNode {
  if (status === 'conflict') {
    return (
      <span className={clsx(styles.save, styles.saveConflict)} role="status">
        <span className={styles.saveDot} aria-hidden="true" />
        别处已修改
        <button type="button" className={styles.saveLink} onClick={onReload}>
          载入最新
        </button>
        <button type="button" className={styles.saveLink} onClick={onRetry}>
          覆盖保存
        </button>
      </span>
    );
  }

  if (status === 'error') {
    return (
      <span className={clsx(styles.save, styles.saveError)} role="status">
        <span className={styles.saveDot} aria-hidden="true" />
        保存失败
        <button type="button" className={styles.saveLink} onClick={onRetry}>
          重试
        </button>
      </span>
    );
  }

  const label =
    status === 'saving'
      ? '保存中…'
      : status === 'dirty'
        ? '未保存'
        : savedAt
          ? `已保存 · ${formatClock(savedAt)}`
          : '';

  if (!label) return null;

  return (
    <span
      className={clsx(
        styles.save,
        styles.saveOnly,
        status === 'saving' && styles.saveBusy,
        status === 'dirty' && styles.saveDirty,
        (status === 'saved' || (status === 'idle' && savedAt)) && styles.saveOk,
      )}
      role="status"
      title={label}
      aria-label={label}>
      <span className={styles.saveDot} aria-hidden="true" />
    </span>
  );
}
