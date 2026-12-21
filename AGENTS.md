# AGENTS.md

本仓库是 Lopop 的个人知识库，基于 Docusaurus 3（classic 主题），只用于文档，不含博客。当前锁定版本为 **3.10.2**（见 `package.json`），升级版本时需同步检查 Markdown 语法兼容性（如 admonition 标题在 3.1+ 必须用 `:::tip[标题]` 方括号写法，v2 的 `:::tip 标题` 会失效）。

## 部署流程

- 推送到 GitHub `main` 后，`.github/workflows/deploy.yml` 先派给 MyOps 公司机构建（`docs-web` 食谱）；公司机离线、超时或基建失败才回退 GitHub Actions。`npm ci` + `npm run build` 的产物打成 `docs-web.zip`，由 MyOps 发 `docs-v0.<run>` / `docs-latest` Release 并部署到 `/var/www/docs`，Telegram 通知结果。
- 构建和部署基本都在远端完成，本地不需要保留 `node_modules/`、`build/`、`.docusaurus/`。
- 如需本地预览：先 `npm ci`，再 `npm start`（开发）或 `npm run build`（生产构建，会检查坏链）。

## 目录说明

- `docs/`：文档内容，中文编写，支持 `.md` 与 `.mdx`（可写 React）。
- `src/`：自定义组件与页面。
- `src/home-themes/`：首页主题。`registry.ts` 是注册表，每个主题是一个自包含目录（组件 + 样式 + 素材引用，如 `clover/`）。新增主题只需实现组件并在 `HOME_THEMES` 登记一行；SSR 固定渲染默认主题，用户选择存 localStorage（`docs-home-theme`），由导航栏「主题」模态框（`src/components/ThemePicker`，内含首页风格 + 主题色两个区块）切换。
- `docusaurus.config.js`：站点配置。已关闭 blog、移除 footer、开启侧边栏折叠（`docs.sidebar.hideable`）。
- `sidebars.js`：侧边栏配置，当前按 `docs/` 目录自动生成。
- `src/types/`：TypeScript 共享类型。`editorTypes.ts`（在线编辑页）、`privateTypes.ts`（私有文档页与 `utils/privateClient.ts`）、`boardTypes.ts`（私有白板页与 `utils/boardClient.ts`）。**别把类型文件放进 `src/pages/`**——那里每个文件都会被 Docusaurus 当成路由，会多出一个 `/xxxTypes` 页面并在 SSG 阶段构建失败。

## 类型检查

仓库**没有** `tsconfig.json`，`src/` 下的 import 一律用相对路径，别写 `@site/` 别名
（那个别名只有打包器认，tsc 会报 TS2307，并让下游参数退化成隐式 any）。全量检查
（typescript 未列入依赖，需临时拉取）：

```bash
npx -p typescript@6.0.3 tsc --noEmit --jsx react-jsx --skipLibCheck \
  --moduleResolution bundler --module esnext --target es2022 \
  $(find src -name '*.ts' -o -name '*.tsx')
```

TS 6.0 起 `noImplicitAny` 默认开启（与有无 tsconfig 无关），`src/` 目前**类型错误为 0**；
新增代码请补类型注解，别让隐式 any 重新长回来。类型检查不进构建：GitHub Actions 只跑 `npm run build`。

## 约定

- 文档使用中文；文件名用英文小写加连字符，保证 URL 友好。
- 提交信息使用中文，并带 `feat:` / `fix:` / `docs:` / `chore:` 前缀。
- `onBrokenLinks: 'throw'`：构建时遇到坏链会直接失败，改完文档建议先确认链接有效。

## 私有白板

`/whiteboard` 是 Excalidraw（`@excalidraw/excalidraw`，**版本锁死** 0.18.1）做的私有白板，与私有文档共用同一把密钥和 httpOnly `docs_session` Cookie 登录态。后端接口与存储实现以 steward 代码为准（`internal/privateboards/`、`internal/handlers/privateboards.go`）。

四个必须记住的点：

