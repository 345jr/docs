import React from 'react';
import clsx from 'clsx';
import useIsBrowser from '@docusaurus/useIsBrowser';
import styles from './styles.module.css';

type ColorMode = 'light' | 'dark' | null;

type ColorModeToggleProps = {
  className?: string;
  buttonClassName?: string;
  respectPrefersColorScheme?: boolean;
  value: ColorMode;
  onChange: (mode: ColorMode) => void;
};

function getNextColorMode(colorMode: ColorMode): ColorMode {
  return colorMode === 'dark' ? 'light' : 'dark';
}

function getColorModeLabel(colorMode: ColorMode): string {
  return colorMode === 'dark' ? '夜' : '白';
}

function ColorModeToggle({
  className,
  buttonClassName,
  value,
  onChange,
}: ColorModeToggleProps): React.ReactNode {
  const isBrowser = useIsBrowser();
  const label = getColorModeLabel(value);
  const dark = value === 'dark';
  return (
    <div className={clsx(styles.toggle, className)}>
      <button
        className={clsx(
          'clean-btn',
          styles.toggleButton,
          !isBrowser && styles.toggleButtonDisabled,
          buttonClassName,
        )}
        type="button"
        onClick={() => onChange(getNextColorMode(value))}
        disabled={!isBrowser}
        title={label}
        aria-label={`切换浅色/深色模式（当前为${label}）`}>
        <span className={clsx(styles.modeOption, !dark && styles.modeOptionActive)}>白</span>
        <span className={styles.modeDivider} aria-hidden="true">/</span>
        <span className={clsx(styles.modeOption, dark && styles.modeOptionActive)}>夜</span>
      </button>
    </div>
  );
}

export default React.memo(ColorModeToggle);
