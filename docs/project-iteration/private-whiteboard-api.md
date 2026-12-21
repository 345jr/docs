---
title: 私有白板接口约定
sidebar_position: 2
description: 私有白板的 steward 后端接口清单、请求响应结构、存储与安全约束，以及部署侧必须同步的 nginx 改动。
tags: [站点建设, 前端, 后端]
---

# 私有白板接口约定

白板是**一块私有的 Excalidraw 场景**，落 steward 的 `data/private-boards/<板名>/`，鉴权复用编辑器已有的 `SessionStore`，不 commit、不触发构建。

:::tip[实现状态]
前端与后端均已上线（2026-11-01）。本文既是接口约定，也是实现记录——第六节的验收清单已逐条跑过。
2026-12-07 起保存走增量（`patch`）+ gzip 请求体，无变化时直接跳过写盘，详见第二节 3。
2026-12-12 起侧栏支持自定义分组（内置「精选」+ 自定义分组 + 无分组），行操作改右键菜单，拖拽改用 `@dnd-kit`，详见第二节 8。
:::

## 一、代码分布

### 前端

| 文件 | 作用 |
| --- | --- |
| `src/pages/whiteboard.tsx` | 页面：登录门、左右两栏骨架、保存调度、冲突处理 |
| `src/components/board/BoardCanvas.tsx` | 唯一 import Excalidraw 的地方，客户端渲染 + 按需加载样式/字体 |
| `src/components/board/BoardList.tsx` | 白板列表（搜索、右键菜单改名/删除/精选/移动分组、分组分段与分割线、`@dnd-kit` 拖拽排序、可收起）；顶部右侧放保存状态灯 |
| `src/components/board/GroupManagerModal.tsx` | 分组管理模态框：新建/编辑（名称、图标、颜色）/删除自定义分组，拖拽调整分组顺序 |
| `src/components/board/boardGroupIcons.tsx` | 分组图标登记表（只存图标名）与预设配色 |
| `src/utils/boardLayout.ts` | 布局纯逻辑：列表 ↔ 布局（分组 + 成员顺序）互转、内置精选分组兜底 |
| `src/components/board/SaveIndicator.tsx` | 侧栏底部的保存状态灯（idle 时返回 null，footer 随之隐藏） |
| `src/utils/boardClient.ts` | 接口封装（本文的调用方）；保存请求体 gzip 压缩 |
| `src/utils/boardFiles.ts` | 图片 data URL 与 `r2:` 引用互转；保存前上传，打开时拉回 |
| `src/utils/boardPatch.ts` | 增量保存的纯逻辑：轻量签名、基线、diff、体积取舍（`tests/boardPatch.test.mjs` 覆盖） |
| `src/utils/boardScene.ts` | 场景 JSON 读写、标题与文件名转换、体积上限 |
| `src/types/boardTypes.ts` | 共享类型 |
| `plugins/excalidraw-assets/index.js` | 把 Excalidraw 的 CSS 与字体拷到 `assets/excalidraw/<版本>/` |

### 后端（steward）

| 文件 | 作用 |
| --- | --- |
| `internal/privateboards/store.go` | `Store`：`root` + `writeMu` + rev 索引；`List / Read / Save / Create / Rename / Delete`。保存前外置图片 |
| `internal/privateboards/groups.go` | 侧栏布局：分组与成员（`.groups.json`）、`Layout / Groups / SetLayout`，以及兼容旧前端的 `Pins / SetPin / SetPins` |
| `internal/privateboards/blobs.go` | data URL ↔ `r2:` 引用，上传/读取走 `ObjectStore` |
| `internal/privateboards/r2.go` | Cloudflare R2 的 SigV4 客户端（不引 aws-sdk） |
| `internal/handlers/privateboards.go` | 白板 CRUD + `POST/GET /boards/blob`。`ready()` + `requireSession()` 照抄 `privatedocs.go` |
| `internal/handlers/router.go` | `Router.privboards` 字段 + 路由注册 |
| `cmd/steward/main.go` | `privateboards.New("data/private-boards")` 注入 |

路由：`/whiteboard` 与 `/whiteboard/*`（后者由 `docusaurus.config.js` 的内联插件注册，`postBuild` 会删掉 SSG 生成的占位目录）。导航栏「白板」入口位于「在线编辑」之后。

### 已实现的交互

