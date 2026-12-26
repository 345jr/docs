import React from 'react';
import {
  BookOpen,
  Bookmark,
  Box,
  Briefcase,
  Code,
  Crown,
  Flag,
  Folder,
  Heart,
  Inbox,
  Layers,
  LayoutGrid,
  Star,
  Tag,
  Zap,
} from 'lucide-react';
import type {LucideIcon} from 'lucide-react';

type GroupIconDef = {
  label: string;
  Icon: LucideIcon;
};

const ICONS: Record<string, GroupIconDef> = {
  crown: {label: '王冠', Icon: Crown},
  folder: {label: '文件夹', Icon: Folder},
  star: {label: '星标', Icon: Star},
  flag: {label: '旗帜', Icon: Flag},
  tag: {label: '标签', Icon: Tag},
  bookmark: {label: '书签', Icon: Bookmark},
  box: {label: '盒子', Icon: Box},
  layers: {label: '图层', Icon: Layers},
  grid: {label: '网格', Icon: LayoutGrid},
  heart: {label: '爱心', Icon: Heart},
  inbox: {label: '收件箱', Icon: Inbox},
  zap: {label: '闪电', Icon: Zap},
  code: {label: '代码', Icon: Code},
  book: {label: '书本', Icon: BookOpen},
  briefcase: {label: '公文包', Icon: Briefcase},
};

export const GROUP_ICONS: {id: string; label: string}[] = Object.entries(ICONS).map(
  ([id, def]) => ({id, label: def.label}),
);

export const GROUP_COLORS: {value: string; name: string}[] = [
  {value: '#c9971a', name: '琥珀'},
  {value: '#3b82f6', name: '海蓝'},
  {value: '#8b5cf6', name: '藤紫'},
  {value: '#ec4899', name: '桃粉'},
  {value: '#f97316', name: '橘橙'},
  {value: '#06b6d4', name: '湖青'},
  {value: '#ef4444', name: '朱红'},
  {value: '#64748b', name: '岩灰'},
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
  const Icon = def.Icon;
  return <Icon size={size} className={className} aria-hidden="true" />;
}
