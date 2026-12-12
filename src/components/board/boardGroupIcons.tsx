import React from 'react';

/**
 * 分组图标登记表：前端只存图标名（后端按 `^[a-z0-9][a-z0-9-]{0,31}$` 校验），
 * 画法全在这里。全部是 16×16 线性图标，颜色跟随 `currentColor`。
 */

type IconDef = {
  /** 展示给用户的名字（图标选择器的 title / aria-label） */
  label: string;
  /** 一条或多条 path 的 `d` */
  d: string[];
};

const ICONS: Record<string, IconDef> = {
  crown: {
    label: '王冠',
    d: ['M2 12 2.9 5.6 5.4 8 8 3.6 10.6 8 13.1 5.6 14 12Z', 'M2 12h12'],
  },
  folder: {
    label: '文件夹',
    d: ['M2 4.5A1.5 1.5 0 0 1 3.5 3h2.4l1.4 1.6h5.2A1.5 1.5 0 0 1 14 6.1v5.4a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z'],
  },
  star: {
    label: '星标',
    d: ['M8 2.4l1.7 3.5 3.8.5-2.8 2.7.7 3.8L8 11.1l-3.4 1.8.7-3.8L2.5 6.4l3.8-.5z'],
  },
  flag: {
    label: '旗帜',
    d: ['M3.5 14V2.6', 'M3.5 3.2h8.3l-1.7 2.4 1.7 2.4H3.5'],
  },
  tag: {
    label: '标签',
    d: ['M2.6 8.3V3.6a1 1 0 0 1 1-1h4.7l5.1 5.1-4.7 4.7z', 'M5.3 5.3h.01'],
  },
  bookmark: {
    label: '书签',
    d: ['M4.2 2.6h7.6v10.8L8 10.6l-3.8 2.8z'],
  },
  box: {
    label: '盒子',
    d: ['M8 2.2l5 2.7v6.2L8 13.8l-5-2.7V4.9z', 'M3 4.9l5 2.7 5-2.7', 'M8 7.6v6.2'],
  },
  layers: {
    label: '图层',
    d: ['M8 2.4l5.4 2.9L8 8.2 2.6 5.3z', 'M2.6 8.4L8 11.3l5.4-2.9', 'M2.6 11.1L8 14l5.4-2.9'],
  },
  grid: {
    label: '网格',
    d: [
      'M2.6 2.6h4.4v4.4H2.6z',
      'M9 2.6h4.4v4.4H9z',
      'M2.6 9h4.4v4.4H2.6z',
      'M9 9h4.4v4.4H9z',
    ],
  },
  heart: {
    label: '爱心',
    d: ['M8 13.4S2.6 10.2 2.6 6.4A2.8 2.8 0 0 1 8 5.1a2.8 2.8 0 0 1 5.4 1.3c0 3.8-5.4 7-5.4 7z'],
  },
  zap: {
    label: '闪电',
    d: ['M9.2 2L3.6 9h3.9L6.8 14l5.6-7H8.5z'],
  },
  code: {
    label: '代码',
    d: ['M5.6 4.4L2.4 8l3.2 3.6', 'M10.4 4.4L13.6 8l-3.2 3.6'],
  },
  book: {
    label: '书本',
    d: [
      'M2.6 3.4h3.9A1.5 1.5 0 0 1 8 4.9v8.3a1.5 1.5 0 0 0-1.5-1.5H2.6z',
      'M13.4 3.4H9.5A1.5 1.5 0 0 0 8 4.9v8.3a1.5 1.5 0 0 1 1.5-1.5h3.9z',
    ],
  },
  briefcase: {
    label: '公文包',
    d: ['M2.6 5.4h10.8v7.4H2.6z', 'M6 5.4V3.6h4v1.8'],
  },
};

/** 图标选择器里的顺序（精选用的王冠排第一）。 */
export const GROUP_ICONS: {id: string; label: string}[] = Object.entries(ICONS).map(
  ([id, def]) => ({id, label: def.label}),
);

/** 分组配色：避开绿色（站点整体偏好冷色），深浅两种模式都能读。 */
export const GROUP_COLORS: string[] = [
  '#c9971a',
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#f97316',
  '#06b6d4',
  '#ef4444',
  '#64748b',
];

export const DEFAULT_GROUP_ICON = 'folder';
export const DEFAULT_GROUP_COLOR = '#3b82f6';

export function GroupIcon({
  icon,
  size = 13,
  className,
}: {
  icon: string;
  size?: number;
  className?: string;
}): React.ReactNode {
  const def = ICONS[icon] || ICONS[DEFAULT_GROUP_ICON];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={className}>
      {def.d.map((d, i) => (
        <path
          key={i}
          d={d}
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
