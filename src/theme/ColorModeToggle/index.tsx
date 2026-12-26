import React from 'react';
import clsx from 'clsx';
import useIsBrowser from '@docusaurus/useIsBrowser';
import IconLightMode from '@theme/Icon/LightMode';
import IconDarkMode from '@theme/Icon/DarkMode';
import IconSystemColorMode from '@theme/Icon/SystemColorMode';
import styles from './styles.module.css';

type ColorMode = 'light' | 'dark' | null;

type ColorModeToggleProps = {
  className?: string;
  buttonClassName?: string;
  respectPrefersColorScheme?: boolean;
  value: ColorMode;
  onChange: (mode: ColorMode) => void;
};

function getNextColorMode(
  colorMode: ColorMode,
  respectPrefersColorScheme?: boolean,
): ColorMode {
  if (!respectPrefersColorScheme) {
    return colorMode === 'dark' ? 'light' : 'dark';
  }
  switch (colorMode) {
    case null:
      return 'light';
    case 'light':
      return 'dark';
    case 'dark':
      return null;
    default:
      throw new Error(`unexpected color mode ${String(colorMode)}`);
  }
}

function getColorModeLabel(colorMode: ColorMode): string {
  switch (colorMode) {
    case null:
      return '跟随系统';
    case 'light':
      return '浅色模式';
    case 'dark':
      return '深色模式';
    default:
      return '跟随系统';
  }
}

function ColorModeToggle({
  className,
  buttonClassName,
  respectPrefersColorScheme,
  value,
  onChange,
}: ColorModeToggleProps): React.ReactNode {
  const isBrowser = useIsBrowser();
  const label = getColorModeLabel(value);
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
        onClick={() =>
          onChange(getNextColorMode(value, respectPrefersColorScheme))
        }
        disabled={!isBrowser}
        title={label}
        aria-label={`切换浅色/深色模式（当前为${label}）`}>
        <IconLightMode
          aria-hidden
          className={clsx(styles.toggleIcon, styles.lightToggleIcon)}
        />
        <IconDarkMode
          aria-hidden
          className={clsx(styles.toggleIcon, styles.darkToggleIcon)}
        />
        <IconSystemColorMode
          aria-hidden
          className={clsx(styles.toggleIcon, styles.systemToggleIcon)}
        />
      </button>
    </div>
  );
}

export default React.memo(ColorModeToggle);