1. **CSS 和字体不进全局样式表**。`import '@excalidraw/excalidraw/index.css'` 在 `future.v4` 下会被合进全局 `styles.css`（135KB→279KB），所以走 `plugins/excalidraw-assets` 拷到 `assets/excalidraw/<版本>/`，`BoardCanvas` 挂载前才注入 `<link>` 并设 `window.EXCALIDRAW_ASSET_PATH`。
2. **资源路径必须过 `useBaseUrl`**。相对路径会被解析成「当前页面目录 + 相对路径」，在 `/whiteboard/<文件名>` 下会 404。
3. **rspack 解析不了 `roughjs/bin/rough`**（无 exports 的扩展名解析差异），`docusaurus.config.js` 里有三条 alias 兜着，删了直接构建失败。
4. **`onChange` 不等于内容变了**。滚动/选中/hover 都会触发，`BoardCanvas` 里用 `sceneSignature()`（只比 elements + files）过滤，否则刚存完就变脏、无限循环保存。
5. **移动端只读铁律**。移动端（`max-width: 996px`）白板只允许查看、不允许任何编辑：Excalidraw 必须以 `viewModeEnabled` 只读模式运行，忽略 `onChange`，不产生保存请求；侧栏隐藏新建/重命名/删除/分组管理/拖拽排序等入口（只保留切换白板、搜索、适应画布）。所有写操作（创建、重命名、删除、布局、画布保存）都要在入口和处理器双处拦住。

另外：`useColorMode` 不能在页面顶层调用（SSG 阶段没有 Provider，`docusaurus build` 会抛 `ReactContextError`），只能在 `BrowserOnly` 包住的组件里用。

## 正文字体切换

`src/components/FontPicker` 提供系统默认 / 霞鹜文楷 / 思源宋体三个选项，结果存
localStorage。CSS 变量定义在 `src/css/custom.css`：

- `--site-content-font`：正文（仅 `.main-wrapper main`，侧边栏与导航栏不受影响）
- `--site-emphasis-font`：标题、`<strong>/<b>`、表头 `<th>`
- `--site-heading-weight`：标题字重

三个变量都有「跟随正文」的默认值，FontPicker 不设置时即为系统字体。代码块始终用
`--ifm-font-family-monospace`，custom.css 里有一条同优先级的兜底规则防止被覆盖。

字体来源：

| 选项 | 包 | 字体版本 | 授权 |
| --- | --- | --- | --- |
| 霞鹜文楷 | `@callmebill/lxgw-wenkai-web` | v1.522（官方 `lxgw/LxgwWenKai`） | OFL 1.1 |
| 思源宋体 | `noto-serif-sc` | v2.002（官方 `adobe-fonts/source-han-serif`） | OFL 1.1 |

不要引入方正系列字体：需通过字加客户端购买授权，且随仓库分发有合规风险。

三个需要记住的点：

1. **霞鹜文楷只有 Regular 一个字重**，标题直接匹配 700 会被浏览器合成伪粗体。所以
   它的标题/加粗走同包的 `LXGW WenKai Medium`（真字重，500）。注意 Medium 的 family
   名是 `LXGW WenKai Medium`，与 Regular 是两个独立 family，必须靠
   `--site-emphasis-font` 显式切过去。
2. **思源宋体的 Regular 与 Bold 同属 `Noto Serif SC`**，标题吃 `font-weight: 700`
   就是真 Bold，不需要额外变量，FontPicker 里不用配 `emphasis`。
3. **字体 CSS 不进全局样式表**。上百条 `@font-face` 由 `plugins/cjk-webfonts` 拷到
   `assets/fonts/<字体>/<版本>/<字重>/`，FontPicker 在用户真正选中时才注入 `<link>`。
   若改回 `import '.../result.css'`，会因 `future.v4` 默认启用 rspack 而被合进全局
   `styles.css`，让所有访客都替字体买单。

新增字体只需在 `plugins/cjk-webfonts/index.js` 的 `FONTS` 里登记一行（包名 + 要拷的
字重目录 + 各字重的 CSS 文件名），产物路径与前端 `<link>` 会自动跟上；再在 FontPicker
的 `FONTS` 数组里加一个选项即可。升级字体只改 `package.json` 版本号。