- 登录复用 `/editor/api/unlock` 与 httpOnly `docs_session` Cookie，401 时与私有文档/编辑器一起广播 `docs-private:unauthorized`。
- 打开 `/whiteboard` 自动打开最近更新的一块白板；地址栏同步为 `/whiteboard/<文件名>`，刷新/收藏/新标签页都成立。
- 改动后防抖 **1200ms** 自动保存；侧栏底部状态灯常驻（未保存 / 保存中 / 已保存 / 保存失败 / 别处已修改）。
- 自动保存**只发增量**：与上次落盘的状态比，只带变化的元素、删除的 id，以及变化了的 `appState`/`files`；增量体积超过整份的 60% 时退回整份。画布没实质变化（只是滚动/选中/hover）时**一个请求都不发**。详见第二节 3。
- 保存成功后列表就地更新，不再整表重拉；服务端列表取标题走缓存，不再为了 `_title` 把每块板整份读进内存。
- 保存带 `base_rev` 做乐观并发控制；服务端返回 409 时**暂停自动保存**，提示「载入最新」或「覆盖保存」。
- 切换白板前强制落盘；关标签页前用 `beforeunload` 提醒 + `keepalive` 请求兜底。
- 改名 = 改文件名（标题就是文件名主干），路径与标题始终一致；重名时退化为「只改标题」。
- 布局是纯左右两栏：左侧栏占满导航栏以下的高度，右侧是画布；原来横贯整屏的顶栏已移除，只保留侧栏底部一行保存状态。
- 侧栏视觉与私有文档（`DocSidebar`）逐项对齐：滚动容器挂 `menu thin-scrollbar`、菜单项内边距/圆角走 Infima 变量、侧栏底色透明、收起按钮四边描边 + 双人字箭头、收起态整列内容 `visibility: hidden` 并在窄列上盖满高的展开按钮。
- 行操作全在**右键菜单**里（Base UI `ContextMenu`，Portal 到 body），行内不再有「三个点」按钮。菜单项：加入/取消精选、移动到分组（子菜单）、重命名、删除。触屏长按同样能唤出。
- 侧栏按分组分段：内置「精选」+ 自定义分组（名称、图标、颜色自选）排在前面，最后是「无分组」；**段与段之间有一道分割线**。
- 拖拽全部走 **`@dnd-kit`**（`PointerSensor` 留 6px 触发距离，点按仍是打开白板）：分组内拖拽排序、跨分组拖动（拖到别的分组或拖回无分组）。无分组按更新时间排序，不支持手动排序，所以无分组的行只可拖出、不可组内排序。
- 侧栏顶部新增「管理分组」按钮，打开模态框：新建/编辑/删除自定义分组、拖拽手柄调整分组顺序。删除有白板的分组时，组内的板**散出来变成无分组**；内置「精选」不可改名、删除，只能参与排序。
- 深色模式跟随站点 `colorMode`；窄屏侧栏默认收起，选中白板后自动收起。
- 加载链路上的三个阶段（拉列表 / 读白板 / 下载 Excalidraw 整包）共用一个 `CanvasLoading` 组件，只换文案；它常驻 DOM、靠 `data-hidden` 交叉淡出，画布则在 `data-obscured` 解除后才淡入，全程无中间占位切换。
- 地址栏同步用 `history.replaceState` 而非 `history.replace`：`/whiteboard` 与 `/whiteboard/*` 是两条独立路由，后者会让整页卸载重建（state 归零、列表重拉、画布重挂），正是「切换时闪一下」的根因。
- loading 有 320ms 最短展示时间，避免 `readBoard` 一帧返回时 loading 还没浮现就被撤掉。
- 导航栏的「私有文档 / 在线编辑 / 白板」用 `custom-sectionLink`（`src/components/SectionLink`）：已在该栏目内时点击不跳转，避免白板页被重置成 `/whiteboard` 再重开一遍画布。
- 单板内容超过 16 MB 时前端直接拦截并提示，不发请求。
- 侧栏右键菜单有「属性」，弹窗展示人看版 / Agent 看版大小、磁盘占用、图片张数、创建时间与最近编辑时间。

## 二、需要新增的接口

全部挂在 `/docs-api/boards/` 下（对外经 nginx 是 `/editor/api/boards/`），**除 unlock 外都要求 session**，校验方式与私有文档完全一致：读 `docs_session` Cookie（兼容 `Authorization: Bearer <token>` 与 `?token=`）。

:::note[为什么不复用私有文档接口]
私有文档的 `Save` 硬校验扩展名只允许 `.md`/`.mdx`，而白板是 `.excalidraw`。硬塞进去会污染文档链路（`/tree` 会返回白板，编辑器侧栏点进去会被 Tiptap 当 Markdown 打开）。独立接口 + 独立目录最干净。
:::

### 1. 列表

```
GET /boards
```

响应 `200`：

