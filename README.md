# docs

Lopop 的个人文档站 + 私有工作区：<https://docs.lopop.top>。
Docusaurus 3.10.2（classic 主题）+ React 19，纯静态站点；私有页面共用一把密钥登录，数据都在 1 号机的 steward。

## 页面

- 公开文档：`docs/` 下的 Markdown / MDX，按目录自动生成侧边栏。
- `/private`：私有文档，存在 1 号机 `data/private-docs/`，不进 Git、不触发构建。
- `/editor`：在线编辑，Tiptap 富文本改 1 号机的 docs 仓库，保存 = 写文件 + commit + push，自动走下面的上线链路。
- `/whiteboard`：私有白板，Excalidraw 0.18.1（版本锁死）。存在 1 号机 `data/private-boards/<板名>/`：`board.excalidraw`（人看）、`agent.md`（Agent 看的派生视图）、`.meta.json`（创建时间）；图片走 R2。移动端只读。
- `/calendar`：私有日历板，按月显示日期、农历、节气与法定节假日/调休，今天高亮；数据来自 `chinese-days`。事件分「事件库」和日期安排：在「事件库」里预设事件的名称、一句短文案、颜色与 lucide 图标，右键日期的「添加事件」子菜单即可选用或新建；日期格会显示多个事件标签，放不下的以 `+N` 收起。数据存在 1 号机 steward（`/docs-api/calendar/events`）。

四个私有页面共用 `STEWARD_DOCS_EDITOR_KEY`：`POST /docs-api/docs-editor/unlock` 换 24 小时 httpOnly `docs_session` Cookie。
前端接口统一走 `https://api.lopop.top/docs-api/*`；Agent 和脚本也可以走 `https://docs.lopop.top/editor/api/*`。两条路最终都由 nginx 转给 1 号机的 steward（Go，`127.0.0.1:9092`）。

## 本地开发

```bash
npm ci
npm start                    # http://localhost:3000
# 或 npx docusaurus start --port 3100 --no-open
```

本地只有前端，接口默认连线上 `https://api.lopop.top`，私有页的写入会直接落线上。没有 staging。

类型检查（仓库没有 `tsconfig.json`，`src/` 下的 import 一律用相对路径，别写 `@site/`）：

```bash
npx -p typescript@6.0.3 tsc --noEmit --jsx react-jsx --skipLibCheck \
  --moduleResolution bundler --module esnext --target es2022 \
  $(find src -name '*.ts' -o -name '*.tsx')
```

生产构建（会检查坏链）：

```bash
npm run build
```

## 部署

推送 `main` 后由 `.github/workflows/deploy.yml` 触发：

1. Actions 先问 MyOps（`https://steward.lopop.top/deploy/build`）：公司机在线就派给公司机的 `myops-builder` 跑 `docs-web` 食谱（`npm ci` + `npm run build`，把 `build/` 打成 `docs-web.zip`）。
2. 公司机把产物传回 1 号机 MyOps，由其代发 GitHub Release `docs-v0.<run>` 和 `docs-latest`，再部署到 `/var/www/docs`。
3. 公司机离线、25 秒没人领活或基础设施失败时，回退 GitHub Actions 自己构建并发布 `docs-latest`，再回调 MyOps 部署。

查看部署进度：`~/.dsh/skills/lopop-dev/scripts/myops summary`（`project=docs`）。

## 目录

```
docs/                  公开文章
src/pages/             首页 + /private + /editor + /whiteboard + /calendar
src/components/        board（白板侧栏/属性弹窗等）、FontPicker、ThemePicker、首页主题组件
src/utils/             privateClient、boardClient、boardScene、boardPatch、boardListSync 等
src/home-themes/       首页主题注册表，每个主题一个自包含目录
src/types/             editorTypes / privateTypes / boardTypes（别放进 pages/）
plugins/               cjk-webfonts、excalidraw-assets（按需拷资源）
static/                静态资源
tests/                 node --test 的纯函数测试
```

实现细节以代码为准（前端本仓库，后端在 steward 的 `internal/privateboards/`、`internal/docseditor/`、`internal/handlers/privateboards.go`）。
