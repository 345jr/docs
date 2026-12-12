import React from 'react';
import styles from './styles.module.css';

export default function CanvasLoading({
  visible,
  label = '正在加载',
}: {
  visible: boolean;
  label?: string;
}): React.ReactNode {
  return (
    <div
      className={styles.canvasLoading}
      data-hidden={visible ? undefined : ''}
      aria-hidden={!visible}
      role={visible ? 'status' : undefined}
      aria-live="polite">
      <span className={styles.spinner} aria-hidden="true" />
      <span className={styles.loadingText}>{label}</span>
    </div>
  );
}