```json
{
  "boards": [
    {
      "path": "架构草图.excalidraw",
      "title": "架构草图",
      "size": 18342,
      "updated_at": "2026-11-01T12:34:56Z",
      "featured": true,
      "group": "featured"
    }
  ],
  "groups": [
    { "id": "featured", "name": "精选", "icon": "crown", "color": "#c9971a", "builtin": true },
    { "id": "g_m8xk2p9a", "name": "工作", "icon": "briefcase", "color": "#3b82f6" }
  ]
}
```

- **顺序即侧栏顺序**：有分组的板按 `groups` 的顺序、组内按成员顺序排在前面，其余（`group: ""`）按 `updated_at` **降序**垫底。前端直接照序渲染，不再排序。
- `group` 是所属分组 id，空串表示不属于任何分组；`featured` 等价于 `group === "featured"`（保留给旧前端）。
- `groups` 至少包含内置的「精选」（`builtin: true`）；它的名称/图标/颜色由服务端强制为默认值，客户端改不动。旧后端不返回 `groups`，前端退化为「只有精选」。
- `title` 取自场景 JSON 顶层 `_title`；缺失时退回文件名去扩展名。
- `size` 为字节数。`updated_at` 用 RFC3339（前端 `new Date()` 解析）。

### 2. 读取

```
GET /boards/read?path=<相对路径>
```

响应 `200`：

```json
{
  "path": "架构草图.excalidraw",
  "title": "架构草图",
  "content": "{\n  \"type\": \"excalidraw\",\n ... }",
  "rev": 7
}
```

- `content` 是**字符串**（场景 JSON 原文），不是嵌套对象——前端 `JSON.parse` 后交给画布。
- 默认会把场景里的 `r2:` 图片引用还原成 `data:` URL，旧前端不用改。`?files=ref` 返回磁盘上的瘦身 JSON，新前端自己用 `/boards/blob` 拉图片。图床暂时不可用时，还原失败的那张留着引用，其余内容照常返回。
- `rev` 是服务端维护的写入序号，从 1 开始，每次成功保存 +1。索引落在 `data/private-boards/.revs.json`（点开头，不会被当成白板列出），**进程重启不丢**——否则 steward 每次自更新都会让正在编辑的标签页撞一次假冲突，而「载入最新」会把未保存的改动丢掉。
- 路径不存在返回 `404`。

### 2b. 属性

```
GET /boards/info?path=<相对路径>
```

响应 `200`（侧栏右键「属性」弹窗的数据源）：

```json
{
  "path": "架构草图.excalidraw",
  "title": "架构草图",
  "rev": 7,
  "created_at": "2026-12-21T01:07:31Z",
  "updated_at": "2026-12-21T01:07:31Z",
  "human_bytes": 46611,
  "agent_bytes": 5726,
  "disk_bytes": 52400,
  "elements": 43,
  "images": 1
}
```

- `human_bytes`：`board.excalidraw` 的大小；`agent_bytes`：`agent.md` 的大小（没生成时为 0）；`disk_bytes`：白板目录全部文件大小之和（图片存 R2，不计入）。
- `elements` / `images`：场景里未删除的元素总数 / `type: "image"` 的元素数。
- `created_at` 记在白板目录的 `.meta.json` 里（保存用临时文件 + rename 整份替换，文件 birth time 会刷新，不能靠它）；`updated_at` 取 `board.excalidraw` 的修改时间。

### 3. 保存

请求体三选一，优先级 `patch` > `scene` > `content`（旧协议，仍兼容）：

```
POST /boards/save
Content-Type: application/json
Content-Encoding: gzip              # 可选；请求体 > 1KB 时前端会压
Cookie: docs_session=<token>

{
  "path": "架构草图.excalidraw",
  "patch": {                        # 增量：只带变了的东西
    "upserts": [ { "id": "abc", "index": "a4", "version": 12, "...": "..." } ],
    "deletes": ["def"],             # 消失的元素 id
    "appState": { "viewBackgroundColor": "#ffffff" },   # 只在变了时带
    "files": { "f1": { "dataURL": "r2:<sha>.png" } }     # 只在变了时带
  },
  "title": "架构草图",
  "base_rev": 7
}
```

整份保存（冲突后「覆盖保存」、或增量不划算时）把 `patch` 换成 `"scene": { ...场景对象... }`——**对象直传**，省掉一层「JSON 套 JSON」的转义；`"content": "<场景 JSON 字符串>"` 是旧协议，行为不变。

响应 `200`：

```json
{ "ok": true, "rev": 8, "size": 151512, "unchanged": false, "updated_at": "2026-11-01T12:40:00Z" }
```

