// @ts-check

const fs = require('node:fs');
const path = require('node:path');

const PKG = '@excalidraw/excalidraw';

function resolvePkgRoot(siteDir) {
  let dir = path.dirname(require.resolve(PKG, {paths: [siteDir]}));
  for (let i = 0; i < 6; i += 1) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error(`无法定位 ${PKG} 的包根目录`);
}

module.exports = function excalidrawAssetsPlugin(context) {
  const pkgRoot = resolvePkgRoot(context.siteDir);
  const version = JSON.parse(
    fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'),
  ).version;
  const baseDir = `assets/excalidraw/${version}`;
  const prodDir = path.join(pkgRoot, 'dist/prod');

  return {
    name: 'excalidraw-assets',

    async contentLoaded({actions}) {
      actions.setGlobalData({
        version,
        baseDir,
        stylesheet: `${baseDir}/index.css`,
        fontsPath: `${baseDir}/`,
      });
    },

    configureWebpack(config, isServer, {currentBundler}) {
      if (isServer) {
        return {};
      }

      const CopyPlugin =
        currentBundler.name === 'rspack'
          ? currentBundler.instance.CopyRspackPlugin
          : require('copy-webpack-plugin');

      return {
        plugins: [
          new CopyPlugin({
            patterns: [
              {
                from: path.join(prodDir, 'index.css'),
                to: `${baseDir}/index.css`,
                info: {minimized: true},
              },
              {
                from: path.join(prodDir, 'fonts'),
                to: `${baseDir}/fonts`,
                toType: 'dir',
                info: {minimized: true},
              },
            ],
          }),
        ],
      };
    },
  };
};
