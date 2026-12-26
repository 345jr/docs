import React, {useEffect, useState} from 'react';
import clsx from 'clsx';
import {Select} from '@base-ui/react/select';
import {MotionConfig, motion} from 'motion/react';
import toast from 'react-hot-toast';
import {usePluginData} from '@docusaurus/useGlobalData';
import {useBaseUrlUtils} from '@docusaurus/useBaseUrl';
import styles from './styles.module.css';

type FontChoice = 'system' | 'lxgw' | 'notoSerif';

const STORAGE_KEY = 'docs-content-font';

type WebfontMeta = {
  version: string;
  baseDir: string;
  stylesheets: string[];
};
type WebfontsData = Record<'lxgw' | 'notoSerif', WebfontMeta>;

const FONTS: {
  value: FontChoice;
  label: string;
  family?: string;
  emphasis?: string;
  headingWeight?: string;
}[] = [
  {value: 'system', label: '系统默认'},
  {
    value: 'lxgw',
    label: '霞鹜文楷',
    family: "'LXGW WenKai'",
    emphasis: "'LXGW WenKai Medium'",
    headingWeight: '500',
  },
  {
    value: 'notoSerif',
    label: '思源宋体',
    family: "'Noto Serif SC'",
  },
];

const cssPromises = new Map<FontChoice, Promise<unknown>>();

function loadWebfontCss(
  choice: FontChoice,
  hrefs: string[],
): Promise<unknown> {
  const cached = cssPromises.get(choice);
  if (cached) {
    return cached;
  }
  const promise = Promise.all(
    hrefs.map(
      (href) =>
        new Promise<void>((resolve, reject) => {
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = href;
          link.dataset.fontCss = choice;
          link.onload = () => resolve();
          link.onerror = () => {
            link.remove();
            reject(new Error(`Failed to load font stylesheet: ${href}`));
          };
          document.head.appendChild(link);
        }),
    ),
  ).catch((err) => {
    cssPromises.delete(choice);
    throw err;
  });
  cssPromises.set(choice, promise);
  return promise;
}

function applyFont(choice: FontChoice) {
  const font = FONTS.find((f) => f.value === choice);
  const root = document.documentElement;
  const vars: [string, string | undefined][] = [
    ['--site-content-font', font?.family],
    ['--site-emphasis-font', font?.emphasis ?? font?.family],
    ['--site-heading-weight', font?.headingWeight],
  ];
  for (const [name, value] of vars) {
    if (value) {
      root.style.setProperty(name, value);
    } else {
      root.style.removeProperty(name);
    }
  }
}

type FontPickerProps = {
  mobile?: boolean;
};

export default function FontPicker({mobile = false}: FontPickerProps = {}): React.ReactNode {
  const [value, setValue] = useState<FontChoice>('system');
  const webfonts = usePluginData('cjk-webfonts') as WebfontsData;
  const {withBaseUrl} = useBaseUrlUtils();
  const hrefsOf = (choice: FontChoice): string[] => {
    const meta = choice === 'system' ? undefined : webfonts[choice];
    if (!meta) {
      return [];
    }
    return meta.stylesheets
      .filter(
        (href) =>
          !document.querySelector(
            `link[data-font-css="${choice}"][href$="${href}"]`,
          ),
      )
      .map((href) => withBaseUrl(href));
  };

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY) as FontChoice | null;
    if (!saved || !FONTS.some((f) => f.value === saved)) {
      return;
    }
    setValue(saved);
    if (saved === 'system') {
      applyFont(saved);
    } else {
      loadWebfontCss(saved, hrefsOf(saved))
        .then(() => applyFont(saved))
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleChange = (choice: FontChoice | null) => {
    if (!choice) return;
    setValue(choice);
    localStorage.setItem(STORAGE_KEY, choice);

    if (choice === 'system' || cssPromises.has(choice)) {
      applyFont(choice);
      return;
    }
    const toastId = toast.loading('字体加载中…');
    loadWebfontCss(choice, hrefsOf(choice))
      .then(() => {
        applyFont(choice);
        toast.success(`${FONTS.find((f) => f.value === choice)?.label}加载完成`, {
          id: toastId,
        });
      })
      .catch(() => {
        toast.error('字体加载失败，请稍后重试', {id: toastId});
      });
  };

  const trigger = (
    <Select.Trigger
      className={clsx(
        styles.trigger,
        !mobile && styles.desktopOnly,
        mobile && 'menu__link',
        mobile && styles.mobileTrigger,
      )}
      aria-label="字体选择">
      <span>字体选择</span>
      <Select.Icon className={styles.icon}>
        <svg width="10" height="10" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d="M4 6l4 4 4-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </Select.Icon>
    </Select.Trigger>
  );

  return (
    <Select.Root<FontChoice> value={value} onValueChange={handleChange}>
      {mobile ? <li className="menu__list-item">{trigger}</li> : trigger}
      <MotionConfig reducedMotion="user">
        <Select.Portal>
          <Select.Positioner
            className={styles.positioner}
            align="end"
            alignItemWithTrigger={false}
            sideOffset={6}>
            <Select.Popup
              className={styles.popup}
              render={({onDrag: _onDrag, onDragStart: _onDragStart, onDragEnd: _onDragEnd, onAnimationStart: _onAnimationStart, onAnimationEnd: _onAnimationEnd, onAnimationIteration: _onAnimationIteration, ...props}, state) => (
                <motion.div
                  {...props}
                  initial={{opacity: 0, scale: 0.96, y: -6}}
                  animate={
                    state.open
                      ? {opacity: 1, scale: 1, y: 0}
                      : {opacity: 0, scale: 0.96, y: -6}
                  }
                  transition={{
                    opacity: {duration: 0.14, ease: 'easeOut'},
                    scale: {duration: 0.2, ease: [0.22, 1, 0.36, 1]},
                    y: {duration: 0.2, ease: [0.22, 1, 0.36, 1]},
                  }}
                />
              )}>
            {FONTS.map((font) => (
              <Select.Item
                key={font.value}
                value={font.value}
                className={styles.item}>
                <Select.ItemIndicator className={styles.indicator}>
                  <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
                    <path
                      d="M3 8.5l3.5 3.5L13 4.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </svg>
                </Select.ItemIndicator>
                <Select.ItemText>
                  <span
                    className={styles.label}
                    style={font.family ? {fontFamily: font.family} : undefined}>
                    {font.label}
                  </span>
                </Select.ItemText>
              </Select.Item>
            ))}
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </MotionConfig>
    </Select.Root>
  );
}