- **增量语义**：`upserts` 按 `id` 覆盖已有元素或追加新元素，`deletes` 按 `id` 移除（未知 id 直接忽略）。所有元素都带 `index`（Excalidraw 的分数索引）时按 `index` 稳定排序，否则保持原顺序、新元素追加在后。
- **增量与整份落盘字节完全一致**：服务端两条路径的处理顺序相同（合并 → 外置图片 → 写 `_title` → 原子替换），前端保存成功后用「外置后的原始内容」重建基线即可接着发增量。
- **`unchanged`**：服务端把最终字节与磁盘当前字节比较，相同则**不写盘、不 bump rev、不重算 `agent.md`**，响应 `unchanged: true`（`rev` 仍是当前值）。前端据此判断「这次保存确实没有改动」。
- **请求体 gzip**：三种声明方式任选，handler 先解压再走限流（上限卡在解压后的字节数上，防 zip bomb）；未知 `Content-Encoding` 返回 `415`，坏 gzip 返回 `400`。
  - `POST /boards/save?gzip=1`（**前端用这个**）：不新增任何请求头。浏览器跨域走 `credentials: 'include'`，CORS 白名单会回显请求头。
  - `Content-Type: application/gzip`：同样是允许头里的字段，可用于不便改 URL 的客户端。
  - `Content-Encoding: gzip`：服务端仍支持，但浏览器跨域场景不能用（同上，预检会被拒）。
- 解压只读到「JSON 文档完整」为止，不强制校验 gzip 尾部 CRC：body 被截断但 JSON 已完整时照常保存（内容无损），中段损坏则 `400`。要发就发完整的 gzip，客户端别在流末尾截断。
- `base_rev` 与服务端当前 `rev` 不一致 → 返回 **`409`** 且响应体带当前 rev：

  ```json
  { "error": "conflict", "rev": 9 }
  ```

  前端据此进入「别处已修改」状态。
- `base_rev = -1` 表示**强制覆盖**（用户在冲突提示里点了「覆盖保存」），此时跳过 rev 校验。字段缺失时也按 `-1` 处理，避免漏传字段导致每次保存都冲突。
- 文件不存在时返回 `404`（新建走 `/create`，不在这里隐式创建，避免手滑路径写错就在别处生文件）。
- 写入前把 `title` 同步进场景 JSON 的顶层 `_title`（前端也会写，后端做一次兜底，保证列表标题永远与内容一致）。解析失败时原样保留内容，不把用户数据改成非法 JSON。
- 若配置了 `BOARD_R2_*`，保存（以及新建、改名）会把 `files` 里的 `data:` URL 换成 `r2:<sha256>.<ext>`，字节写到 R2。没有 data URL 时场景字节原样保留。图床失败返回 `502`，不会把半份引用写进磁盘。未配置时行为与以前一样，图片继续嵌在 JSON 里。
- 请求体上限在 handler 侧放宽到 32 MB（`content` 经 JSON 转义后可能翻倍），真正的 16 MB 业务上限仍由 store 按解码后的字节数把关，超出返回 `413`。
- 磁盘上元素缺 `id` 或出现重复 `id` 时增量会被拒绝（返回 `400`），因为按 id 合并会指错对象；这种情况退回整份保存即可。

### 3b. 图片

画布里 Excalidraw 只认 `data:` URL（0.18 把 `dataURL` 直接赋给 `img.src`，缩放时还按 data URL 做 `atob`）。磁盘和自动保存的正文里不放 base64，改成内容寻址的引用。

```
POST /boards/blob
Content-Type: image/png
<body 为原始字节，不是 JSON>

→ 200 { "ref": "r2:<64 位 sha256>.png" }
```

```
GET /boards/blob/<sha256>.<ext>
Cookie: docs_session=<token>

→ 200 原始字节，Content-Type 为图片类型
  Cache-Control: private, max-age=31536000, immutable
```

- 引用格式 `r2:<64 位小写 hex>.<ext>`，对象键 `<BOARD_R2_PREFIX>/<sha>.<ext>`，默认前缀 `blobs`。同一张图只存一份（先 HEAD，已有就不再 PUT）。
- 接受 png / jpeg / gif / webp / svg。单张上限 8 MB，超出 `413`。类型对不上、或文件名不是这个格式，返回 `400`。
- 桶保持私有。浏览器不能把 token 塞进 `<img src>`，所以前端 `fetch` 自动带 Cookie，转回 data URL 再交给画布。不要给这个桶开公共域名。
- 环境变量（只放 steward 的 `.env`，不进仓库）：`BOARD_R2_ACCOUNT_ID`、`BOARD_R2_ACCESS_KEY_ID`、`BOARD_R2_SECRET_ACCESS_KEY`、`BOARD_R2_BUCKET`、`BOARD_R2_PREFIX`。前四项缺任何一个，功能关闭。
- 前端在画布改动时就后台上传，自动保存的正文因此很小。关标签页的 `keepalive` 请求大约只有 64KB，来不及上传的部分由服务端保存时再外置。

