import React, {useEffect, useMemo, useState} from 'react';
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

const STORAGE_KEY = 'docs-site-theme';
const STYLE_ID = 'site-theme-color';

type ShadeKey = 'dark' | 'darker' | 'darkest' | 'light' | 'lighter' | 'lightest';

const RAMP: [ShadeKey, number][] = [
  ['dark', -0.1],
  ['darker', -0.15],
  ['darkest', -0.2],
  ['light', 0.1],
  ['lighter', 0.15],
  ['lightest', 0.2],
];

type Ramp = {
  base: string;
  dark: string;
  darker: string;
  darkest: string;
  light: string;
  lighter: string;
  lightest: string;
} & Partial<Record<ShadeKey, string>>;

type ThemeChoice = {
  name: string;
  light: string;
  dark?: string;
};

const PRESETS: ThemeChoice[] = [
  {name: '松绿 · 默认', light: '#2e8555', dark: '#25c2a0'},
  {name: '靛蓝', light: '#4263eb', dark: '#5c7cfa'},
  {name: '晴空', light: '#1c7ed6', dark: '#339af0'},
  {name: '青碧', light: '#0ca678', dark: '#38d9a9'},
  {name: '绛紫', light: '#6741d9', dark: '#9775fa'},
  {name: '洋红', light: '#9c36b5', dark: '#da77f2'},
  {name: '落日橙', light: '#f76707', dark: '#ffa94d'},
  {name: '绯红', light: '#f03e3e', dark: '#ff8787'},
  {name: '樱粉', light: '#f06595', dark: '#faa2c1'},
];

function hexToHsl(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) {
    return [0, 0, 0.5];
  }
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 0xff) / 255;
  const g = ((n >> 8) & 0xff) / 255;
  const b = (n & 0xff) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) {
    return [0, 0, l];
  }
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) {
    h = (g - b) / d + (g < b ? 6 : 0);
  } else if (max === g) {
    h = (b - r) / d + 2;
  } else {
    h = (r - g) / d + 4;
  }
  return [h * 60, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const f = (p: number) => {
    const k = (p + hue / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const v = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function buildRamp(base: string): Ramp {
  const [h, s, l] = hexToHsl(base);
  const ramp = {base} as Ramp;
  for (const [key, delta] of RAMP) {
    ramp[key] = hslToHex(h, s, Math.min(1, Math.max(0, l + delta)));
  }
  return ramp;
}

function darkBaseOf(light: string): string {
  const [h, s, l] = hexToHsl(light);
  return hslToHex(h, s, Math.max(l, 0.55));
}

function themeCss(choice: ThemeChoice): string {
  const light = buildRamp(choice.light);
  const dark = buildRamp(choice.dark ?? darkBaseOf(choice.light));
  const block = (ramp: Ramp) =>
    [
      `--ifm-color-primary: ${ramp.base};`,
      ...RAMP.map(([key]) => `--ifm-color-primary-${key}: ${ramp[key]};`),
    ].join(' ');
  return `:root{${block(light)}}[data-theme='dark']{${block(dark)}}`;
}

function readStored(): ThemeChoice | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<ThemeChoice>;
    if (typeof parsed.light !== 'string' || !/^#[0-9a-f]{6}$/i.test(parsed.light)) {
      return null;
    }
    const dark =
      typeof parsed.dark === 'string' && /^#[0-9a-f]{6}$/i.test(parsed.dark)
        ? parsed.dark
        : undefined;
    return {name: parsed.name ?? '自定义', light: parsed.light, dark};
  } catch {
    return null;
  }
}

function injectTheme(choice: ThemeChoice | null): void {
  if (choice) {
    let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      document.head.appendChild(style);
    }
    style.textContent = themeCss(choice);
  } else {
    document.getElementById(STYLE_ID)?.remove();
  }
}

type ThemePickerProps = {
  mobile?: boolean;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
};

export default function ThemePicker({
  mobile = false,
  onClick,
}: ThemePickerProps = {}): React.ReactNode {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<ThemeChoice | null>(null);
  const [customHex, setCustomHex] = useState('#4263eb');
  const [homeThemeId, setHomeThemeId] = useState(DEFAULT_HOME_THEME_ID);
  const [systemDark, setSystemDark] = useState(false);

  useEffect(() => {
    const stored = readStored();
    setChoice(stored);
    injectTheme(stored);
    setHomeThemeId(readStoredHomeThemeId() ?? DEFAULT_HOME_THEME_ID);
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setSystemDark(document.documentElement.dataset.theme === 'dark');
    sync();
    query.addEventListener('change', sync);
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
    return () => {
      query.removeEventListener('change', sync);
      observer.disconnect();
    };
  }, []);

  const applyHomeTheme = (id: string) => {
    setHomeThemeId(id);
    persistHomeThemeId(id);
  };

  const apply = (next: ThemeChoice | null) => {
    setChoice(next);
    injectTheme(next);
    if (next) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  };

  const activeDark = useMemo(
    () => choice?.dark ?? (choice ? darkBaseOf(choice.light) : null),
    [choice],
  );

  const handleCustom = () => {
    apply({name: '自定义', light: customHex});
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
            选中后立即生效并保存在本地浏览器，覆盖站点默认外观。
          </Dialog.Description>

          <h3 className={styles.sectionTitle}>首页风格</h3>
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

          <h3 className={styles.sectionTitle}>主题色</h3>
          <div className={styles.grid}>
            {PRESETS.map((preset) => {
              const selected = choice?.light.toLowerCase() === preset.light.toLowerCase();
              return (
                <button
                  key={preset.light}
                  type="button"
                  className={`${styles.item} ${selected ? styles.itemActive : ''}`}
                  onClick={() => apply(preset)}>
                  <span
                    className={styles.swatch}
                    style={{background: preset.light}}
                    data-dark={preset.dark}
                  />
                  <span className={styles.itemLabel}>{preset.name}</span>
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

          <div className={styles.customRow}>
            <label className={styles.customLabel} htmlFor="theme-custom-color">
              自定义
            </label>
            <input
              id="theme-custom-color"
              type="color"
              className={styles.colorWell}
              value={customHex}
              onChange={(e) => setCustomHex(e.target.value)}
            />
            <input
              type="text"
              className={styles.hexInput}
              value={customHex}
              onChange={(e) => {
                const v = e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`;
                if (/^#[0-9a-fA-F]{0,6}$/.test(v)) {
                  setCustomHex(v.toLowerCase());
                }
              }}
              onBlur={() => {
                if (!/^#[0-9a-f]{6}$/i.test(customHex)) {
                  setCustomHex('#4263eb');
                }
              }}
              maxLength={7}
              spellCheck={false}
              aria-label="自定义主题色十六进制值"
            />
            <button
              type="button"
              className={styles.applyBtn}
              disabled={!/^#[0-9a-f]{6}$/i.test(customHex)}
              onClick={handleCustom}>
              应用
            </button>
          </div>

          <div className={styles.footer}>
            <span className={styles.current}>
              主题色：
              {choice ? (
                <>
                  {choice.name}
                  <span
                    className={styles.currentSwatch}
                    style={{background: systemDark ? activeDark ?? choice.light : choice.light}}
                  />
                </>
              ) : (
                '站点默认'
              )}
            </span>
            <div className={styles.footerActions}>
              <button
                type="button"
                className={styles.resetBtn}
                disabled={!choice}
                onClick={() => apply(null)}>
                恢复默认
              </button>
              <Dialog.Close className={styles.doneBtn}>完成</Dialog.Close>
            </div>
          </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </MotionConfig>
    </Dialog.Root>
  );
}
