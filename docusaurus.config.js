// @ts-check
import {themes as prismThemes} from 'prism-react-renderer';
import {GlobExcludeDefault} from '@docusaurus/utils';

const nestedPages = ['private', 'whiteboard'];

const config = {
  title: 'Lopop Docs',
  tagline: '文档站点',
  favicon: 'img/favicon.ico',

  future: {
    v4: true,
  },

  url: 'https://docs.lopop.top',
  baseUrl: '/',

  organizationName: '345jr',
  projectName: 'docs',

  onBrokenLinks: 'throw',

  plugins: [
    require.resolve('./plugins/cjk-webfonts'),
    require.resolve('./plugins/excalidraw-assets'),

    function excalidrawResolve() {
      return {
        name: 'excalidraw-resolve',
        configureWebpack() {
          return {
            resolve: {
              alias: {
                'roughjs/bin/rough': require.resolve('roughjs/bin/rough.js'),
                'roughjs/bin/math': require.resolve('roughjs/bin/math.js'),
                'roughjs/bin/generator': require.resolve('roughjs/bin/generator.js'),
              },
            },
          };
        },
      };
    },

    function nestedPageRoutes() {
      return {
        name: 'nested-page-routes',
        contentLoaded({actions}) {
          for (const page of nestedPages) {
            actions.addRoute({
              path: `/${page}`,
              component: `@site/src/pages/${page}.tsx`,
              exact: false,
            });
          }
        },
      };
    },
  ],

  i18n: {
    defaultLocale: 'zh-Hans',
    locales: ['zh-Hans'],
  },

  presets: [
    [
      'classic',
      ({
        docs: {
          sidebarPath: './sidebars.js',
          editUrl: 'https://github.com/345jr/docs/tree/main/',
        },
        pages: {
          exclude: [...GlobExcludeDefault, ...nestedPages.map(page => `${page}.tsx`)],
        },
        blog: false,
        sitemap: {
          ignorePatterns: [
            '/private',
            '/private/**',
            '/whiteboard',
            '/whiteboard/**',
            '/calendar',
            '/calendar/**',
          ],
        },
        theme: {
          customCss: './src/css/custom.css',
        },
      }),
    ],
  ],

  themeConfig:
    ({
      image: 'img/docusaurus-social-card.jpg',
      colorMode: {
        respectPrefersColorScheme: false,
      },
      docs: {
        sidebar: {
          hideable: true,
          autoCollapseCategories: true,
        },
      },
      navbar: {
        title: 'Lopop Docs',
        logo: {
          alt: 'Lopop Docs Logo',
          src: 'img/logo.svg',
        },
        items: [
          {
            type: 'docSidebar',
            sidebarId: 'tutorialSidebar',
            position: 'left',
            label: '文档',
          },
          {
            type: 'custom-sectionLink',
            to: '/private',
            position: 'left',
            label: '私有文档',
          },
          {
            type: 'custom-sectionLink',
            to: '/editor',
            position: 'left',
            label: '在线编辑',
          },
          {
            type: 'custom-sectionLink',
            to: '/whiteboard',
            position: 'left',
            label: '白板',
          },
          {
            type: 'custom-sectionLink',
            to: '/calendar',
            position: 'left',
            label: '日历板',
          },
          {
            type: 'custom-themePicker',
            position: 'right',
          },
          {
            type: 'custom-fontPicker',
            position: 'right',
          },
        ],
      },
      prism: {
        theme: prismThemes.github,
        darkTheme: prismThemes.dracula,
      },
    }),
};

export default config;