### 4. 新建

```
POST /boards/create

{ "path": "新白板.excalidraw", "title": "新白板" }
```

响应 `200`：

```json
{ "path": "新白板.excalidraw", "title": "新白板", "content": "<空场景 JSON>", "rev": 1 }
```

- 同名已存在 → `409`，`{"error": "同名白板已存在"}`。
- 空场景由后端生成（与前端 `emptyScene()` 等价）：

  ```json
  {"type":"excalidraw","version":2,"source":"docs.lopop.top","elements":[],"appState":{"gridSize":null,"viewBackgroundColor":"#ffffff"},"files":{},"_title":"新白板"}
  ```

### 5. 改名 / 移动

```
POST /boards/rename

{ "path": "旧名.excalidraw", "new_path": "新名.excalidraw", "title": "新名" }
```

响应 `200`：`{ "ok": true, "path": "新名.excalidraw" }`

- `new_path == path` 时视为「只改标题」，不移动文件。
- 目标已存在 → `409`（前端据此退化为「只改标题」并提示）。
- 移动时若 `title` 非空，一并写进场景 JSON 的 `_title`；先写内容再 `rename`，避免出现「路径改了、标题没改」的中间态。
- `rev` 跟着白板走：改名不会让客户端看到「别处已修改」。

### 6. 删除

```
POST /boards/delete

{ "path": "架构草图.excalidraw" }
```

响应 `200`：`{ "ok": true }`。不存在返回 `404`。删除时同步把精选记录一起去掉。

### 7. 精选

加进 / 移出精选分组：

```
POST /boards/pin

{ "path": "架构草图.excalidraw", "featured": true }
```

响应 `200`：`{ "ok": true, "paths": ["架构草图.excalidraw", "零号白板.excalidraw"] }`

- `featured: true` 时把这块板插到精选**最前面**（刚精选的排第一）；已精选的重复调用不重复添加。
- `featured: false` 时移出精选，`paths` 是移除后的顺序。
- 返回的 `paths` 就是最新的精选顺序，前端直接据此重排列表。
- 板不存在 → `404`；缺 `path` 或 `featured` → `400`。

精选组内拖拽排序（整表重写）：

```
POST /boards/pins

{ "paths": ["零号白板.excalidraw", "架构草图.excalidraw"] }
```

响应 `200`：`{ "ok": true, "paths": [...] }`

- 顺序即精选分组内的展示顺序。不存在的板会被静默丢掉（响应里的 `paths` 已过滤），避免删板后留下空条目。
- 非 `.excalidraw` 或越界路径 → `400`。
- 这两个接口是**旧协议**，只为还在跑的旧前端保留；新前端一律走下一节的 `/boards/layout`。它们与布局共用同一份存储（见第三节）。

### 8. 侧栏布局

整表重写侧栏布局：分组（增删改 + 排序）与每块板的归属、组内顺序。

```
POST /boards/layout

{
  "groups": [
    { "id": "featured", "name": "精选", "icon": "crown", "color": "#c9971a" },
    { "id": "g_m8xk2p9a", "name": "工作", "icon": "briefcase", "color": "#3b82f6" }
  ],
  "members": [
    { "path": "架构草图.excalidraw", "group": "featured" },
    { "path": "零号白板.excalidraw", "group": "g_m8xk2p9a" }
  ]
}
```

响应 `200`：`{ "ok": true, "groups": [...], "members": [...] }`（落盘后的规范化结果，前端照此重排）。

- **成员顺序即组内顺序**：`members` 里同一分组的出现顺序就是展示顺序；`group` 为空串（或分组不在 `groups` 里）的板**散成无分组**，这正是「删除有白板的分组」的语义。
- 内置「精选」由服务端强制补上并固定名称/图标/颜色（入参里带了也只取位置），不能删除；自定义分组最多 50 个，名称 1–40 个字符，`id` 需匹配 `^[a-z0-9][a-z0-9_-]{0,31}$`，`icon` 匹配 `^[a-z0-9][a-z0-9-]{0,31}$`，`color` 是 `#rrggbb`。
- 同一块板只保留第一次出现；不存在的板静默丢掉；非 `.excalidraw` 或越界路径 → `400`；分组 id 重复、名称为空 → `400`。
- 整表覆盖，没有增量语义：前端每次都发全量布局，服务端一次原子写盘。

