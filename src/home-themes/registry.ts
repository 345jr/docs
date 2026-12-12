import type {ComponentType} from 'react';
import CloverHome from './clover';

export type HomeThemeDef = {
  id: string;
  name: string;
  description: string;
  preview: [string, string];
  Component: ComponentType;
};

export const HOME_THEME_STORAGE_KEY = 'docs-home-theme';
export const HOME_THEME_EVENT = 'docs-home-theme-change';
export const DEFAULT_HOME_THEME_ID = 'clover';

export const HOME_THEMES: HomeThemeDef[] = [
  {
    id: DEFAULT_HOME_THEME_ID,
    name: '幸运四叶草',
    description: '清晨草地、漂浮四叶草与幸运小龙',
    preview: ['#3fae5a', '#e0a92e'],
    Component: CloverHome,
  },
];

export function getHomeTheme(id: string | null): HomeThemeDef {
  return HOME_THEMES.find((t) => t.id === id) ?? HOME_THEMES[0];
}

export function readStoredHomeThemeId(): string | null {
  try {
    const raw = localStorage.getItem(HOME_THEME_STORAGE_KEY);
    return raw && HOME_THEMES.some((t) => t.id === raw) ? raw : null;
  } catch {
    return null;
  }
}

export function persistHomeThemeId(id: string): void {
  try {
    localStorage.setItem(HOME_THEME_STORAGE_KEY, id);
  } catch {
  }
  window.dispatchEvent(new CustomEvent(HOME_THEME_EVENT, {detail: id}));
}
