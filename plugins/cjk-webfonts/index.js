// @ts-check

const fs = require('node:fs');
const path = require('node:path');

const FONTS = [
  {
    key: 'lxgw',
    pkg: '@callmebill/lxgw-wenkai-web',
    versionFile: 'VERSION',
    weights: [
      {dir: 'lxgwwenkai-regular', out: 'regular', css: 'result.css'},
      {dir: 'lxgwwenkai-medium', out: 'medium', css: 'result.css'},
    ],
    ignore: ['**/index.html', '**/reporter.json', '**/result.min.css'],
  },
  {
    key: 'notoSerif',
    pkg: 'noto-serif-sc',
    weights: [
      {dir: 'noto_serif_sc_regular', out: 'regular', css: 'css.css'},
      {dir: 'noto_serif_sc_bold', out: 'bold', css: 'css.css'},
    ],
    ignore: [],
  },
];

function resolvePkgRoot(siteDir, pkg) {
  return path.dirname(require.resolve(`${pkg}/package.json`, {paths: [siteDir]}));
}

function readVersion(pkgRoot, font) {
  if (font.versionFile) {
    return fs
      .readFileSync(path.join(pkgRoot, font.versionFile), 'utf8')
      .trim()
      .replace(/^v/, '');
  }
  return JSON.parse(fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'))
    .version;
}

module.exports = function cjkWebfontsPlugin(context) {
  const fonts = FONTS.map((font) => {
    const pkgRoot = resolvePkgRoot(context.siteDir, font.pkg);
    const version = readVersion(pkgRoot, font);
    const baseDir = `assets/fonts/${font.key}/${version}`;
    return {
      key: font.key,
      pkgRoot,
      ignore: font.ignore,
      version,
      baseDir,
      weights: font.weights,
      stylesheets: font.weights.map(
        ({out, css}) => `${baseDir}/${out}/${css}`,
      ),
    };
  });

  return {
    name: 'cjk-webfonts',

    async loadContent() {
      return Object.fromEntries(
        fonts.map(({key, version, baseDir, stylesheets}) => [
          key,
          {version, baseDir, stylesheets},
        ]),
      );
    },

    async contentLoaded({content, actions}) {
      actions.setGlobalData(content);
    },

    configureWebpack(config, isServer, {currentBundler}) {
      if (isServer) {
        return {};
      }

      const CopyPlugin =
        currentBundler.name === 'rspack'
          ? currentBundler.instance.CopyRspackPlugin
          : require('copy-webpack-plugin');

      const patterns = fonts.flatMap((font) =>
        font.weights.map(({dir, out}) => ({
          from: path.join(font.pkgRoot, dir),
          to: `${font.baseDir}/${out}`,
          toType: 'dir',
          globOptions: font.ignore.length ? {ignore: font.ignore} : undefined,
          info: {minimized: true},
        })),
      );

      return {plugins: [new CopyPlugin({patterns})]};
    },
  };
};