## 三、存储与安全约束

- 根目录：`data/private-boards/`（与 `data/private-docs/` 平级，`data/` 已在 `.gitignore`，不进 git、不触发构建）。
- 一块白板一个目录，目录名是板名。里面固定两份文件：`board.excalidraw`（场景 JSON）和 `agent.md`（保存时派生的只读视图，给 `ssh cat` / grep 用）。例如 API 路径 `零号白板.excalidraw` 落在 `data/private-boards/零号白板/board.excalidraw`。对外 path、前端 URL、`.revs.json` 的 key 仍是 `<板名>.excalidraw`，目录只是磁盘布局。
- 没有分类树，不接受带子目录的 path（`a/b.excalidraw` 会被拒绝），否则列表只扫一层时会漏掉。
- API 路径只允许 `.excalidraw` 扩展名，大小写不敏感，落盘前规范成小写扩展名。root 下残留的旧平铺文件（`<板名>.excalidraw` + `<板名>.agent.md`）在启动、列表和读取时收进对应目录。
- 路径校验复用 `privatedocs.validateRel` 的规则：拒绝空段、`.`、`..`、绝对路径、`~`、`\`，防目录逃逸。
- 单文件上限 **16 MB**（`content` 解码后的字节数，外置图片之后再量），超出返回 `413`。前端已同步拦同一阈值。图片字节不在这个文件里，单张另有 8 MB 上限。
- 写入用「临时文件 + fsync + rename」的原子替换，避免并发/断电写坏文件（白板是纯覆盖写，没有 git 兜底）。临时文件名是 `.tmp-<随机>`，放在板目录里，写盘瞬间不会被 `List` 当成一块白板。
- 所有写操作共用一把 `writeMu` 串行化（照抄 `privatedocs.Store` 的做法）。
- `rev` 索引落在 `<root>/.revs.json`。原计划只用内存 map，实现时改成落盘：steward 自更新/重启会让内存归零，正在编辑的标签页下一次自动保存就撞假冲突，而「载入最新」会把未保存的改动丢掉——用一次重启换一次数据丢失不划算。索引损坏或缺失时退化为空（各板从 1 开始），最坏只是多一次冲突提示。改名只挪目录，不改 rev。
- 侧栏布局落在 `<root>/.groups.json`（点开头，不会被 `List` 当成白板），结构是 `{"groups":[{"id","name","icon","color","builtin"}],"members":[{"path","group"}]}`。`.pins.json`（`{"paths":[...]}`）退化成给旧客户端看的镜像，每次落盘顺手同步一份；只有 `.pins.json` 的老库在首次加载时自动迁进 `.groups.json`（精选路径 → 精选分组成员）。列表、改名、删除都读同一份内存缓存（懒加载一次），写的时候原子替换；删除板子顺带清掉对应条目，改名把旧路径换成新路径，所以不会有指向已经不存在的板的悬空记录（即便手工改坏了，`List` 与 `SetLayout` 也会跳过不存在的板）。
- `GET /boards` 只需要每块板的 `_title`，为此把整份 `board.excalidraw` 读进内存再 `json.Unmarshal` 太浪费（实测 9 块板合计约 900 KB）。现在标题走缓存：按文件的 `size + mtime` 命中，没变就不再读盘。坏 JSON 不让整页挂掉：标题退回目录名，仍列出来让用户能打开修或删。
- `agent.md`（给 `ssh cat` / grep 用的只读视图）改成**异步**生成：保存时只打脏标记，后台协程防抖 1200ms 后重算，不再让每次保存都多一次 fsync。新建与改名仍同步生成，保证「刚建完就 cat」能看到东西。

## 四、steward 侧改动

照私有文档的模式，改动很小：

| 文件 | 改动 |
| --- | --- |
| `internal/privateboards/store.go`（新增） | `Store`：`root` + `writeMu` + rev 索引；方法 `List / Read / Save / SavePatch / Create / Rename / Delete`，路径校验规则与 `privatedocs` 一致；`commit` 负责「无变化不写盘」与 `agent.md` 异步重算 |
| `internal/privateboards/patch.go`（新增） | 增量合并：`Patch` 结构、`parseSceneDoc`、`applyPatch`、`sortByIndex` |
| `internal/handlers/privateboards.go`（新增） | 6 个 handler，`ready()` + `requireSession()` 照抄 `privatedocs.go`；`failBoard()` 把 store 的错误哨兵映射成 404/409/413 |
| `internal/handlers/router.go` | `Router` 加字段 `privboards *PrivateBoardsHandler`；`NewRouter` 加参数 `privateBoards *privateboards.Store`；注册 6 条路由 |
| `cmd/steward/main.go` | `privateBoards := privateboards.New("data/private-boards")`，传给 `NewRouter` |

路由注册（放在私有文档那组之后）：

```go
mux.HandleFunc("GET /boards", r.privboards.HandleList)
mux.HandleFunc("GET /boards/read", r.privboards.HandleRead)
mux.HandleFunc("POST /boards/save", r.privboards.HandleSave)
mux.HandleFunc("POST /boards/blob", r.privboards.HandleBlobPut)
mux.HandleFunc("GET /boards/blob/{name}", r.privboards.HandleBlobGet)
mux.HandleFunc("POST /boards/create", r.privboards.HandleCreate)
mux.HandleFunc("POST /boards/rename", r.privboards.HandleRename)
mux.HandleFunc("POST /boards/layout", r.privboards.HandleSetLayout)
mux.HandleFunc("POST /boards/delete", r.privboards.HandleDelete)
```

:::warning[别忘了一处]
`NewRouter` 的签名会变，`cmd/steward/main.go` 里那唯一一处调用要同步加参数，否则编译不过。仓库里没有其他调用点。
:::

## 五、部署侧必须同步的两处

### 1. nginx：请求体上限 + 一条**容易写错**的 location（**阻塞项**）

docs 站点的 vhost 原本没设 `client_max_body_size`，走 nginx 默认 **1 MB**——带一张截图的白板必然 `413`。

而且原有的 `/editor/api/` 是 `proxy_pass .../docs-api/docs-editor/`，白板接口 `/editor/api/boards` 会被它接走，变成 `/docs-api/docs-editor/boards` → 404。所以要单独加一条前缀更长的 location。

`/etc/nginx/sites-available/docs.lopop.top`：

```nginx
server {
    listen 80;
    server_name docs.lopop.top;

    root /var/www/docs;
    index index.html;

    # 私有白板带插图时 JSON 会很大（前端限制单板 16MB，steward 侧同样 16MB）
    client_max_body_size 32m;

    # 白板接口：/editor/api/boards* → /docs-api/boards*
    # 必须写在下面 /editor/api/ 之前，且**不带尾斜杠**——前端列表接口就是
    # GET /editor/api/boards，写成 /editor/api/boards/ 会漏掉它。
    location ^~ /editor/api/boards {
        proxy_pass http://127.0.0.1:9092/docs-api/boards;
        include snippets/proxy-common.conf;
    }

    location ^~ /editor/api/ {
        proxy_pass http://127.0.0.1:9092/docs-api/docs-editor/;
        include snippets/proxy-common.conf;
    }

    ...
}
```

改完 `nginx -t && systemctl reload nginx`。

:::note[`^~` 前缀匹配是按长度取最长]
两条 location 都是 `^~`，nginx 选前缀最长的那条，与书写顺序无关；写在前面的说明是为了让人一眼看到「boards 要先于 `/editor/api/`」。真正的坑在尾斜杠：`/editor/api/boards/` 匹配不到 `/editor/api/boards`，那个请求会落到 `/editor/api/` 上，被拼成 `/docs-api/docs-editor/boards`。
:::

### 2. 静态资源体积

`plugins/excalidraw-assets` 会把 Excalidraw 的字体整目录拷进产物：**+13 MB**（234 个 woff2，含中文 Xiaolai 分片）。加上 JS 约 +3 MB（全部是 async chunk，首页不加载）。

- 现有 `location ^~ /assets/` 已配 `expires 1y` + `immutable`，字体和 CSS 都在这个前缀下，**无需改 nginx**。
- release zip 会因此从约 60 MB 涨到约 75 MB，部署耗时略增。

## 六、验收

接口层已用真实密钥在服务器上逐条跑过（`curl` 走公网 `https://docs.lopop.top/editor/api/boards/*`）：

