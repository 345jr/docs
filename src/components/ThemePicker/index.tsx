import React, {useEffect, useState} from 'react';
import clsx from 'clsx';
import {Dialog} from '@base-ui/react/dialog';
import {MotionConfig, motion} from 'motion/react';
import {
  DEFAULT_HOME_THEME_ID,
  HOME_THEMES,
  persistHomeThemeId,
  readStoredHomeThemeId,
} from '../../home-themes/registry';
import styles from './styles.module.css';

type ThemePickerProps = {
  mobile?: boolean;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
};

export default function ThemePicker({
  mobile = false,
  onClick,
}: ThemePickerProps = {}): React.ReactNode {
  const [open, setOpen] = useState(false);
  const [homeThemeId, setHomeThemeId] = useState(DEFAULT_HOME_THEME_ID);

  useEffect(() => {
    setHomeThemeId(readStoredHomeThemeId() ?? DEFAULT_HOME_THEME_ID);
  }, []);

  const applyHomeTheme = (id: string) => {
    setHomeThemeId(id);
    persistHomeThemeId(id);
  };

  const trigger = (
    <Dialog.Trigger
      className={clsx(
        styles.trigger,
        !mobile && styles.desktopOnly,
        mobile && 'menu__link',
        mobile && styles.mobileTrigger,
      )}
      aria-label="配置主题"
      title="配置主题"
      onClick={mobile ? onClick : undefined}>
      主题
    </Dialog.Trigger>
  );

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      {mobile ? <li className="menu__list-item">{trigger}</li> : trigger}
      <MotionConfig reducedMotion="user">
        <Dialog.Portal>
          <Dialog.Backdrop
            className={styles.backdrop}
            render={({onDrag: _onDrag, onDragStart: _onDragStart, onDragEnd: _onDragEnd, onAnimationStart: _onAnimationStart, onAnimationEnd: _onAnimationEnd, onAnimationIteration: _onAnimationIteration, ...props}, state) => (
              <motion.div
                {...props}
                initial={{opacity: 0}}
                animate={{opacity: state.open ? 1 : 0}}
                transition={{duration: 0.18, ease: 'easeOut'}}
              />
            )}
          />
          <Dialog.Popup
            className={styles.popup}
            render={({onDrag: _onDrag, onDragStart: _onDragStart, onDragEnd: _onDragEnd, onAnimationStart: _onAnimationStart, onAnimationEnd: _onAnimationEnd, onAnimationIteration: _onAnimationIteration, ...props}, state) => (
              <motion.div
                {...props}
                initial={{opacity: 0, filter: 'blur(6px)'}}
                animate={
                  state.open
                    ? {opacity: 1, filter: 'blur(0px)'}
                    : {opacity: 0, filter: 'blur(6px)'}
                }
                transition={{
                  opacity: {duration: 0.18, ease: 'easeOut'},
                  filter: {duration: 0.24, ease: [0.22, 1, 0.36, 1]},
                }}
              />
            )}>
          <Dialog.Title className={styles.title}>主题</Dialog.Title>
          <Dialog.Description className={styles.description}>
            选择预设，立即生效。
          </Dialog.Description>

          <h3 className={styles.sectionTitle}>主题预设</h3>
          <div className={styles.themeList}>
            {HOME_THEMES.map((theme) => {
              const selected = theme.id === homeThemeId;
              return (
                <button
                  key={theme.id}
                  type="button"
                  className={`${styles.item} ${selected ? styles.itemActive : ''}`}
                  onClick={() => applyHomeTheme(theme.id)}>
                  <span
                    className={styles.themePreview}
                    style={{
                      background: `linear-gradient(135deg, ${theme.preview[0]}, ${theme.preview[1]})`,
                    }}
                  />
                  <span className={styles.themeMeta}>
                    <span className={styles.itemLabel}>
                      {theme.name}
                      {theme.id === DEFAULT_HOME_THEME_ID ? ' · 默认' : ''}
                    </span>
                    <span className={styles.themeDesc}>{theme.description}</span>
                  </span>
                  {selected && (
                    <svg className={styles.check} width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                      <path
                        d="M3 8.5l3.5 3.5L13 4.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>

          <div className={styles.footer}>
            <div className={styles.footerActions}>
              <Dialog.Close className={styles.doneBtn}>完成</Dialog.Close>
            </div>
          </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </MotionConfig>
    </Dialog.Root>
  );
}
