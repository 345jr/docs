import React, {useEffect, useState} from 'react';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';
import {
  DEFAULT_HOME_THEME_ID,
  HOME_THEME_EVENT,
  HOME_THEME_STORAGE_KEY,
  getHomeTheme,
  readStoredHomeThemeId,
} from '../home-themes/registry';

export default function Home(): React.ReactNode {
  const {siteConfig} = useDocusaurusContext();
  const [themeId, setThemeId] = useState<string>(DEFAULT_HOME_THEME_ID);

  useEffect(() => {
    setThemeId(readStoredHomeThemeId() ?? DEFAULT_HOME_THEME_ID);

    const onThemeChange = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      setThemeId(getHomeTheme(id).id);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === HOME_THEME_STORAGE_KEY) {
        setThemeId(readStoredHomeThemeId() ?? DEFAULT_HOME_THEME_ID);
      }
    };
    window.addEventListener(HOME_THEME_EVENT, onThemeChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(HOME_THEME_EVENT, onThemeChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const {Component} = getHomeTheme(themeId);
  return (
    <Layout
      title={siteConfig.title}
      wrapperClassName="home-wrapper"
      description="Lopop 的个人知识库：写作、沉淀与分享，让知识像四叶草一样生长。">
      <Component />
    </Layout>
  );
}