| 用例 | 结果 |
| --- | --- |
| 无 token 访问 | `401` |
| 列表（空库） | `{"boards":[]}` |
| 新建 → 列表 → 读取 | `rev` 从 1 起，`_title` 已写入内容，列表按更新时间倒序 |
| 保存（`base_rev` 匹配） | `200`，`rev` +1 |
| 保存（`content` 旧协议） | `200`，行为与上线时一致 |
| 保存（`scene` 对象直传） | `200`，落盘字节与 `content` 一致 |
| 保存（`patch` 增量） | `200`，落盘字节与整份保存**逐字节一致**（随机 40 轮 + 真实白板实测） |
| 保存（gzip 请求体） | `200`；坏 gzip `400`、未知编码 `415`、解压后超限 `413` |
| 保存（内容与磁盘相同） | `200`，`unchanged: true`，`rev` 不变、不写盘 |
| 保存（`base_rev` 过期） | `409` + `{"error":"conflict","rev":N}` |
| 强制覆盖（`base_rev=-1`） | `200` |
| 保存不存在的路径 | `404` |
| 改名（换路径 / 只改标题） | `200`，`rev` 跟着走 |
| 改名到已存在的名字 | `409` |
| 删除 → 再删 | `200` → `404` |
| 精选 → 列表 | `200`；`featured: true` 且排在最前 |
| 精选重复添加 / 取消精选 | 顺序不变 / 移出精选 |
| 重写精选顺序 | `200`；列表按新顺序，不存在的板被丢掉 |
| 保存布局（新建分组 + 归属） | `200`；列表按分组顺序，响应里的 `groups`/`members` 已规范化 |
| 保存布局（删掉有白板的分组） | `200`；组内的板 `group` 变空，落到无分组 |
| 保存布局（非法 id / 重名 / 越界路径） | `400` |
| 改名 / 删除精选中的板 | 精选记录跟着改 / 自动清掉 |
| 路径逃逸（`../../etc/passwd`） | `400` |
| 非 `.excalidraw` 扩展名 | `400` |
| 2 MB / 15 MB 内容 | `200`（验证 nginx 32 MB 生效） |
| 17 MB 内容 | `413` |
| steward 重启后 rev 保持 | 保持，无假冲突 |

浏览器侧（登录、自动打开最近一块、防抖保存、冲突提示、深色模式、窄屏侧栏）请按下面清单人工过一遍：

1. 未登录时显示解锁框；用编辑器密钥解锁后直接进入（三处互通，无需二次输入）。
2. 首次进入自动打开最近一块白板；左侧列表按更新时间倒序。
3. 画几笔 → 1.2 秒后侧栏底部变「已保存 · 刚刚」；刷新页面内容还在。
4. 新建 → 侧栏立即出现 → 画东西 → 保存成功。
5. 右键某块白板 → 重命名 → 列表名称与地址栏路径**同时**变化；菜单要完整可见、可按 Esc 关闭。
6. 删除 → 列表消失；删的若是当前板，回到空态。
7. 开两个标签页改同一块板 → 后保存的那个显示「别处已修改」，点「载入最新」能拿到对方版本，点「覆盖保存」能强推自己的。
8. 上传一张大截图（接近 10 MB）→ 保存成功。
9. 深色模式下画布跟随；手机宽度下侧栏默认收起、画布占满。
10. 「管理分组」→ 新建一个带颜色和图标的分组 → 保存 → 侧栏出现新分组；把白板拖进去 / 右键「移动到分组」→ 归属正确，刷新后仍在。
11. 组内拖拽排序、跨分组拖动、拖回无分组 → 刷新后顺序与归属都保持。
12. 删除一个有白板的分组 → 组内的板回到无分组，白板本身不受影响。

## 七、已知限制

- **无版本历史**：白板不进 git，保存是覆盖写，误删不可恢复。后续要留历史得靠服务端定期快照（`data/private-boards/.snapshots/`）。
- **无协作**：没有实时多人编辑，冲突靠 `base_rev` 事后检测。rev 索引是落盘的（`.revs.json`），但删掉它或换机器后各板会从 1 重新计数，届时开着的标签页可能撞一次冲突——点「载入最新」前先确认没有未保存的改动。
- **图片在私有 R2**：`BOARD_R2_*` 配齐后，场景 JSON 里是 `r2:` 引用，字节在桶 `whiteboard`。导出的 `.excalidraw` 若在外置之后保存，拿到的是引用不是像素；要在官方应用里打开，得先在本站打开（会还原成 data URL）再导出。图床密钥和 SkyDrop 是同一把账号级令牌，轮换时两边一起失效。
- **导出走 Excalidraw 自带菜单**（PNG/SVG/`.excalidraw` 文件），本站不额外做导出接口。
- **不做公开分享**：目前白板只有私有入口。若要嵌进私有文档或公开分享，需要额外的「导出为图片 + 上传」链路。
- `appState.name` 上游只标 `browser`（导出/服务端都丢），所以标题存的是自定义顶层键 `_title`；Excalidraw 的 `restore()` 会忽略未知顶层键，文件仍是合法 `.excalidraw`，官方应用可直接打开。
