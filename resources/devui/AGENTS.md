# DEVUI 前端项目说明（AI Agent 必读）

本文件是 `ssoc-manager/resources/devui` 前端项目的开发规范、风格与约束说明。
任何 AI Agent（或开发者）在改动本项目前，应先阅读本文件，保持与既有实现一致。

---

## 1. 项目定位与边界

- 本项目是一套 **全新 UI**，基于 **React + shadcn/ui**，用于 `ssoc-manager` 的管理控制台。
- 工作目录固定为 `ssoc-manager/resources/devui`。
- **只能修改工作目录内的文件**；其它目录（尤其后端 Go 代码、`resources` 下其它目录）严禁改动。
- 若发现后端 BUG 或建议，仅通过文字向用户反馈，禁止私自修改。
- 后端接口实现位于 `ssoc-manager/appv3/restapi/*.go`（路由注册与 handler 均在 `Restapi` 相关文件中）。

## 2. 技术栈与版本

- Vite 8 + React 19.3 + TypeScript 6.0
- Tailwind CSS 4.3（`@tailwindcss/vite` 插件，`@theme inline` 映射 CSS 变量）
- shadcn/ui 风格组件（自实现于 `src/components/ui/`，依赖 Radix UI）
- react-router-dom v7（`BrowserRouter` + `basename="/devui"`）
- monaco-editor + @monaco-editor/react（文件编辑/预览、接口调试报文）
- react-markdown + remark-gfm（markdown 渲染）
- zod（表单校验）、sonner（toast）、lucide-react（图标）
- @xterm/xterm + addon-fit + addon-unicode-graphemes（Web 终端）
- webdav（中心端/中继节点文件管理）
- qrcode.react（TOTP 绑定二维码）、input-otp（6 位验证码）
- @a2ui/react + @a2ui/web_core（0.15.0，A2UI v1.0 声明式 Agent UI 渲染）；官方包依赖 zod 3，
  项目主用 zod 4，因此通过 npm 别名 `zod3` 引入 v3 供自定义 A2UI 组件写 schema
- @fontsource-variable/roboto-flex（A2UI 画布专用字体，与 A2UI Playground 一致；网页其它区域仍用项目等宽字体）
- unkernel（浏览器内 wasm Linux 内核）+ wland（Wayland 合成器，`wland/client`，把 guest 应用显示为页面窗口）
- 包管理器：`npm`（注意 Windows 下用 `npm.cmd`）
- AI 助手页按路由懒加载（`React.lazy`），避免 A2UI 依赖进入主包
- unkernel 页同样懒加载，且 `optimizeDeps.exclude: ["unkernel", "wland"]`（两者都用 `new URL(..., import.meta.url)` 定位 wasm）

## 3. 常用命令

```bash
npm run dev     # 启动 Vite（端口 8087）
npm run build   # 执行 tsc -b && vite build
npm run lint    # eslint（必须 0 error）
```

除非用户明确要求，不要在每次改动后运行 `npm run build`；如有必要，可单独运行 `npm run lint`。
当前 lint 基线为 **0 error / 3 warning**（`badge.tsx`、`button.tsx`、`file-icon.tsx` 的既有
react-refresh warning），不允许新增 error/warning。
`eslint-plugin-react-hooks@7` 新增的 `react-hooks/set-state-in-effect` 已在 `eslint.config.js` 中关闭
（与项目既有的 `useEffect + load()` 取数模式冲突），其余 React Compiler 规则（`purity`、
`preserve-manual-memoization` 等）保持开启。
TypeScript 固定为 `~6.0.3`：`typescript-eslint@8` 的 peer 范围是 `<6.1.0`，暂不支持 TS 7。

## 4. 目录结构

```
src/
  components/
    ui/                  # shadcn 风格通用组件（button/input/select/dialog/card/table/switch/...）
    layout/              # 整体布局（sidebar + 展示区）
    app-toaster.tsx      # sonner Toaster（跟随主题，自定义配色）
    dark-embedded-frame.tsx # 旧版页面/大屏 iframe 嵌入（invert / overlay 两种模式）
    data-pagination.tsx  # 共享分页（每页条数、输入页码跳转）
    page-header.tsx      # 页面标题栏标准件：PageHeader / SegmentedTabs / StatusDot
    section-panel.tsx    # 详情页区块卡片：SectionPanel / FieldGrid
    detail-field.tsx     # 详情字段（10px 标签 + 12px 值，超长截断 + 悬浮提示）
    info-tooltip.tsx     # 问号图标 + 富文本提示
    logo.tsx             # 四色 Logo 与 SSOC 彩色文字
    theme-toggle.tsx
    tooltip-hint.tsx     # 统一悬浮提示
    web-terminal.tsx     # xterm + WebSocket 虚拟终端
  features/              # 按业务域组织
    ai-chat/             # AI 助手（SSE 对话流、Basic / Playground 画布）
    ai-chat-model/       # 聊天模型配置（api + types）
    ai-chat-skill/       # AI 技能 SKILL 配置（api + types）
    auth/                # 旧版登录 API、咚咚扫码登录
    broker/              # 中继节点（列表、详情各 Tab、配置编辑、WebDAV、接口调试）
    buildinfo/           # 编译信息展示（中心端与中继节点复用）
    central/             # 中心端（监控、配置、定时任务、路由、buildinfo）
    cmdb/                # CMDB 数据浏览（api + types，部门树 + 资产分页）
    cmdb-config/         # CMDB 配置（api + types）
    certificate/         # TLS 证书（api + types）
    redis-config/        # Redis 连接配置（api + types）
    minion/              # 探针节点类型（v3 列表 + 旧版删除/详情 API）、连接历史、活跃子流
    oauth-config/        # 身份验证（OAuth 配置 api + types）
    reverse-proxy/       # 反向代理（列表 + 创建/编辑/删除）
    server-events/       # SSE 事件流（连接、重连、订阅 hook、通知卡片、事件历史、铃铛面板）
    system-process/      # 系统进程（列表 + 连接/文件详情，中心端与中继节点复用）
    victoria-metrics/    # VictoriaMetrics 推送配置（api + types）
    unkernel/            # unkernel 桌面（Debian + wland 窗口、内核控制台终端窗口）
    zip-archive/         # 归档（列表 + 创建/编辑弹窗 + api + types）
    zip-file/            # 归档内部文件（文件树 + 预览 + 编辑 + api + types）
  pages/                 # 路由页面
    login.tsx            # 扫码 / 账密 + TOTP 登录
    ai-chat.tsx          # AI 助手（实验性，SSE + A2UI）
    unkernel.tsx         # unkernel 桌面 / 终端（实验性）
    ai-chat-model.tsx    # 聊天模型配置（连接 / 模型列表 / 系统提示词 / 技能）
    legacy.tsx           # 旧版界面 iframe
    minions.tsx          # 探针节点
    brokers.tsx          # 中继节点列表
    broker-detail.tsx    # 中继节点详情（多 Tab）
    central.tsx          # 中心端（多 Tab）
    zip-archive.tsx      # 归档列表
    zip-archive-detail.tsx # 归档文件树 + 预览编辑
    reverse-proxies.tsx  # 反向代理
    oauth-config.tsx     # 身份验证（OAuth 配置）
    cmdb-config.tsx      # CMDB 配置
    certificate.tsx      # 证书（列表 + 新建/编辑 + 解析预览）
    cmdb-browse.tsx      # CMDB 数据浏览（部门树 + 资产表格）
    victoria-metrics.tsx # VictoriaMetrics 推送配置
    redis-config.tsx     # Redis 连接配置 + 选项卡（运行信息 / 数据浏览 / 命令行）
    hone-dashboard.tsx   # 蜜罐大屏 iframe
    risk-dashboard.tsx   # 风险大屏 iframe
    oas3.tsx             # 接口文档 iframe
    settings.tsx         # 主题、强调色、Monaco 字体
  providers/             # theme-provider（主题/强调色/字体上下文）
  lib/                   # http / theme / format / toast / fonts / utils / auth-session
                         # use-picture-in-picture（Document PiP）/ experimental-features（实验功能注册与开关）等基础设施
  index.css              # 全局样式 + 主题变量（唯一配色来源）
```

> 约定：新增业务功能放到 `features/<domain>/`，页面放 `pages/`，通用 UI 放 `components/ui/`。
> 所有分页列表优先复用 `DataPagination`，统一支持每页条数选择和页码输入跳转。卡片列表的条数选项用 12 的倍数，便于铺满响应式网格。

## 5. 路由与导航

路由定义在 `src/App.tsx`，除 `/login` 外均由 `RequireAuth` 保护；首页重定向到 `/legacy`。

| 路由                        | 页面                           | 说明                                                                                                                   |
|-----------------------------|--------------------------------|------------------------------------------------------------------------------------------------------------------------|
| `/login`                    | `pages/login.tsx`              | 默认账密 + TOTP，OAuth 配置可用时滑入扫码选项卡                                                                        |
| `/ai-chat`                  | `pages/ai-chat.tsx`            | AI 助手（实验功能）：AG-UI + A2UI，需在个人中心开启；路由守卫 + 懒加载                                                 |
| `/unkernel`                 | `pages/unkernel.tsx`           | unkernel（实验功能）：壁纸桌面 + 底部全宽任务栏；路由守卫 + 懒加载                                                      |
| `/legacy`                   | `pages/legacy.tsx`             | 旧版 `/` iframe，暗色下整体反色；`?path=` 可指定 iframe 初始地址                                                       |
| `/minions`                  | `pages/minions.tsx`            | 左侧 CMDB 部门树 + 右侧探针节点卡片（`department` 过滤）+ 分页 + 逻辑删除；点击卡片在卡片内展开「老 UI / 开发 UI」选择 |
| `/minions/:id`              | `pages/minion-detail.tsx`      | 探针节点详情（开发 UI）：基本信息 / 连接历史 / 活跃子流（在线才可点）；老 UI 仍走 `/legacy?path=/#/node/{id}`          |
| `/brokers`                  | `pages/brokers.tsx`            | 中继节点行卡片：左侧信息，右侧最近 6 小时 CPU/内存/网络指标（一次拉全量，无分页）                                      |
| `/brokers/:slug`            | `pages/broker-detail.tsx`      | 中继节点详情（多 Tab）                                                                                                 |
| `/central`                  | `pages/central.tsx`            | 中心端（多 Tab）                                                                                                       |
| `/zip-archives`             | `pages/zip-archive.tsx`        | 归档卡片 + 分页                                                                                                        |
| `/zip-archives/:name`       | `pages/zip-archive-detail.tsx` | 文件树 + Monaco 预览编辑                                                                                               |
| `/reverse-proxies`          | `pages/reverse-proxies.tsx`    | 反向代理表格 CRUD                                                                                                      |
| `/configs/oauth`            | `pages/oauth-config.tsx`       | 身份验证（OAuth 登录配置）                                                                                             |
| `/configs/ai-chat-model`    | `pages/ai-chat-model.tsx`      | 聊天模型配置：服务地址、API Key、可用模型、系统提示词、SKILL 技能                                                      |
| `/configs/cmdb`             | `pages/cmdb-config.tsx`        | CMDB 配置：默认「数据浏览」选项卡（内嵌 `CMDMBrowsePage embedded`），可切到「配置」                                    |
| `/configs/certificate`      | `pages/certificate.tsx`        | TLS 证书列表 + 新建/编辑 + 解析预览                                                                                    |
| `/configs/cmdb/browse`      | `pages/cmdb-browse.tsx`        | CMDB 数据浏览（左侧部门树 + 右侧资产分页表格）                                                                         |
| `/configs/victoria-metrics` | `pages/victoria-metrics.tsx`   | VictoriaMetrics 推送配置                                                                                               |
| `/configs/redis`            | `pages/redis-config.tsx`       | Redis 配置 + 选项卡（运行信息 / 数据浏览 / 命令行）                                                                    |
| `/ssoc`                     | `pages/risk-dashboard.tsx`     | 风险大屏 iframe（overlay）                                                                                             |
| `/hone`                     | `pages/hone-dashboard.tsx`     | 蜜罐大屏 iframe（overlay）                                                                                             |
| `/oas3`                     | `pages/oas3.tsx`               | 接口文档 iframe                                                                                                        |
| `/settings`                 | `pages/settings.tsx`           | 主题 / 强调色 / 字体                                                                                                   |

Sidebar 导航项定义在 `components/layout/app-layout.tsx`：旧版界面、探针节点、中继节点、中心端、
虚拟文件、反向代理、配置管理（可折叠：身份验证 / TLS 证书 / 聊天模型）、数据源（可折叠：CMDB / Redis / VictoriaMetrics）、
扩展页面（可折叠：风险大屏 / 蜜罐大屏 / 接口文档）；底部为用户菜单：触发按钮显示头像 + 昵称 + `公司 · 用户名`
，点开后只有「个人中心」和「退出登录」两项
（不再重复展示用户信息，也取消了右上角关闭按钮）。 **实验功能统一走「个人中心 → 实验功能」开关**（
`src/lib/experimental-features.ts`）：
所有实验功能对所有环境、所有用户**默认关闭**，开启状态存 `localStorage` 的
`devui.experimental.<id>`（值 `1` / `0`）。开启后不会单独出现在一级导航，而是统一收纳到 Sidebar
末尾的「实验功能」折叠分组下；没有开启任何实验功能时该分组不显示。`/ai-chat` 路由有守卫，
未开启时访问会重定向到 `/settings`（个人中心）。新增实验功能时在 `EXPERIMENTAL_FEATURES`
注册 `id / name / href / icon` 即可，无需改 Sidebar；模块标题后的信息按钮统一提示
「开发中 / 未完整测试 / 可能存在 BUG」。
顶栏 Logo 右侧为通知铃铛（未读徽标 + 通知面板，数据来自 SSE 事件历史；面板内可关闭「订阅通知」，关闭后显示静音铃铛）。
导航项可配置 `external`，hover 时显示「新标签打开」按钮。

## 6. 网络请求规范（重要）

- API BASE 固定为 **`/api/v3`**（`src/lib/http.ts` 的 `API_BASE`）；旧版接口 BASE 为 **`/api/v1`**（`LEGACY_API_BASE`）。
- 认证 token 从 `localStorage` 的 `key = "token"` 读取。
- `/login` 的账密流程使用旧版 `/api/v1`：`POST /auth/valid` 校验账号密码，未绑定 OTP 时调用 `POST /auth/totp` 并显示二维码，最后用
  `POST /auth/submit` 完成登录。页面默认按「未配置 OAuth」渲染：只显示一条占满宽度的「账密登录」，
  同时请求 `GET /api/v3/oauth/provider?origin=...`（返回 `name` / `client_id` / `redirect_uri` /
  `authorization_endpoint`）；请求成功后扫码选项卡滑入，标题取配置的 `name`（为空回退「扫码登录」），并默认选中扫码登录。
  切换扫码后二维码区域显示同尺寸 loading 占位，iframe 加载时再叠加 loading 层。出错、返回 null 或字段为空表示未开启扫码登录：
  页面保持账密模式，不显示扫码选项卡。扫码成功后调用
  `POST /api/v3/oauth/dong`（提交 `code` + `redirect_uri`）完成登录；二维码下方提供授权链接（文字取 `name`，为空回退
  「咚咚统一登录认证」），地址为
  `authorization_endpoint?client_id=...&redirect_uri=...`，用于无法扫码时走整页 OAuth 登录。登录响应体
  （`POST /auth/submit` 与 `POST /oauth/dong` 一致）为
  `{ id, company, username, nickname, token, avatar_url }`：`id` 是 MongoDB ObjectID 的 24 位十六进制字符串；
  `company` 取值为 `group / security / ttfund / futures / dcfund`，由 `lib/auth-session.ts` 的 `companyLabel()`
  转成中文。返回 session token 写入 `localStorage.token`，其余字段写入 `localStorage.auth-profile`
  并显示在 Sidebar 用户区（`avatar_url` 作为头像，加载失败回退到 `UserRound` 图标）。业务路由由 `RequireAuth`
  保护，统一请求收到 401 会清除 token/资料并跳转登录页。
- 普通请求：token 自动写入 `Authorization` Header， **无 `Bearer` Scheme**（这一行为在 `http.ts` 中已处理好，业务代码用
  `http.get/post/put/delete` 即可，无需手动加）。旧版接口用 `legacyHttp`（同样自动携带 token）。
- **query 数组参数**：`buildUrl` 支持数组值，以同名参数重复传递（如 `ci_type=server&ci_type=vserver`），
  对应后端 `query:"ci_type"` 的切片绑定。
- **GET 下载类接口**：token 通过 **query 参数 `authorization`** 传递，交给浏览器直接下载。
    - 使用 `buildAuthUrl(path, query)` 生成带认证的完整 URL，配合 `<a href>` 直接下载（不要用 blob 方式下载 GET 下载接口）。
    - 已有封装：`zipArchiveApi.downloadUrl(name)`、`zipFileApi.contentUrl(name, fullName)`、
      `davDownloadUrl(endpoint, path)`。
- 文件内容预览（blob 读取）用 `download(path, query)` —— 它走 Header 认证 + `response.blob()`。
- 上传 multipart：`http.post(path, formData)`（`http.ts` 已自动识别 `FormData`，不强制 JSON；`File` 上传用 `FormData` 的
  `form.set(...)`）。
- **接口调试面板**使用 `rawRequest(path, init)`：返回 `{ status, body, contentType, headers, imageUrl }`，
  图片响应自动转 `blob:` URL；`rawRequest` 固定走 v3 Base。
- **WebSocket**：token 通过 query `authorization` 传递，例如
  `${ws|wss}://${host}/api/v3/system/pty?authorization=${token}`；消息格式为
  `{ type: "stdin" | "resize" | "ping", data }` 发送，`{ type: "stdout" | "error", data }` 接收。
- **WebDAV**：`features/broker/webdav.ts` 用 `webdav` 客户端，`remoteBasePath = "/api/v3/webdav"`，
  Header 携带 `Authorization: token`；目录列表、下载 URL、面包屑拆分统一走该文件。
- **SSE 事件流**：登录后由 `AppLayout` 通过 `features/server-events/` 统一订阅 `GET /api/v3/sse/event`
  （`fetch` + `ReadableStream`，Header 需带 `Accept: text/event-stream`、`Cache-Control: no-cache`、`Authorization: token`），
  断线按 1s → 30s 指数退避重连。事件结构为 `{ event, data }`，当前有
  `broker.online` / `broker.offline` / `broker.conflict`（
  `data: { slug, name, inet, version, text?, connected_at?, disconnected_at? }`）。事件提示使用
  `features/server-events/event-notifier.tsx` 的独立通知栈
  （右上角、状态色卡片、6s 自动关闭、hover 暂停、同 key 覆盖、最多 3 条），与 sonner 的普通 toast 区分；
  页面可用 `useServerEvent(事件名或数组, handler)` 自行响应。
- **事件展示定制**：`features/server-events/event-renderers.tsx` 是事件渲染注册表，每个事件返回
  `{ tone, icon, title, content, action?, href?, key?, duration? }`（`tone` 为
  `success | warning | danger | info | neutral`，
  `content` / `action` 可放任意 JSX；`href` 会渲染「查看」跳转；`key` 相同的通知会互相覆盖；`duration` 可单独调整停留时长）。
  新增事件时先在 `client.ts` 的 `ServerEventMap` 补充字段类型，再在 `eventRenderers` 注册渲染函数；
  未注册的事件会以 `info` 风格兜底显示事件名与原始 JSON。
  中继节点事件的标题格式为 `[中继节点] {name} 上线了 / 下线了 / 连接冲突`；
  `href` 指向 `/brokers/{slug}`，弹出通知与铃铛面板均可一键跳转详情。
  离线事件会展示后端计算的在线时长（`connected_at` → `disconnected_at`）；`broker.conflict` 使用红色告警样式，
  额外展示 `text` 中的冲突原因，停留 8 秒。
- **事件历史**：所有事件同时写入 `localStorage` 的 `event-history:<用户ID>`（`features/server-events/history.ts`，
  最新在前、最多 200 条、含 `read` 状态、超出配额时自动减半重试）。Sidebar 顶栏 Logo 右侧的铃铛
  （`features/server-events/notification-center.tsx`）显示未读数；面板支持「全部已读」、逐条标记已读/未读与单条删除，
  清空发生在退出登录时。
- **事件订阅开关**：面板底部「订阅通知」开关，状态持久化在 `localStorage` 的 `event-subscription:<用户ID>`
  （`features/server-events/preferences.ts`）；关闭后 `useServerEvents` 直接 `stopServerEvents()`，
  不再建立/重连 SSE，铃铛图标切换为静音的 `BellOff`，历史记录仍可查看与标记。
  两个存储键都通过 `features/server-events/scope.ts` 按 `auth-profile.id` 隔离，同一浏览器切换账号不会串数据；
  旧版无后缀的 `event-history` / `event-subscription` 键在模块加载时清除，`auth-profile` 变化也会让缓存失效。

### 后端错误约定

后端错误遵循 RFC7807 `problem+json`，`http.ts` 统一解析为 `ApiError`（含 `status`/`detail`/`kind`）；网络连接失败与请求取消也分别归类为
`network` / `aborted`。业务层捕获后用
`toast.error(err.message)` 提示即可。所有 toast 从 `@/lib/toast` 导入，统一由 `AppToaster` 渲染。

## 7. 后端接口对照（appv3）

Base：`/api/v3`，旧版接口为 `/api/v1`。后端路由以 `ssoc-manager/appv3/restapi/*.go` 为准。

### 归档与文件

| 方法   | 路径                    | 用途                                                                        | 前端封装                            |
|--------|-------------------------|-----------------------------------------------------------------------------|-------------------------------------|
| GET    | `/zip-archives`         | 归档分页列表（`page/size/q`）                                               | `zipArchiveApi.page`                |
| POST   | `/zip-archive`          | 手动创建空归档                                                              | `zipArchiveApi.create`              |
| PUT    | `/zip-archive`          | 更新归档（`{id,...}`）                                                      | `zipArchiveApi.update`              |
| GET    | `/zip-archive/info`     | 归档详情（`name`）                                                          | `zipArchiveApi.info`                |
| GET    | `/zip-archive/download` | 下载整个虚拟 zip（`name`）                                                  | `zipArchiveApi.downloadUrl`         |
| GET    | `/zip-file/readdir`     | 归档内文件列表（`name`）                                                    | `zipFileApi.list`                   |
| GET    | `/zip-file/content`     | 下载/预览单文件内容（`name`+`full_name`）                                   | `zipFileApi.content` / `contentUrl` |
| POST   | `/zip-file/content`     | 全量更新文件内容（multipart：`name`,`full_name`,`file`）                    | `zipFileApi.update` / `create`      |
| POST   | `/zip-file/unzip`       | 上传 zip 摄入（multipart：`name`,`description`,`method`,`password`,`file`） | `zipFileApi.unzip`                  |
| POST   | `/zip-file/mkdir`       | 创建目录（`name`,`full_name`）                                              | `zipFileApi.mkdir`                  |
| DELETE | `/zip-file/content`     | 删除文件/目录（`name`,`full_name`）                                         | `zipFileApi.remove`                 |

### 反向代理

| 方法   | 路径                 | 用途                       | 前端封装                 |
|--------|----------------------|----------------------------|--------------------------|
| GET    | `/reverse-proxies`   | 反向代理列表               | `reverseProxyApi.list`   |
| POST   | `/reverse-proxy`     | 新建反向代理               | `reverseProxyApi.create` |
| PUT    | `/reverse-proxy`     | 更新反向代理               | `reverseProxyApi.update` |
| DELETE | `/reverse-proxy`     | 删除反向代理（`location`） | `reverseProxyApi.remove` |
| ANY    | `/reverse/:location` | 中心端反向代理转发入口     | 前端只生成跳转地址       |

create/update 使用 JSON body，字段为 `location`、`name`、`upstream`、`header`、`manager`、`broker`。
Header 在表单中通过键值对编辑，提交为 JSON map。

### 中继节点

| 方法   | 路径                           | 用途                             | 前端封装                     |
|--------|--------------------------------|----------------------------------|------------------------------|
| GET    | `/brokers`                     | 中继节点列表（`{ records }`）    | `brokerApi.list`             |
| GET    | `/broker`                      | 详情（`slug`）                   | `brokerApi.info`             |
| POST   | `/broker`                      | 新增                             | `brokerApi.create`           |
| PUT    | `/broker`                      | 更新                             | `brokerApi.update`           |
| GET    | `/broker/connect-histories`    | 连接历史分页（`slug/page/size`） | `brokerApi.connectHistories` |
| GET    | `/broker/substreams`           | 活跃子流（`slug`）               | `brokerApi.substreams`       |
| DELETE | `/broker/stream`               | 结束主连接（`slug`）             | `brokerApi.closeStream`      |
| DELETE | `/broker/substream`            | 结束单个子流（`slug/id`）        | `brokerApi.killSubstream`    |
| ANY    | `/br/:slug`、`/br/:slug/*path` | 中继节点侧 API 代理              | 拼接路径直接请求             |

中继节点侧接口（经 `/br/{slug}` 代理到对端 `/api/v3`）：

| 方法            | 路径                                      | 前端封装                       |
|-----------------|-------------------------------------------|--------------------------------|
| GET             | `/itself/config`                          | `brokerApi.runningConfig`      |
| GET             | `/itself/buildinfo`                       | `brokerApi.buildInfo`          |
| GET             | `/itself/route/{managers,agents,exposes}` | `brokerApi.routes`             |
| GET/POST/DELETE | `/itself/exit`                            | `brokerApi.softExit*`          |
| GET             | `/itself/crontab/jobs`                    | `brokerApi.crontabJobs`        |
| DELETE          | `/itself/crontab/job`                     | `brokerApi.crontabRemove`      |
| GET             | `/system/pty`（WebSocket）                | `WebTerminal`                  |
| GET             | `/system/processes`                       | `systemProcessApi.list`        |
| GET             | `/system/process/connections`             | `systemProcessApi.connections` |
| GET             | `/system/process/openfiles`               | `systemProcessApi.openFiles`   |
| GET             | `/agent/substreams?id=`                   | `minionApi.substreams`         |
| DELETE          | `/agent/substream?id=&stream_id=`         | `minionApi.killSubstream`      |
| ANY             | `/webdav`、`/webdav/*`                    | `brokerDavEndpoint`            |

### 中心端

| 方法     | 路径                                   | 用途                                                                                                                                      | 前端封装                                           |
|----------|----------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------|----------------------------------------------------|
| GET      | `/itself/config/effect`                | 当前生效配置（含 boot 数据库信息）                                                                                                        | `centralApi.effectConfig` `brokerApi.effectConfig` |
| GET      | `/itself/config`                       | 已保存但可能未生效的最新配置                                                                                                              | `centralApi.latestConfig`                          |
| POST     | `/itself/config`                       | 修改/新增配置                                                                                                                             | `centralApi.updateConfig`                          |
| GET      | `/itself/buildinfo`                    | 编译信息                                                                                                                                  | `centralApi.buildInfo`                             |
| GET      | `/itself/version`                      | 版本号（**匿名**，返回 `{ data: "yy.MM.dd[+hash]" }`），登录页 footer 使用                                                                | `versionApi.get`                                   |
| GET      | `/itself/exit`                         | 定时退出截止时间                                                                                                                          | `centralApi.exitDeadline`                          |
| POST     | `/itself/exit`                         | 定时退出（`seconds`）                                                                                                                     | `centralApi.exit`                                  |
| DELETE   | `/itself/exit`                         | 取消退出                                                                                                                                  | `centralApi.exitCancel`                            |
| GET      | `/itself/crontab/jobs`                 | 定时任务列表                                                                                                                              | `centralApi.crontabJobs`                           |
| DELETE   | `/itself/crontab/job`                  | 删除定时任务（`id`）                                                                                                                      | `centralApi.crontabRemove`                         |
| GET      | `/itself/route/brokers`                | 中继节点侧接口列表                                                                                                                        | `centralApi.brokerRoutes`                          |
| GET      | `/itself/route/exposes`                | 用户侧接口列表                                                                                                                            | `centralApi.exposeRoutes`                          |
| GET      | `/victoria-metrics/api/v1/query`       | VictoriaMetrics 即时查询（反向代理到 `/vmp/*path`，后端路由为 `ANY /victoria-metrics/*path`）                                             | `instantQuery`                                     |
| GET      | `/victoria-metrics/api/v1/query_range` | VictoriaMetrics 区间查询                                                                                                                  | `rangeQuery`                                       |
| ANY      | `/webdav`、`/webdav/*`                 | 中心端文件管理（WebDAV）                                                                                                                  | `centralDavEndpoint`                               |
| GET      | `/system/pty`（WebSocket）             | 中心端虚拟终端                                                                                                                            | `WebTerminal`                                      |
| GET      | `/system/processes`                    | 系统进程列表                                                                                                                              | `systemProcessApi.list`                            |
| GET      | `/system/process/connections`          | 进程打开的连接（`pid`）                                                                                                                   | `systemProcessApi.connections`                     |
| GET      | `/system/process/openfiles`            | 进程关联的文件描述符（`pid`）                                                                                                             | `systemProcessApi.openFiles`                       |
| GET/POST | `/oauth/config`                        | OAuth 身份验证配置（`name,enabled,client_id,client_secret,authorization_endpoint,token_endpoint,userinfo_endpoint,redirect_uris,scopes`） | `oauthConfigApi.get/update`                        |
| GET      | `/oauth/provider`                      | 登录页 OAuth 提供商信息（`origin`，返回 `client_id` / `redirect_uri` / `authorization_endpoint`）                                         | `oauthProviderApi.get`                             |
| GET/POST | `/ai-chat-model`                       | 聊天模型配置（`{enabled,base_url,api_key,models,prompt}`），单例 upsert                                                                   | `aiChatModelApi.get/update`                        |
| GET      | `/ai-chat-model/models`                | 启用状态下返回允许使用的模型列表 `{ records: string[] }`                                                                                  | `aiChatModelApi.models`                            |
| POST     | `/ai-chat-model/models`                | body `{base_url,api_key}`，拉取上游模型列表（OpenAI `/models`，返回 `{ data: [{ id, ... }] }`）                                           | `aiChatModelApi.listModels`                        |
| GET      | `/ai-chat-skills`                      | SKILL 技能列表 `{ records: AIChatSkill[] }`                                                                                               | `aiChatSkillApi.list`                              |
| POST     | `/ai-chat-skill`                       | 新建技能（`{enabled,content}`，content 为带 YAML front matter 的 Markdown）                                                               | `aiChatSkillApi.create`                            |
| PUT      | `/ai-chat-skill`                       | 更新技能（`{id,enabled,content}`）                                                                                                        | `aiChatSkillApi.update`                            |
| DELETE   | `/ai-chat-skill`                       | 删除技能（query `id`）                                                                                                                    | `aiChatSkillApi.remove`                            |
| GET      | `/sse/event`                           | SSE 事件流订阅（`Accept: text/event-stream`）                                                                                             | `features/server-events/client.ts`                 |
| POST     | `/oauth/dong`                          | 扫码 code 登录（`code` + `redirect_uri`）                                                                                                 | `oauthApi.dong`                                    |
| GET/POST | `/cmdb-config`                         | CMDB 服务地址与访问凭证（`{enabled,endpoint,key,secret}`），单例 upsert                                                                   | `cmdbConfigApi.get/update`                         |
| GET      | `/cmdb/departments`                    | CMDB 部门树（`{records: CMDBNode[]}`，树形分层）                                                                                          | `cmdbApi.departments`                              |
| GET      | `/cmdb/assets`                         | CMDB 资产分页（`page/size/q/department/ci_type`，`ci_type` 可重复传多个）                                                                 | `cmdbApi.assets`                                   |
| GET/POST | `/victoria-metrics-config`             | VictoriaMetrics 推送配置（`{enabled,address,tenant,username,password,headers}`，`tenant` 为 `{account_id,project_id}` 或 `null`）         | `victoriaMetricsApi.get/update`                    |
| GET/POST | `/redis-config`                        | Redis 连接配置（`{enabled,addresses,username,password,cluster_mode,master_name,db}`，单例 upsert）                                        | `redisConfigApi.get/upsert`                        |
| GET      | `/redis/info`                          | 实时 `INFO`（`section` 可重复传多个），返回 `{ data: "<INFO 文本>" }`                                                                     | `redisConfigApi.info`                              |
| POST     | `/redis/do`                            | 执行任意 Redis 命令（body `{ args: string[], privilege: bool }`，1~20 个），返回 `{ data: <原样结果> }`                                   | `redisConfigApi.do`                                |
| GET      | `/redis-config/safe-commands`          | 安全命令白名单（大写命令名数组），用于命令行提交前的拦截                                                                                  | `redisConfigApi.safeCommands`                      |
| GET      | `/redis/keys`                          | SCAN 扫描 Key（`size/match/cursor`），返回 `{ keys: [{key,type,ttl,memory}], cursor }`                                                    | `redisConfigApi.keys`                              |
| GET      | `/redis/value`                         | Key 内容（`key/size/match/cursor`），返回 `{ key, type, data, cursor }`；`data` 结构随类型变化                                            | `redisConfigApi.value`                             |

### unkernel 桌面（实验性）

- 页面 `/unkernel`，实验功能 id `unkernel`（个人中心开启）。整页就是桌面，没有页面标题栏/选项卡：
  背景为固定紫色渐变壁纸（`linear-gradient(160deg, #432150, #1e1336 42%, #0a0912)`），
  底部是 Windows 式全宽任务栏（`h-10`、`bg-black/25` + `backdrop-blur-xl`、常显不自动隐藏）：
  左侧为启动项（终端 / 系统监控 / 内核日志 / 端口映射 / 运行）与已开窗口，右侧为 Debian 状态、vCPU、网络、时钟、设置与电源菜单；没有顶部菜单栏。
  启动前（`phase === "idle"`）不显示壁纸与任务栏，只显示配置面板。
- 单实例：只在点击「开机」时用 Web Locks（`navigator.locks.request("devui.unkernel.instance", { ifAvailable: true })`）
  做预检查，拿不到锁就 toast「另一个标签页正在运行 unkernel」并中止启动；锁在内核停止/退出或页面关闭时释放。
  页面刚打开不做检查（避免刷新时锁尚未释放导致误报）；无 Web Locks 的浏览器不限制。
- 窗口透明度：聚焦窗口 90%（`opacity: .9`），失焦 70%（`.7`）并带 160ms 过渡；wland 窗口由 `applyWindows` 给对应
  `.wland-window` 打 `data-focused`（`index.css` 中控制），终端 / 系统监控通过 `focused` prop 控制。焦点目标由
  `focusTarget`（`console | monitor | app`）统一维护。
- 启动前参数是 macOS 风格「设置」窗口（`launch-settings.tsx`）：左侧分节 机器 / 存储 / 网络，右侧滑块与开关，
  无标题栏与阴影，内容区固定 380px 高避免切换分节时尺寸跳变；底部右侧普通「开机」按钮（Power 图标 + 文字）。机器页：CPU 1/2/4 核（>1 需要页面跨源隔离，否则滑块禁用并回退 1）、
  内存 1/2/4 GB、JIT 开关；存储页：数据盘开关 + 磁盘 4–12 GiB 滑块（重启生效、只增不减）、站点存储用量条（`navigator.storage.estimate()`）、数据盘大小（`dataDiskInfo()`）与「重置数据盘」；网络页：网络开关 + WISP 地址输入
  （默认开，关闭时不创建 WISP 后端；地址立即写入 `devui.unkernel.wisp`，空值回退默认）。
  启动参数存 `devui.unkernel.launch`（`launch-options.ts`）。
- 依赖：`unkernel@0.3.0-261211-8c60aa6`（wasm Linux 内核）与 `wland@0.1.0-261208-e72f4c9`（Wayland 合成器，`wland/client`）；两者都需
  `optimizeDeps.exclude`，页面按路由懒加载。内核与合成器的 wasm（`unkernel.wasm`、`wland.wasm`）由 Vite 打进
  `assets/`，开发时由 dev server 从 `node_modules` 提供，均同源加载，不依赖外网。
- 桌面引导 Debian 13 镜像：**优先本地 `public/distros/debian.erofs`**（`npm run fetch:distro` 从
  `mirror.unkernel.dev` 下载，脚本会带 `Origin: http://localhost`（镜像有来源白名单），已 gitignore，
  构建时随 `public/` 复制到 `static/devui/distros/`）。
  启动前用 `HEAD` 校验（`content-length > 10 MiB` 且不是 `text/html`），本地缺失才回退到
  `https://mirror.unkernel.dev/github/pithings/unkernel/releases/download/<tag>/debian.erofs`。
  当前 unkernel 版本 `0.3.0-261211-8c60aa6`，镜像与 `REMOTE_DISTRO` 的 `<tag>` 需与该版本一致。
  两条路径都按 Range 分片读取（Vite dev 与 Go 静态服务均已确认返回 `206` + `Content-Range`）。
  `shm: true`，用 `createStreamLink(vm.vsock.listen(1023))` 把 wland 接到 guest 内的 `wlandr`。
- 终端：Dock 的「终端」**不是 guest 应用**，而是页面内 xterm 直接绑定 guest 串口控制台
  （`vm.onOutput` / `vm.write` / `vm.resize`，打开后把列宽同步给 hvc0），因此秒开（实测 ~50 ms）、
  不需要安装任何软件、也不需要网络；`ps` 里的 tty 是 `hvc0`，与 unkernel.dev 官网一致。
  **开机完成后自动打开终端**，并把本次启动流水作为其首次内容（`openConsole` 从 `bootLogRef` 取一次）；
  关闭后再次打开只发一个换行拿新提示符，不重复启动日志。终端不打印 ASCII banner，只保留 `[  OK  ] ...`
  启动流水；选中文字后 `Ctrl/Cmd + C` 复制，`Ctrl/Cmd + V` 粘贴（`attachCustomKeyEventHandler`，
  未选中时 `Ctrl + C` 仍发送中断信号）。
- 系统监控：Dock「系统监控」打开 `system-monitor.tsx` 窗口（不是 htop）。每 2 s 用 `vm.exec` 读 guest 的
  `/proc/stat`、`/proc/meminfo`、`/proc/net/dev`、`df -k`、`ps -eo`，并结合 `vm.stats()`（JIT/块设备/uptime）
  展示 CPU、内存、磁盘、网络、模拟器卡片与进程表；窗口可拖动、八向缩放。
  窗口支持标题栏拖动、八向拉伸（边/角，最小 320×200、受桌面边界限制）和双击标题栏最大化/还原；
  拉伸由 `ResizeObserver` 触发 xterm `fit()` 并调用 `vm.resize(cols, rows)`。
- 启动流水：`start()` 用 `checkSupport()` / `onProgress` 各阶段 / `vm.distro.size` / `dataDiskInfo()`
  记录真实耗时，终端打开时先打印 `[  OK  ] ...` 列表，启动浮层同步显示同一份
  `bootLog`。数字必须来自实际测量，不要写死。
- 内核日志：Dock「内核日志」打开 `kernel-log.tsx` 窗口，用 `vm.exec("sh", ["-c", "dmesg"])` 读 guest 内核环形缓冲区；
  默认每 3 秒自动刷新（可关闭），支持关键字过滤、行数统计、手动刷新，最多保留末尾 2000 行；
  `error/fail/panic/oops` 等红字、`warn` 黄字。窗口同样支持拖动、八向缩放、双击标题栏最大化与聚焦透明度。
- 端口映射：Dock「端口映射」打开 `port-map.tsx`，每 3 秒解析 guest 的 `/proc/net/tcp`、`/proc/net/tcp6`
  （`st === 0A`）列出监听端口，并通过 `/proc/<pid>/fd` 的 `socket:[inode]` 反查进程名（`ports.ts`）。
  打开映射后，页面注册 `/devui/unkernel-sw.js`（`public/`，scope `/devui/`）：
  - Service Worker 只为 `/devui/uk/<port>/*` 的请求服务，其余原样放行（前缀由 SW 自身 URL 推导，见 `unkernel-sw.js`）；
  - SW 只询问 URL 以 `/unkernel` 结尾的窗口客户端，多客户端并行询问，优先采用 `kernel: true`（内核在运行）页面的应答，无内核页面（`kernel: false`）只作为兜底（单个超时 10 秒），避免被映射页/其它标签拖到超时；
    拿到请求后页面用 `connectGuest(vm.vsock, port)` + `fetchOver()`（`port-bridge.ts`）连 guest 的 `127.0.0.1:<port>`，
    回传状态、头与 body；未映射端口由页面立即返回 403「端口未映射」；
  - 映射端口存 `devui.unkernel.mapped`，页面关闭或内核停机时返回 503；只支持 HTTP（无 WebSocket），
    且 Service Worker 需要 HTTPS 或 localhost（HTTP 页面会在窗口底部提示不可用）。
  - SW 自身的 400 / 503 / 502（端口无效、没有 unkernel 页面、页面 10 秒未应答）与页面回传的 `bridge` 错误
    （内核未运行、端口未映射、无法连接 guest）统一渲染为中文错误页（`errorPage()`：nginx 风格卡片、状态码 +
    中文标题 + 英文短语 + 请求信息，自动跟随明暗配色）；guest 正常返回的响应原样透传。
- 图形应用：需要真正的 Wayland/X11 程序时用 `wland <命令>`（Dock「运行命令」）；应用要先用 `apt-get install` 装进 guest。
  早期版本用 `foot` 作为终端，会每次启动触发 apt 安装（~25 s），已废弃。
- 窗口：**使用 wland 默认挂载与原生装饰**（不传 `mount`，`decorations` 用默认 `client`）——Wayland/X11 应用自己画
  标题栏、最小化/最大化/关闭，页面不再套第二层边框；wland 负责层叠、点击置顶与 Alt 拖动。Dock 末尾列出窗口列表。
  guest 应用内容由 wland 画布渲染，页面 chrome 全部使用项目主题变量。
- 焦点层级：GUI 应用获得焦点时（wland `onFocusChange`）桌面容器 `.uk-desktop` 提到 `z-index: 40`，
  应用层压在终端/监控之上；点击终端或监控会 `wl.input.blur()` 并把容器降回 `5`。底部任务栏固定 `z-40`。
  容器本身 `pointer-events: none`，由 wland 画布（`pointer-events: auto`）接收点击，避免透明层挡住下层窗口。
  终端与系统监控共用 `host-layer.ts` 的 `nextHostZ()`（10–30 循环）分配层级，点击窗口或任务栏窗口条都会重新取号置顶；
  wland 应用之间由 wland 自身在 pointerdown 时提升。Radix 弹窗/菜单固定 `z-50`，必须高于以上所有层级，否则会被窗口盖住。
- 持久化：`disks: [{ kind: "data", template: "bundled" }]` 挂载 IndexedDB 数据盘，guest 的 root overlay 存在
  `/data/distros/debian/`；手动 `apt install` 的图形应用与 `/data` 变更重启后保留。
  设置弹窗提供「清空持久数据盘」（先 `stop()` 再 `resetDataDisk()`）。
- 启动耗时（实测）：内核启动到就绪 ~0.5–1 s，终端窗口 ~50 ms；数据盘让第二次启动更快。
- 性能：`buffers.view()` 使用 `ShmFile.views()` 做零拷贝（`inPlace` 时），不要删除，否则每帧整块 `read()` 复制会明显卡顿。
  当前内联单 CPU（页面没有 COOP/COEP，无法 `cpus > 1` / 共享内存 / worker）；要接近官网性能需后端为 `/devui`
  返回 `Cross-Origin-Opener-Policy: same-origin` + `Cross-Origin-Embedder-Policy: require-corp`，再开多 CPU 与 worker。
- 网络：默认 `wispBackend` + `fetchRoutes`，**只有页面 hostname 是 `localhost` 时**才把 `deb.debian.org` 路由到
  `https://mirror.unkernel.dev/deb`（`aptRoutes()`）；其它 origin（127.0.0.1、局域网 IP、域名）直接走 WISP。
  原因：`mirror.unkernel.dev` 只放行 `Origin: http://localhost[:port]`（以及 `unkernel.dev`），其它 origin 一律
  `403 Origin not allowed`——APT 报的 `[IP: 198.51.100.1]` 就是 `fetchRoutes` 的占位路由 IP，不是真实地址。
  WISP 默认 `wss://anura.pro`（公共、无 Origin 校验），可在桌面设置里修改并存 `devui.unkernel.wisp`；状态靠一条探测 WebSocket 判定，
  任务栏网络图标悬浮显示最后一条 WISP 日志。
  官方 `wss://wisp.unkernel.dev:6680/` 只接受 `unkernel.dev` / `localhost` / `127.0.0.1`；WebMC 的
  `wss://webmc.xyz/api/wisp` 不是可用的 WISP 端点（升级后立即 1005 关闭）。
- DNS 模式（网络配置里可选，存 `devui.unkernel.launch` 的 `dns` / `doh`）：
  - `fakeip`（默认）：不给 `wispBackend` 传 `lookup`，域名由 WISP 服务器解析，guest 看到 `198.18.0.0/15` 占位地址；
  - `doh`：`createDohLookup(doh)`（`dns.ts`）用 JSON DoH 解析出真实 A 记录后交给 WISP 按地址连接。
    端点默认 `https://dns.alidns.com/resolve`（可用时优先），失败自动回退 doh.pub / dns.google / Cloudflare；
    国内网络下 Google / Cloudflare 通常不可达，所以默认用阿里 DNS。`deb.debian.org` 在 localhost 下仍先被
    `fetchRoutes` 拦截，其它 origin 走 WISP，均不受 DNS 模式影响。
- 浏览器需要 JSPI（Chrome / Edge 137+，Firefox 153+，Safari 27+）；未通过 `checkSupport()` 时终端选项卡会给出原因。

### 证书

| 方法   | 路径                 | 用途                                                  | 前端封装                |
|--------|----------------------|-------------------------------------------------------|-------------------------|
| GET    | `/certificates`      | 证书列表，`public_key` / `private_key` 被投影排除     | `certificateApi.list`   |
| POST   | `/certificate/parse` | 用 `{public_key, private_key}` 试解析，返回证书元数据 | `certificateApi.parse`  |
| POST   | `/certificate`       | 新建（`{public_key, private_key}`，服务端解析后入库） | `certificateApi.create` |
| PUT    | `/certificate`       | 更新（`{id, public_key, private_key}`）               | `certificateApi.update` |
| DELETE | `/certificate`       | 删除（query `id`，ObjectID 十六进制）                 | `certificateApi.remove` |

- 列表接口直接返回数组（不是 `{records}` 包装），字段为 `id / common_name / certificate_sha256 /
  public_key_sha256 / private_key_sha256 / dns_names / ip_addresses / email_addresses / uris / version /
  not_before / not_after / issuer / subject / signature_algorithm / created_at / updated_at`，
  其中 `issuer` / `subject` 是 `CertificatePKIXName`（`common_name / organization / organizational_unit /
  country / locality / province / street_address / postal_code / serial_number`，除 `serial_number` 外都是字符串数组）。
- 列表 **不含**公私钥，所以「编辑」需要重新粘贴证书与私钥，页面上已有说明文案。
- 私钥与证书均支持三种录入方式：直接粘贴、点击标题栏图标选择文件（`.pem/.crt/.cer/.key/.txt`）、拖拽文件到输入区；
  超过 512 KB、内容为空或读取失败都会 toast 提示。
- 后端 `restapi.Certificate` 已实现 `RegisterHTTP`，路由挂在 `ExposeV3`（`/api/v3/certificates` 等），
  前端可直接调用；`/certificate/download` 仍被注释，前端没有下载入口。
- 列表为卡片网格，到期徽标按剩余天数着色：>15 天绿色、0~15 天黄色、<0 天红色并只显示「已过期」。

### 探针节点

列表主数据源为 v3 `/minions`（`ssoc-manager/appv3/restapi/minion.go`），返回 `repository.Pages` 结构
`{ page, size, total, records }`，记录为 `dal/model.Minion`：

| 方法   | 路径                                        | 用途                                                                            | 前端封装                     |
|--------|---------------------------------------------|---------------------------------------------------------------------------------|------------------------------|
| GET    | `/api/v3/minions`                           | 分页（`page/size/q/department`），`department` 同时匹配本部门与子部门           | `minionApi.pageNodes`        |
| GET    | `/api/v1/minions`                           | 旧版分页（`current/size/keyword`，可选 `filters` JSON），已不被页面使用         | `minionApi.page`             |
| GET    | `/api/v1/minion`                            | 详情（`id`），含 `broker_slug`；详情页唯一数据源，v3 暂无详情接口               | `minionApi.detail`           |
| DELETE | `/api/v1/minion`                            | 逻辑删除（`filters` JSON），v3 暂无删除接口，页面仍走旧接口                     | `minionApi.logicalDelete`    |
| GET    | `/api/v3/agent/connect-histories`           | 探针连接历史分页（`id` + `page/size`），按 `disconnected_at` 倒序               | `minionApi.connectHistories` |
| GET    | `/api/v3/br/{slug}/api/v3/agent/substreams` | 探针活跃子流（真实路由 `GET /api/v3/agent/substreams?id=`，经中继节点内部代理） | `minionApi.substreams`       |
| DELETE | `/api/v3/br/{slug}/api/v3/agent/substream`  | 结束探针子流（真实路由 `DELETE /api/v3/agent/substream?id=&stream_id=`）        | `minionApi.killSubstream`    |

- v3 后端目前 **未使用** `q` 参数（`service/minion.go` 只处理 `department`），搜索框会把值传给后端但暂无过滤效果。
- v3 记录 **不含** `tags` / `cpu_core` / `mem_total` / `mem_free`（这些来自旧版视图与 `sys_info` 表），
  卡片因此只展示 `machine_id / edition / goos / broker_name / org_path / idc / comment / heartbeat_at`。
- 详情页 `/minions/:id` 当前三个选项卡，标题栏与「基本信息」共用一次 `minionApi.detail`（旧版 `/api/v1/minion`，含
  `broker_slug`）：
    - **基本信息**（`features/minion/basic-info.tsx`）：节点 / 系统 / 资源 / 归属信息 + 标签、人工备注、节点描述；
      字段按 `param.MinionDetail` 全量渲染，内存类字段用 `formatBytes`，`boot_at` 是 Unix 秒，需 ×1000 转时间。
    - **连接历史**（`features/minion/connect-history.tsx`）：表格固定 12 列（中继节点〔名称+slug，如「本地开发（local-dev）」〕 /
      版本 / 隧道类型 / 子流数 / 出口 IP / 本地地址 / 远端地址 / 接收 / 发送 / 连接时间 / 断开时间 / 连接时长），
      行点击弹出详情对话框（连接信息 / 运行信息 / 隧道信息），样式与 `features/broker/history.tsx` 保持一致，默认每页 24 条。
    - **活跃子流**（`features/minion/substreams.tsx`）：仅在线节点可点（离线置灰并 toast 提示，同中继节点详情的 `onlineOnly`
      规则）。
      探针侧接口没有独立路由，需经中心端内部代理 `/api/v3/br/{slug}/api/v3/agent/*` 转发到节点所在中继节点，
      slug 直接取「基本信息」的 `broker_slug`（不再反查 `/brokers`）。
      表格与结束子流交互复用 `features/broker/substreams.tsx` 的 `SubstreamsPanel`，只是 `load/kill` 换成探针实现。

### 登录（旧版 `/api/v1`）

| 方法   | 路径           | 用途              | 前端封装                 |
|--------|----------------|-------------------|--------------------------|
| POST   | `/auth/valid`  | 校验账号密码      | `legacyAuthApi.validate` |
| POST   | `/auth/totp`   | 获取绑定二维码    | `legacyAuthApi.totp`     |
| POST   | `/auth/submit` | 提交 OTP 完成登录 | `legacyAuthApi.submit`   |
| DELETE | `/logout`      | 退出登录          | `legacyAuthApi.logout`   |

### AI 助手（AG-UI + A2UI，实验性）

`POST /api/v3/sse/ai-chat/run`（后端 `ssoc-manager/appv3/restapi/ai_chat.go`），前端封装
`features/ai-chat/api.ts`，`/devui/ai-chat` 页面直接使用该接口。协议采用 **AG-UI 1.0 传输 + A2UI 1.0 声明式 UI**：

系统提示词按「强制 A2UI 规则 → 可用组件目录清单 → 管理员配置」拼接，组件 Schema 由模型按需查询。
系统提示词负责判断用户处境（问候 / 条件不足 / 条件充分 / 部分数据 / 无数据）、可视化与交互原则、catalog 隔离；
具体组件属性、表单绑定和可复制模板在 `resources/skills/a2ui-canvas/SKILL.md`。前端仅渲染 A2UI 画布；
当前后端不会将纯文本回复转换为画布。
每张 Surface 绑定官方 Basic 或 CopilotKit Playground 子集中的一个目录，两者共用同一个工具和事件契约。
一轮可以提交多个 Surface：Playground 负责图表与表格，Basic 负责表单、按钮和文字。

- 请求头：`Accept: text/event-stream`、`Cache-Control: no-cache`、`Content-Type: application/json`，token 放 `Authorization`
  （无 Scheme）。
- 请求体是 AG-UI 标准 `RunAgentInput`（前端每次发送**完整对话历史**，`threadId` 即会话 ID）：

  ```json
  {
    "protocolVersion": "1.0",
    "threadId": "会话 UUID",
    "runId": "本次运行 UUID",
    "model": "deepseek-chat",
    "messages": [
      { "id": "...", "role": "user", "content": "统计探针在线/离线分布，用饼图展示" }
    ],
    "tools": [],
    "context": [],
    "state": {},
    "forwardedProps": {}
  }
  ```

- 响应为 **data-only SSE**（每帧 `data: {JSON}\n\n`，事件通过 JSON 的 `type` 区分）：

  | AG-UI 事件          | 关键字段                                             | 说明                                   |
  |---------------------|------------------------------------------------------|----------------------------------------|
  | `RUN_STARTED`       | `threadId` / `runId`                                 | 运行开始                               |
  | `ACTIVITY_SNAPSHOT` | `messageId` / `activityType` / `content` / `replace` | A2UI 载体                              |
  | `ACTIVITY_DELTA`    | `messageId` / `activityType` / `patch`               | 同一 run 内对已有 Surface 逐批追加操作 |
  | `RUN_FINISHED`      | `threadId` / `runId`                                 | 运行结束                               |
  | `RUN_ERROR`         | `message` / `code?`                                  | 运行错误                               |

- 后端发送 `RUN_STARTED`，正常结束时发送 `RUN_FINISHED`；失败时仍可能直接断流。没有终止事件而流结束时，若已收到画布，
  前端保留画布及其摘要，并提示「服务端未确认本轮已完成」；若没收到画布，则提示没有画布或服务端错误详情。
  前端将 `REASONING_MESSAGE_START` / `REASONING_MESSAGE_CONTENT` / `REASONING_MESSAGE_END` 渲染为折叠式思考区，
  不把思考内容写入对话历史，也不渲染普通助手文本。若收到 `CHAT_ERROR_SURFACE` 且已有画布，前端不重复显示错误提示。

- **A2UI 的官方 AG-UI 绑定**：`ACTIVITY_SNAPSHOT` + `activityType: "a2ui-surface"`，
  操作列表放在 `content.a2ui_operations`，`replace: true`。一条 snapshot 可以带多条 A2UI 消息。
  后端 Go 库（`github.com/tmc/a2ui`）输出的 `version` 是 `v1.0`，前端在进入
  `MessageProcessor` 前统一归一化为规范要求的 `1.0`；组件树里的动态绑定是 v0.9 风格的
  `{"path": "/x"}`，前端会归一化为 `{"@path": "/x"}`（`ChildTemplate` 的 `path` 与
  `updateDataModel.path` 不受影响），否则 List 模板内的相对绑定会退化成对象而不是字段值。
  同理，Go 库的 `FormatString` / `FormatDate` / `FormatNumber` 输出的是
  `{"call": "formatString", "args": {...}}`，前端归一化为 v1.0 的 `{"@call": ...}`；
  不转换会渲染成 `[object Object]`（已用官方 Weather 示例验证）。
  组件缺少 `id: "root"` 时，若整批组件里恰好只有一个未被任何 `child` / `children`
  引用的 `Card`，前端会把它的 id 改名为 `root` 再渲染（兼容 `system_network_interfaces`
  等 payload）；后端仍应直接输出 `root`。
  如果表单必填校验 `{"condition":{"call":"required"}}` 缺少 v1.0 `required` 函数必需的 `args.value`，
  会导致整批组件校验失败——surface 已创建但没有
  任何组件，画布表现为空白。前端 `normalizeMessage` 会按组件自身的 `value` 绑定补上
  `args.value`（组件没有 `value` 时丢弃该条校验），以兼容后端缺陷。
  与官方基本目录兼容：`Card / Column / Row / Text` 加上模板子节点（`children: {path, componentId}`）、
  `formatString` / `formatDate` 可以渲染官方天气卡片；但业务链路没有天气数据源与对应工具，
  模型无法自行产出这类画布，需要后端补充数据工具。
  每个 run 首次发送 Surface 或显式重建时使用 `ACTIVITY_SNAPSHOT`。快照是旧操作序列的追加时保留渲染器，
  否则重建并重放快照。
  后续更新和删除使用 `ACTIVITY_DELTA`，向 `/a2ui_operations/-` 追加操作，保留同一渲染器与未变更组件状态：

  ```json
  {
    "type": "ACTIVITY_SNAPSHOT",
    "messageId": "a2ui-surface-call_1",
    "activityType": "a2ui-surface",
    "replace": true,
    "content": {
      "a2ui_operations": [
        { "version": "1.0", "createSurface": { "surfaceId": "chart-call_1", "catalogId": "https://copilotkit.ai/a2ui/catalogs/playground/v1" } },
        { "version": "1.0", "updateComponents": { "surfaceId": "chart-call_1", "components": [{ "id": "root", "component": "PieChart", "data": [{ "label": "在线", "value": 12 }, { "label": "离线", "value": 3 }] }] } }
      ]
    }
  }
  ```

- **A2UI 目录**：官方 Basic 定义由 SDK 提供；Playground 注册 `Column`、`Grid`、`Section` 布局组件，
  `Heading`、`Stat`、`Progress`、`LineChart`、`BarChart`、`PieChart` 和 `Table`。同一个 Playground
  Surface 可组合多个互补视图；布局由 `Column` / `Grid` / `Section` 组成，不能把 Basic 组件混入。
  后端契约是 `agentic/a2uix/a2uixschema/copilotkit-subset-catalog.json`，
  前端实现是 `features/ai-chat/playground-catalog.tsx`，只接受已实现的字面量属性和 `ChildList` 子组件引用；`Table` 使用静态
  `columns` / `rows`，不支持动态绑定或子组件单元格。
  新建 Surface 应显式填写所属目录 ID；Playground 布局与展示组件可在一个 Surface 内组合，Basic 组件需另建 Surface。
- **UI 工具与组件**：`get_a2ui_components_schema` 供模型按需查组件定义；`agentic/a2uix/a2uixadk` 的
  `send_a2ui_json_to_client` 解析 A2UI v1.0 消息，按 Surface 聚合后通过 AG-UI 推送。
  当前发送工具尚未按 catalog 校验组件属性。
  Basic 组件可通过 `updateComponents`、`updateDataModel` 与动态绑定渲染。
  `Icon` 在 `features/ai-chat/catalog.tsx` 中被替换为 lucide 实现（info / check / warning /
  error / close / delete 等），避免依赖 Material Icons 字体，并按项目状态色着色。
- **表单 / 确认动作**：A2UI 基础组件 `Button` 的 `action.event` 会回调前端，前端收到
  `ActionPayload` 后新开一轮运行，把 `A2UI user action:\n<JSON>` 作为用户消息发送
  （`name: "a2ui_action_context"`），并在对话中显示「已提交表单 / 已确认操作 / 已取消操作」。
  当前接口 `ai_chat.go` 没有专门解析
  `a2ui_action_context`，提交动作会作为普通 user 文本交给模型。
- **空状态**：不再有后端写死的 `/a2ui-demo` 演示命令；「生成示例仪表盘」按钮与四张建议卡片
  都只发送一条自然语言描述，由模型用 A2UI 画布回答（与 playground 的「Try one」一致）。
- **同会话跨轮更新**：按 `messageId` 定位原 UI block；已有 Surface 在原位置更新或删除，新 Surface 放进本轮。
  本轮逐项列出更新或移除的历史内容；点击仍在对话中的更新项，会滚动定位并高亮原位置，已移除项只显示文字。
  图表旁的「询问这张图」将实际 `surfaceId` 加入下一条用户消息；
  不改变用户可见文本。成功轮次将本轮操作的摘要作为后续对话历史发送。刷新页面或新建会话不恢复旧 Surface。
- **滚动**：对话区是页面内唯一的滚动容器（`min-h-0 flex-1 overflow-y-auto`），页面根与
  `AppLayout` 的 `<main>` 都保留 `min-h-0`，避免 flex 子项按内容撑高、导致滚不到底。
  新增内容时若用户仍在底部（距底部 < 80px）自动贴底，向上翻阅历史时不打断；A2UI surface 与
  Markdown 的异步增高由 `ResizeObserver` 兜底补滚，容器设 `overflow-anchor: none` 防止锚定回跳。
- 前端渲染：`fetch` + `ReadableStream` 解析 SSE，支持「停止生成」（`AbortController`）。聊天列表、会话和滚动仍由 React Web 管理；
  所有 A2UI Surface 均由 `@a2ui/react` 的 `A2uiSurface` 与 `MessageProcessor` 渲染；Basic 与 Playground 目录通过各自的
  React Catalog 实现，按钮动作直接回调现有聊天请求。
- **模型选择**：页面进入时调用 `GET /ai-chat-model/models` 获取允许使用的模型（仅配置启用时返回），
  输入框内左下角的下拉可切换（与主流聊天客户端一致，顶栏不再放模型选择）；选择结果存
  `localStorage` 的 `devui.ai-chat.model`，刷新后保留。
  后端 `AIChatRunAgentInput.model` 为必填，前端始终随请求体顶层 `model` 发送；模型列表为空时
  发送按钮禁用，并在输入框左下角提供「配置模型」入口跳转 `/configs/ai-chat-model`。
  A2UI 画布字体为 Roboto Flex（`@fontsource-variable/roboto-flex`），控件外观与系统全局保持一致：
  使用实色背景、中性边框、`--radius` 圆角，不使用玻璃渐变、胶囊按钮或悬浮阴影；按钮、输入框、
  选项与卡片尺寸统一紧凑，primary 按钮使用纯主题色，输入框聚焦沿用主题 ring。
  `themeStyle` 中的主题 token（卡片/按钮/输入框圆角与尺寸、caption/链接/错误色）映射到项目 CSS 变量，
  明暗切换自动生效。图表数据序列仍使用区分度较高的多色调色板。
- **A2UI 观感细节**（全部在 `index.css` 的 `.a2ui-surface` / `.a2ui-alerts` / `.a2ui-detail` 段落，不改后端组件）：
    - `caption` 变体原生渲染为 `<em>`，已统一去斜体；卡片首个 Text 作为标题（17px/600）；
      h1~h5 有独立字号/字重，正文段间距 0.35em，caption 12px/灰。
    - `render_alerts` 生成的列表按「同一 `createSurface` 内同时出现 `Icon` 与 `List`」识别，
      渲染器给该块追加 `a2ui-alerts` 类：图标为 28px 状态色圆底、标题（13.5px/600）与时间同排
      （时间右对齐、等宽数字）、描述另起一行，条目间 1px 分隔线且 hover 有底色，摘要上方带分隔线。
    - `render_detail` 按「卡片列下存在嵌套 Column，且该 Column 直接包含 Row」识别，追加
      `a2ui-detail` 类：标签固定 7rem（11px/600、字距 0.05em、灰色）、值 13px，行内 7px 上下内边距 +
      hover 底色 + 行间 1px 分隔线，分组间 Divider 间距 0.375rem。
    - `render_table`（卡片列里同时有表头 Row 与 List）用结构选择器做紧凑表格：表头 11px/600 灰色
      带字距、正文 12px/1.45、表头与行内左右 10px、行间 1px 分隔线、斑马纹与 hover 底色、
      单元格最多两行（`-webkit-line-clamp: 2`）、卡片内边距 1rem/1.125rem；单元格统一
      `flex: 1 1 0` 等宽（后端不一定给 `weight`，如 `system_network_interfaces`），保证表头与数据列对齐。
    - `Tabs` 为下划线选项卡（底部 1px 分隔线 + 激活项 2px `--primary` 下划线），不再用分段胶囊。
    - `Chart` 视觉（`chart-view.tsx` + `index.css` 的 `.a2ui-chart-*` / `.a2ui-metric`）：
      紫/青配色（`#8b5cf6 / #06b6d4 / #10b981 / #f59e0b / #ec4899 / #3b82f6`）；折线为平滑曲线 +
      轻投影，单序列带渐变面积；柱状图顶部圆角 + 渐变 + hover 分组底色；Y 轴用 `niceBounds()`
      按数据区间取整（不从 0 开始，避免曲线挤在顶部），柱状图仍从 0 起；网格为 3/6 虚线，
      悬浮提示为实色方角卡片；`metric_card` 使用主题纯色数字；饼图居中显示总计，图例去掉进度条。
    - A2UI 卡片与统计指标使用系统卡片背景与中性边框，保持明暗主题下的清晰层级。
- **CopilotKit 评估结论（2026-11-20，已放弃）**：`@copilotkit/react-core@1.85` 的 `standardUI`
  确实包含 Card/Chart/Table/Tabs/表单等 shadcn 风格组件，观感更接近官方 playground；但
  `selfManagedAgents`（前端直连自建 AG-UI Agent）属于 **Enterprise Intelligence 付费层**，
  生产需要 `publicLicenseKey`。本地用 mock AG-UI 流做冒烟测试时，assistant 文本里的
  ` ```a2ui ` fence 被解析但 surface 未渲染（普通 Markdown 正常）。因此已回滚到
  `@a2ui/react` + 本文件描述的主题层，`pages/ai-chat.tsx` 与 `ai.go` 也恢复为自定义 A2UI
  工具链路；不要再次引入 CopilotKit 于该页面。

### 关键字段

- `ZipArchive`：`id / name / description / method / password / version / created_at / updated_at`
- `method`：加密方式（ **整数**）：0-不加密，1-ZipCrypto，2-AES-128，3-AES-192，4-AES-256。`methodLabel(method)` 转显示文案。
- `ZipFile`：
  `id / archive_id / grid_id / directory / file_name / full_name / file_size / mime_type / is_directory / version / created_at / updated_at`
- `Broker`：
  `id / slug / name / exposes / config / status / tunnel_stat / execute_stat / active_streams / heartbeat_at / disconnect_at / created_at / updated_at`
- `BrokerConfig`：`server` / `logger` / `database` 可分别为 `null`，表示继承中心端配置。
- `ManagerConfig`：中心端生效配置（`server.addr`、`database.uri/dsn`、`logger`），用于展示继承值与配置 diff。
- `BrokerConnectHistory`：`id / broker_id / execute_stat / tunnel_stat / seconds / disconnected_at`
- `BrokerSubstream`：`id（大整数字符串，比较时用 BigInt）/ rx / tx / established_at`
- `CronJobInfo`：`id / name / expr / timeout（纳秒）/ immediate / next / entry_id`
- `CentralConfig`：`id / server{addr, static{path:{spa,dir}}} / logger / created_at / updated_at`
- `CentralConfigResponse`：`{ boot: { database: { uri, dsn } }, config: CentralConfig | null }`
- `MinionNode`（v3 `/minions` 列表，`dal/model.Minion`）：
  `id(string) / machine_id / inet / inet6 / mac / goos / arch / edition / status / broker_id / broker_name /
  broker_slug / unload / unstable / customized / org_path / identity / category / op_duty / comment / ibu / idc /
  os_release / heartbeat_at / created_at / updated_at`（**无** `tags` / `cpu_core` / `mem_total` / `mem_free`）
- `Minion`（旧版 `/api/v1/minions` 视图，页面已不再使用）：
  `id / inet / goos / edition / status / heartbeat_at / cpu_core / mem_total / mem_free / idc / ibu / comment / broker_name / unload / uptime / unstable / tags`
- `MinionStatus`：1-未激活，2-离线，3-在线，4-已删除（`MINION_STATUSES`）
- `ProcessInfo`：
  `pid / name / cwd / exe / cmdline / username / cpu_percent / num_threads / num_fds / created_at / memory{rss,vms,hwm,data,stack,locked,swap}`
- `ProcessConnection`：`fd / family / type / localaddr{ip,port} / remoteaddr{ip,port} / status / uids / pid`
- `ProcessOpenFile`：`path / fd`
- `ReverseProxy`：`location / name / manager / broker / header / upstream / created_at / updated_at`
- `VictoriaMetricsConfig`：`id / enabled / address / tenant / username / password / headers / created_at / updated_at`
    - 该配置用于管理中心端向 VictoriaMetrics 推送自身运行指标；`enabled=false` 时不推送。
    - `tenant` 为 `{ account_id, project_id }` 或 `null`；`project_id` 为 `null` 表示只使用 Account ID。
      `tenant=null` 视为单机版；非空时后端按 `account[:project]` 拼 `insert/{tenant}/prometheus` 写入路径。
    - 前端表单用两个字符串字段 `tenant_account / tenant_project` 编辑，提交时转成
      `tenant: { account_id: number, project_id: number|null } | null`（Account 留空即单机版）。
    - **后端已知 BUG**：`model.VictoriaMetricsTenant.TenantID()` 在 `ProjectID != nil` 时
      拼的是 `AccountID`（得到 `1:1` 而不是 `1:2`），需要后端修正后前端「写入地址」预览才与实际一致。
- `RedisConfig`：
  `id / enabled / addresses / username / password / cluster_mode / master_name / db / created_at / updated_at`
    - 单例配置，`GET /redis-config` 未配置时返回 `null`；`POST` 走 upsert（`$set` + `$setOnInsert.created_at`）。
    - **`cluster_mode` 与 `master_name` 可以共存**：go-redis 的 `NewUniversalClient` 在
      `MasterName != "" && (RouteByLatency || RouteRandomly || IsClusterMode)` 时返回 `NewFailoverClusterClient`
      （哨兵发现集群节点）；仅 `master_name` 为 `NewFailoverClient`（哨兵 + 普通主从）；仅 `cluster_mode` 或
      多地址为 `NewClusterClient`；否则 `NewClient`。前端因此不再在集群模式下禁用 / 清空 Master 名称。
    - 地址必须是 `host:port`（不带 `redis://`）；单机只能填 1 个，集群/哨兵可多个；`password` 最长 100，`db` 0~15
      （集群固定 0）。页面不再展示「连接串」预览区块。
    - 前端提交体为 `{enabled, addresses, username, password, cluster_mode, master_name, db}`（`RedisConfigPayload`）。
    - 配置页结构：顶部单行工具栏（Redis 图标 + 标题 + 状态 + 说明 → 分段选项卡「配置 / 运行信息 / 数据浏览 / 命令行」
      → 右侧编辑/保存，仅「配置」选项卡出现）→ 内容区满宽铺开。「配置」页为连接配置卡（单行摘要 + 只读明细 / 编辑表单 +
      创建/更新时间），运行信息等仅启用后出现。默认视角：未配置或未启用时停在「配置」，已启用时停在「运行信息」；
      编辑配置时数据选项卡禁用，保存后按启用状态回到「运行信息」或「配置」。
    - 「运行信息」调用 `GET /redis/info?section=...` 实时读取 INFO：上方为关键指标卡（版本 / 运行模式 / 节点角色 /
      端口 / 客户端连接 / 已用内存 / 最大内存 / 运行时长 / 命中率），下方为 Tiny RDM 式左导航 + 右侧「键 / 值」
      两列表格（无表头、无刷新按钮）。
    - 请求的 section 固定为 17 个：`server / clients / memory / persistence / threads / stats / replication /
      cpu / commandstats / latencystats / sentinel / cluster / modules / keyspace / keysizes / errorstats / hotkeys`。
      逐个列举而不是用 `all` / `everything`，是为了兼容 Redis 7 以下版本（旧版本不认这些聚合参数，会退回默认集）；
      未知 section 会被 Redis 忽略，空 section 在前端过滤掉不出现在导航里。
    - 导航顺序按上面的固定顺序重排，响应中多出来的（如模块自建 section）追加在末尾。
      实现在 `features/redis-config/info-panel.tsx`。
- 命令行面板（`features/redis-config/cli-panel.tsx`，「命令行」选项卡的内容）：
    - 基于 **xterm.js**（`@xterm/xterm` + `addon-fit`）实现，无边框、不透明背景，嵌入选项卡面板内；
      主题跟随明暗切换，容器用 `ResizeObserver` 自动 fit。
    - banner 与提示符（PS1）取**连接配置**（页面传入 `endpoint / db / cluster / master`），
      形如 `10.0.0.1:6379[2]>`、`10.0.0.1:6379[cluster]>`；哨兵模式在 banner 中额外显示 `哨兵 mymaster`。
      不走 `INFO`：配置才是本次会话的真实目标，零额外请求、无失败回退，故障转移后 `INFO` 的角色还会漂移。
      高风险命令二次确认取消后回落到同一动态提示符（不再固定 `redis>`）。
    - 输入行自带行编辑器：左右箭头移动光标、`Home`/`End`（Ctrl+A / Ctrl+E）、`Backspace`/`Delete`、
      Ctrl+U 清行、Ctrl+C 中断当前行、Ctrl+L 清屏、↑/↓ 翻阅历史（`\r` 提交）。
    - 剪贴板：选中文字后 `Ctrl+C` 复制到剪贴板；`Ctrl+V` 走 `navigator.clipboard.readText()`
      读取后插入光标处（换行/制表符转空格），读取失败时提示改用 `Ctrl+Shift+V`。
      剪贴板 API 取当前容器所在 window（画中画时是 PiP 窗口）。
    - 参数按 shell 规则切分（单/双引号、反斜杠转义），最多 20 个（与后端 `validate:"lte=20"` 对齐）。
    - 提交 `POST /redis/do { args }`，`data` 为 go-redis `Do().Result()` 原样结果：`nil` → `(nil)`、
      整数 → `(integer) N`、字符串加引号、数组逐行 `1) "x"`（嵌套缩进）、错误红字 `(error) …`。
    - 主题跟随 `useTheme().isDark`（切换立刻生效），两套 xterm 主题都定义了完整 ANSI 调色板，
      banner/提示/结果在明暗两种底色下都保持可读；切换后调用 `term.refresh()` 强制重绘。
      终端使用**不透明背景**（深色 `#000000` / 浅色 `#ffffff`，与 `--card` 一致），
      并用 `MutationObserver` 监听 `html.dark` 兜底同步。
    - 支持 Document Picture-in-Picture（复用 `lib/use-picture-in-picture.ts`）：终端右上角出现画中画按钮，
      在独立窗口里仍可输入命令、支持 `Ctrl+C` 复制选区。
    - 失败时按后端 RFC7807 `problem+json` 渲染：优先 `detail.detail`，退化为 `detail.title`，
      末尾追加灰色 `[HTTP <status>]`；网络断开/请求取消分别提示「网络不可用」「请求已取消」。
    - **安全命令拦截**：表头命令 `TrimSpace + ToUpper` 后与 `GET /redis-config/safe-commands`
      返回的名单（挂载时拉取一次，失败则视为全部不安全）比对；不在名单中时**在终端内**二次确认
      （提示风险后要求输入 `y` / `Y` 回车，空回车、其它输入或 Ctrl+C 均取消），确认后以 `{ args, privilege: true }`
      提交，否则后端返回 403。之所以不用弹窗：画中画模式下 DOM 弹窗仍渲染在主页面，用户看不到。
- `RedisValue`：`key / type / data / cursor`（`GET /redis/value`）
    - `data` 随 `type` 变化：`string` → 字符串；`hash` → `{field: value}` 对象；`list`/`set` → 字符串数组；
      `zset` → `member,score` 交替排列的字符串数组；`stream` → `[{ID, Values}]`；其它类型为 `null`。
    - 分页语义随类型不同：`hash`/`set`/`zset` 是 SCAN 游标（`cursor=0` 结束），`list` 是**下标游标**
      （`cursor = start + size`，返回条数不足一批即表示结束），`stream`/`string` 不支持翻页。
    - 前端实现在 `features/redis-config/value-view.tsx`：按类型渲染（字符串用 Monaco、hash/zset/list/set 双列表格、
      stream 消息表），`hash` 按字段、`set`/`zset` 按成员去重合并，每次追加 100 条。
    - `string` 类型走 `features/redis-config/string-viewer.tsx`，顶部格式切换：自动 / JSON / Markdown / Msgpack /
      Hex / Binary。`自动` 会先按魔数嗅探 Java 序列化（`AC ED 00 05`）与 Python pickle（`80 01~05`）：命中则直接展示
      Hex 并提示「暂不支持解析」；否则尝试 JSON 解析（`{`/`[` 开头且可解析）再判断 Markdown 特征，最后按纯文本；
      Msgpack 用 `@msgpack/msgpack` 解码并 JSON 美化，失败时回退 Hex 视图并在顶部提示。
    - **不解析 Java / Python 原生序列化**：JDK 序列化需要完整的类描述符与 `writeObject` 语义，pickle 依赖解释器
      状态且 PROTO 4/5 的 JS 实现不完整，强行解码只会得到错误结果，因此只做识别 + Hex 查看。
- `RedisKeyMeta`：`key / type / ttl / memory`（`GET /redis/keys` 返回）
    - `type` 为 Redis 类型（`string`/`hash`/`list`/`set`/`zset`/`stream`/`none`）。
    - `ttl` 是 Go `time.Duration`，JSON 里为**纳秒数字**：`-1e9` 表示永不过期、`-2e9` 表示 Key 不存在，
      其余值除以 `1e9` 得到剩余秒数再交给 `formatDuration()`。换算逻辑统一封装在
      `features/redis-config/types.ts` 的 `redisTtl()`，页面不要自己再除。
    - `memory` 单位字节，用 `formatBytes()` 展示。
    - 分页是 **SCAN 游标**（非 offset）：`cursor=0` 表示扫描结束，前端采用「追加 + 去重」的加载更多模式，
      `DataPagination` 不适用于此列表。
    - 数据浏览是 Redis 配置页「数据浏览」选项卡的内容（`features/redis-config/keys-browser.tsx`），
      布局参考 RedisInsight：左侧为 Key 区（可在「列表 / 树结构」间切换，树按 `:` 分隔符切分，
      路径相同的节点自动合并；只有一个子节点且自身不是 Key 的目录会被**压缩成一段路径**（`a:b:c`），
      避免深层前缀把 Key 挤到右边；目录图标复用 `public/icons` 的 `folder` / `fold` / `unfold` SVG
      （`features/zip-file/file-icon.tsx` 的 `FolderIcon` / `CollapseIcon`，自动跟随明暗主题），
      叶子 Key 前显示**大写类型徽标**（`STRING` / `HASH` / `ZSET` …，列表模式下同样显示），右侧为 Key 详情；进入页面即自动扫描一批（默认
      `match=*`、`size=200`），
      底部「加载更多」按游标续扫，`cursor=0` 时显示「已加载全部」。
- `OAuthConfig`：
  `name / enabled / client_id / client_secret / authorization_endpoint / token_endpoint / userinfo_endpoint / redirect_uris / scopes / created_at / updated_at`
    - 用于登录页的 OAuth 授权登录；`redirect_uris` 至少 1 个，`scopes` 最多 10 个。
    - `name` 为登录方式的显示名称（后端校验 2-10 字，页面提示推荐 2-5 字），会显示在 `/login` 的
      扫码登录选项卡与授权链接上；旧配置可能为空，前端回退为「扫码登录」/「咚咚统一登录认证」。
      接口 `/oauth/provider` 同步返回 `name`。
    - 点击编辑时，三个端点为空会自动填充咚咚默认端点（login / token / userinfo）；
      回调地址为空时自动填充 `window.location.origin`；首次配置（尚无已保存配置）进入编辑时，启用开关默认打开。
- `AIChatModel`（聊天模型配置）：
  `id / enabled / base_url / api_key / max_step / models / instruction / created_at / updated_at`
    - 单例配置，`GET /ai-chat-model` 未配置时返回 `null`，`POST` 走 upsert。
    - 页面位于「配置管理 → 聊天模型」；`base_url` 填到版本前缀（例如 `/v1`），`api_key` 必填且只读时掩码。
    - `models` 最多 1000 个、去重、每项非空；页面要求至少 1 个模型才能保存。
    - `instruction` 为默认系统提示词（原 `prompt` 字段），最长 10000 字，留空使用系统内置提示词；
      首次配置进入编辑时启用开关默认打开。只读状态下使用 `react-markdown` + `remark-gfm` 按 Markdown
      渲染（`.markdown-body`，最大高度 24rem 可滚动）。
    - 「获取上游模型」调用 `POST /ai-chat-model/models`（body `{base_url,api_key}`），前端按 OpenAI `/models` 的
      `{ data: [{ id, ... }] }` 解析。
    - 上游模型面板支持切换排序（名称升序 / 名称降序 / 上游顺序，默认名称升序，使用
      `localeCompare(..., { numeric: true })` 自然排序）；已添加的模型只置灰禁用，不再追加「已添加」文字。
    - 端点命名规则（官方说明）：无前缀为标准端点（Cloud 图标，最低价、安全等级中）；`Private-` 为私有端点
      （ShieldCheck，官方原价）、`Private-Low-` 为私有端点（低优先，官方原价 × 0.5）；`Self-` 为自建机房端点
      （ServerCog，官方原价 × 1.5）、`Self-Low-` 为自建机房端点（低优先，官方原价 × 0.75）。
      页面 `endpointKind()` 按前缀识别，`EndpointChip` 在模型列表用图标 + 颜色标记非标准端点（悬停显示
      调度范围 / 定价 / 安全等级），`EndpointLegend` 在「可用模型」里给出完整图例；标准端点不加标记。
      `modelLookupName()` 查询模型资料时会去掉 `Private-` / `Private-Low-` / `Self-` / `Self-Low-` 前缀。
    - 页面已改为「模型 / SKILL」两个选项卡；编辑模型时 SKILL 选项卡禁用。
- `AIChatSkill`（SKILL 技能）：
  `id / enabled / front_matter{name,description} / content / created_by / updated_by / created_at / updated_at`
    - `content` 为带 YAML front matter 的 Markdown，必须以 `---` 开头并包含 `name`、`description`；
      后端 `skillback.ParseMD` 解析 front matter，`enabled=true` 的技能会挂载到 AI 助手。
    - 页面「技能（SKILL）」小节位于系统提示词下方，支持列表、新增、编辑、启停与删除；
      编辑弹窗提供模板、字符计数与前端基础校验（front matter 格式）。
    - 列表按启用状态优先、名称升序排列；删除使用确认对话框。
- `CMDBConfig`：`endpoint / enabled / key / secret / created_at / updated_at`
    - 用于管理中心端读取 CMDB 资产数据；`endpoint`、`key`、`secret` 均为必填，`endpoint` 必须是 HTTP/HTTPS 地址。
    - 只读状态下 `secret` 默认掩码显示，可按需切换明文。
    - 首次配置（尚无已保存配置）进入编辑时，「启用 CMDB」开关默认打开，服务地址为空时自动填充
      `https://yunwei.eastmoney.com/cmdb2/api/v0.1/ci/s`；`enabled=false` 时后端不读取资产数据。
- `CMDBNode`（部门树）：`name / ci_id(string) / department（完整部门路径）/ children`
    - `/cmdb/departments` 返回 `{ records: CMDBNode[] }`，根节点可能含空 `department`，前端已过滤空节点。
- `CMDB`（资产）：字段极多，前端只取展示所需子集（见 `features/cmdb/types.ts` 的 `CMDBAsset`）：
  `id / ci_id(string) / ci_type / name / department / private_ip / host_ip / idc / comment / ssoc_agent? / updated_at`
  等。
    - `/cmdb/assets` 关键字 `q` 后端在多字段上做正则匹配，`department` 精确匹配该部门；`ci_type` 支持多个值（重复 query），
      最多 10 个；分页复用 `page/size`（默认 10，上限 1000）。
    - 资产表列顺序固定为：类型、IP（`private_ip`）、SSOC、部门、机房、备注；
      `ssoc_agent` 为 `null` 时显示灰色空心 `Shield` + 「未安装」；非空时按 `ssoc_agent.status`
      显示：0-离线（黄色 `ShieldAlert`）、1-在线（绿色 `ShieldCheck`）、2-删除（红色 `ShieldX`），
      `status` 缺失按离线处理；悬浮显示版本与中继节点名称（`ssoc_agent.broker.name || slug`），
      无内容时提示「已安装 SSOC 探针」。
      `ssoc_agent`（后端 `CMDBSSOCAgentSimple`）字段为 `{ idv1, status, machine_id, version, broker }`，
      其中 `broker` 是**嵌套对象** `{ id, idv1, slug, name } | null`（旧的扁平 `broker_name` / `broker_slug` 已移除）。
      点击任意行弹出资产详情对话框（数据直接取自列表响应，无单独详情接口），空字段自动隐藏。
    - 详情内容以**表格**呈现：每个分组一张带边框的表，浅灰底为属性列、白底为值列，一行放两组「属性 / 值」
      （列宽 11% / 39% ×2）；值过长自动换行，`mono` 字段用等宽字体。
    - 分组顺序固定为：**SSOC 探针**（状态/版本/中继节点/机器码）→ **SSOC 中继节点**（仅带 `ssoc_broker` 时）
      → 业务分组 → **资产时间**。
      `SSOC 探针` 在最上方；未安装时该分组仍会显示，只有「状态：未安装」一行。
      探针所在中继节点与「SSOC 中继节点」的名称均渲染为指向 `/brokers/{slug}` 的链接（悬浮显示 slug）。
    - `ssoc_broker`（后端 `CMDBSSOCBrokerSimple`，资产本身是中继节点所在主机时才有）：
      `{ id, status(bool), slug, name, version }`。列表页**不展示**，仅在详情页以「SSOC 中继节点」分组显示
      状态（在线/离线）/ 版本 / 名称 / 标识（slug）。
    - `ci_type=server` 的业务分组按物理机字段文档划分（后端 `datalayer/model/cmdb.go` 实际返回的字段）：
      「基本信息（SN/部门/业务/付款方/业务状态/资产状态/资产编号/作用/标签）、位置（IDC/机房/机柜）、
      硬件配置（CPU型号/核数/逻辑核数/超线程/用途/内存/硬盘/磁盘阵列）、网络（内网IP/IPv6/电信/网通/移动/主机名/
      浮动IP/网络开放状态）、系统（操作系统版本/内核版本/环境）、负责人（开发/运维/系统/应用）、
      应用与安全（应用名称/业务属性/宿主机类型/堡垒机账号/安全信息）」；
      文档中后端未同步的字段（供应商/品牌/组合型号/高度/ilo IP/财务/维保等）不展示。
    - 其它 `ci_type` 使用通用分组：「基本信息 / 网络 / 硬件与系统 / 责任人」。
    - **资产时间**（最底部，所有类型共用）：`created_time`（CMDB 创建时间，原样显示）、`update_time`（CMDB 更新时间，
      原样显示）、`created_at`（SSOC 导入时间）、`updated_at`（SSOC 更新时间，后两者经 `formatDateTime()`，
      零值 `0001-01-01` 自动隐藏）。
    - IP 类字段（`private_ip` / `host_ip` / `ipv6` / `float_ip`）**一行一个**，不用逗号拼接。
    - 资产标题右侧的类型下拉为多选，默认勾选「全部类型」（不传 `ci_type`）；
      选项为物理机 / 虚拟机 / 基金虚拟机 / 容器 / 公有云五类（DNS、VIP 等类型系统不拉取），见 `CI_TYPE_OPTIONS`。
      「全部类型」与其它类型平级，均为复选项，勾选即清空筛选。

### 后端已知 BUG/约定（前端已做规避）

- 删除目录：后端尚存 BUG，前端点击删除目录仅提示「删除目录功能存在 BUG，还在开发中...」（`zip-archive-detail.tsx` 的
  `handleDelete`）。
- 删除归档：功能未实现，列表卡片删除按钮仅提示「删除归档功能还在开发中...」。
- `is_directory=true` 的节点 **没有内容**，前端预览时直接显示目录占位， **不发起 `GET /zip-file/content`**（否则触发 GridFS
  "file not found"）。
- `GET /reverse-proxy` 在后端被错误地绑定到 `creator`（创建）处理，前端未调用该接口；如需单个详情请先与后端确认。

#### AI 对话

- `AIChatModel.Instruction`（页面「系统提示词」）追加在 A2UI 规则和组件清单之后。
- `AIChatModel.MaxStep` 由 `llm.IfMaxStep(40)` 使用；`request.AIChatModelUpsert` 没有 `max_step` 字段，页面无法配置。
- A2UI 表单和确认动作仍以普通用户消息交给模型，不是后端业务动作调用。

## 8. 目录树 / 文件预览逻辑

- 文件列表接口返回 **扁平**数组，`buildFileTree()` 构建树。
- 文件树默认 **只展开根级目录**，深层折叠（`src/features/zip-file/file-tree.tsx` 的展开状态用 `Set<string>` 统一管理）。
- 树节点图标来自 `public/icons/*.svg`，命名规范：`xxx.svg`（light）/ `xxx_dark.svg`（dark）。
    - 图标映射集中在 `src/features/zip-file/file-icon.tsx` 的 `fileIconBase()` 与 `FileIcon` / `CollapseIcon` /
      `FolderIcon`（纯目录图标，Redis 树复用它）。新增图标后在此文件补充扩展名→图标名映射。
    - 中心端 / 中继节点「文件管理」（`WebDavExplorer`）使用 `FileTypeIcon` / `fileTypeAsset()`：
      先按扩展名映射 `public/icons/imageres/*.png`（folder / doc / xls / ppt / pdf / markdown / csv /
      image / font / audio / video / iso / msi / exe / dll / ini / archive），imageres 没有合适图标时
      回退到 `public/icons/mimetypes/*.svg`（go / python / java / javascript / c / c++ / c# / kotlin / rust /
      ruby / php / lua / scala / sass / css / html / xml / json / toml / shell / cmake / dockerfile 等常用格式），
      其余文本类文件用 `imageres/text.png`，未识别格式统一用 `imageres/unknown.png`；
      mimetypes 与 imageres 图标都不带暗色版本，虚拟文件树仍使用上面的 SVG 图标。
- 预览（`content-preview.tsx`）：中心端/中继节点 WebDAV 与虚拟文件共用同一套预览逻辑，
  通过 `source.load` / `source.downloadUrl` / 可选 `source.save` 适配不同数据源；无 `save` 时为只读。
    - 先判断大小：大于 1MB 的文件默认不做文本预览，显示「文件过大，暂不支持文本预览」。
      文本类文件在数据源提供 `loadRange` 时（当前仅 WebDAV 文件管理）改走**分片预览**：
      以 HTTP `Range` 按 512KB 分段读取，标题下方提示「第 N / M 段」与总大小，用上一段 / 下一段
      图标按钮翻页（已看过的片段会缓存，返回不重复请求；`TextDecoder` 流式解码避免截断多字节字符）；
      分片模式下编辑器只读、隐藏保存按钮。服务端不支持 Range（返回 200）时回退整文件读取，
      若整文件超过 64MB 则提示不支持分片下载。
- **Hex 视图**：预览栏提供 Hex 按钮，任意文件都能查看十六进制片段（`loadRange` 存在，或文件 ≤1MB 可整体读取时可用）。
  每页 64 KB，按 `偏移 | 十六进制 | ASCII` 展示，使用 Monaco（自定义 `hexdump` 语言给偏移与 ASCII 着色，
  关闭行号、自动换行与高亮行）渲染，支持选中复制与编辑器内搜索；顶部提供上一页 / 下一页图标按钮与
  「跳转偏移」（十进制或 `0x` 开头）；超大文件同样按需取段。文本预览发现疑似二进制（NUL 或大量不可打印字符）时，
  提示「以 Hex 查看」；非文本类型的占位页也提供同样的入口。Hex 视图只读，下载仍取完整文件。
    - 文本：Monaco 编辑器，跟随主题（`useIsDark()` → `near-black`（暗） / `light`（亮））。
    - `md/markdown`：默认直接渲染，可切换为分屏（左 Monaco + 右实时预览），滚动比例联动。
    - `csv/tsv`：默认表格渲染，可切换源码查看。
- `jsonl/ndjson`：默认逐行解析为格式化 JSON 块（带行号、超长行可展开），单行非法时以警示色显示并标注；
  可切换为源码视图；大文件仍走分片加载。
    - 图片：`<img>` 预览； **svg** 需先读文本再用 `image/svg+xml` blob 渲染（后端 MIME 判定不可靠）。
    - 其它（不支持类型）：显示「该类型文件不支持预览」+ 标题栏（含下载按钮）。
- Markdown 预览必须带 `h-full overflow-auto`（否则不滚动）。
- WebDAV 文件管理（`features/broker/webdav-explorer.tsx`）：仿 Windows 11 资源管理器。
  顶部为命令栏（后退 / 前进 / 上一级 / 刷新 | 地址栏面包屑 | 当前目录搜索 | 视图切换 / 预览窗格 / 画中画），
  中间为文件列表，右侧为可开关的预览窗格（预览直接复用 `zip-file/content-preview.tsx`，只读，无保存按钮），
  两栏之间的分隔条可左右拖拽调整预览宽度（260–640px，宽度记忆在 `devui.dav.preview-width`）。
  文件区支持「详细信息 / 大图标」两种视图：详细信息按 `名称 / 修改日期 / 类型 / 大小` 表头排序，
  单击打开（文件夹进入、文件打开预览），右键菜单提供打开 / 预览 / 下载 / 复制路径，
  空白处右键可刷新或返回上一级；键盘支持 ↑↓ 选择、Enter 打开、Backspace 上一级、F5 刷新，
  底部状态栏显示项目数、当前选中项与筛选条件。支持浏览器 Document PiP 画中画打开。

## 9. 主题 / 配色 / 风格

- 主题：支持 dark/light/system，逻辑在 `src/lib/theme.ts` + `providers/theme-provider.tsx`。
    - 判断当前是否暗色：复用 `src/features/zip-file/file-icon.tsx` 的 `useIsDark()`（监听 `html.dark`），
      或在组件内用 `useTheme().isDark`。
- **页面标题栏标准（配置类页面必须使用）**：统一用 `src/components/page-header.tsx` 的 `PageHeader`，
  结构为「固定 `h-12` + `border-b border-sidebar-border` + `px-4`」：
  左侧 28px（`size-7`）图标底座（内嵌 14px `size-3.5` 图标，按状态着色）、14px 标题、点状状态 `StatusDot`
  （悬停显示已启用/已停用/未配置，标题区不显示文字）、信息提示按钮；中间是 `SegmentedTabs`
  （`bg-muted/60` 内嵌、选中 `bg-card` + 细阴影）；右侧 `actions`（`ml-auto`，仅当前选项卡需要时显示）。
  内容区第一层与标题栏保持同一 `px-4`，需要限宽用左对齐 `max-w-4xl`，**不要 `mx-auto` 居中**，
  避免标题栏与内容左右错位；该标准同时保证与左侧栏头部（同为 `h-12`）的分界线对齐。
- **界面风格固定为 Linear**：`index.css` 的 `:root` / `.dark` 即 Linear 调色板——暗色为近黑分层
  （画布 `#08090a`、面板 `#0f1011`、浮层 `#141516`、边框 `#23252a`、次级文字 `#8a8f98`），
  亮色为白/浅灰分层；危险色固定 `#e5484d`（暗）/ `#d1242f`（亮）。正文 `--font-family` 为系统无衬线，
  代码、ID、终端等 `font-mono` 区域保持等宽。不再提供经典/Linear 切换，`ui-style` 存储已废弃。
- **强调色可选**：`/settings` 可选择 Green/Teal/Blue/Indigo/Purple/Yellow/Orange/Red/Pink，默认靛蓝；
  持久化在 localStorage 的 `accent-color`。`primary` / `ring` / `sidebar-primary` 由 `src/lib/theme.ts`
  按当前强调色动态应用（暗色约 `hsl(h 58% 60%)`、亮色约 `hsl(h 62% 50%)`）；`--accent` 悬停底色始终为中性灰，
  `--destructive` 不随强调色变化。主题设置（系统/亮色/暗色）持久化在 `theme`。
    - 填充型主按钮使用 `--primary-button` / `--primary-button-hover`（`index.css` 中由 `--primary` 压暗，暗色压暗约 18%、
      亮色约 12%），避免大面积高亮底色发白；文字/图标仍用 `--primary`。
- 字体选项由 `src/lib/fonts.ts` 的 `FONT_OPTIONS` 统一维护，只影响 Monaco Editor/终端；当前含 Space Mono、IBM Plex
  Mono、JetBrains Mono、Maple Mono、Ubuntu Mono、Comic Mono 和系统等宽。Monaco 的 CJK 字体回退顺序为 NSimSun、Microsoft
  YaHei、PingFang SC、系统默认。新增字体资源放在 `public/fonts/`，在 `index.css` 注册 `@font-face`
  ，并在字体注册表中新增选项。网页其它区域不随该设置改变字体。
- 暗色下选中/悬停高亮用 **中性灰**（`--accent` 灰色），不用强调色（强调色高亮在暗色下突兀）。
- 暗色背景为分层近黑（见上），不再使用纯黑 `hsl(0 0% 0%)`。
- 圆角：`--radius: 0.4375rem`，控件统一 `rounded-md`。
- 控件高度统一约定：
    - 基础控件（`Input` / `Button` default / `Select` default）默认 **32px（`h-8`）**，用于表单、对话框等处。
    - 列表页顶部工具栏（搜索框、筛选、操作按钮、分页控件）统一用 **28px**：搜索框 `h-7 pl-9`（前置搜索图标用
      `left-3 size-4`）、按钮 `size="sm"`（`h-7`）或 `size="icon"` 的 `size-7`。
    - 同一行内的搜索框与按钮必须等高，不要混用 `h-8` 与 `h-7`。
- 字体：网页全局采用系统默认等宽字体；中文按浏览器/操作系统默认回退，不应用 Monaco 专属中文字体顺序。
- 滚动条：全局默认透明隐藏，悬停时淡入（`index.css` 中已有 `::-webkit-scrollbar` 规则）。
- 时间格式：统一 `yyyy-MM-dd HH:mm:ss`， **一律用 `lib/format.ts` 的 `formatDateTime()`**，禁止手写 `toLocaleString`/自定义
  datePart。
- 鼠标可交互控件统一显示手型（`index.css` 中已有 button/[role] cursor 规则）。
- UI 要简洁：右侧区域尽量留给数据展示，减少无意义文字说明与控制按钮。
- 危险提示统一使用 `border-destructive/30 bg-destructive/5 text-destructive` 的浅底警告块 + `TriangleAlert` 图标。
- **注意 `--destructive` 与 `--primary` 同源**（`lib/theme.ts` 里两者赋同一个值，默认是橙色）：
  它是「跟随主题的危险色」，不是固定的红色。因此**状态标记**（如证书过期、探针删除）必须用显式的
  `text-red-600 dark:text-red-400`，不要用 `text-destructive`；表单校验类的警示块仍沿用 `destructive` 以跟随主题。
- 状态色统一写法：成功/在线 `text-green-600 dark:text-green-400`，警示/临期 `text-amber-600 dark:text-amber-400`，
  异常/过期 `text-red-600 dark:text-red-400`，中性/离线 `text-muted-foreground`。

## 10. 交互约定

- 右键菜单：`src/components/ui/context-menu.tsx`（`ContextMenu`/`ContextMenuItem`），选项 hover 高亮。
- 所有悬浮提示统一使用 `src/components/tooltip-hint.tsx` 的 `TooltipHint` 或 `InfoTooltip`；禁止使用 HTML `title` 原生提示。
- 删除确认：用自定义 `Dialog`， **禁止**原生 `alert/confirm/prompt`。
- 开关统一使用 `src/components/ui/switch.tsx` 的 `Switch`（受控 `checked` + `onCheckedChange`，`label` 必填用于
  aria-label）。
- 危险操作（重连、重启、结束子流等）：除确认弹窗外还需 **3 秒倒计时**，复用
  `features/broker/use-confirm-countdown.ts` 的 `useConfirmCountdown(open)`，按钮文案为 `确定 (n)`。
- 新建归档弹窗：顶部 tab 切换「上传 ZIP」/「手动创建」；加密方式选了非「不加密」时 **必须填密码**（zod `superRefine`）。
- 密码框：右侧内嵌「随机生成」按钮（`a-zA-Z0-9` 10 位）。
- 归档列表卡片（`pages/zip-archive.tsx`）：hover 显示 下载/编辑/删除 三个操作；点击卡片进入详情页 `/zip-archives/:name`。
- 详情页顶部：返回 + 名称 + 下载 + 编辑 + 右侧统计（文件数/目录数/总大小）。
- 多 Tab 页面（中心端、中继节点详情）：顶部统一用 `PageHeader`（`h-12` + 28px 图标底座 + 标题 +
  `SegmentedTabs` `dense`，可横向滚动；中继节点详情左端带返回按钮、标题后显示 slug 与在线圆点），
  内容区 `min-h-0 flex-1 overflow-y-auto px-4 py-3`；文件管理 / 系统进程 / 虚拟终端 / 接口调试等
  需要整高的选项卡改用 `flex min-h-0 flex-1 flex-col px-4 py-3`。详情页各区块统一用
  `SectionPanel`（8px 圆角卡片、36px 头部：中性图标 + 12px 标题 + 11px 说明 + 右侧操作），
  字段用 `FieldGrid` + `DetailField`，表格首行 10px 次要色、行 hover 中性底色。
- 中继节点详情中「在线才可用」的 Tab 需置灰并在点击时 toast 提示「中继节点离线，无法访问该功能」。
- 列表/卡片 hover 操作：桌面端默认 `opacity-0`，`group-hover`/`group-focus-within` 显现；移动端可常显。
- 大表格使用 `table-fixed` + 固定列宽 + `truncate` + `TooltipHint`，避免内容撑破布局。
- 系统进程（中心端 / 中继节点「文件管理」之后）：列表支持搜索与刷新；点击进程行弹出详情，
  再按 `pid` 懒加载「打开的连接」和「打开的文件」；中继节点 Tab 仅在线可用。
- 运行监控（`/central`）：默认显示最近 24 小时；时间范围支持相对预设与自定义绝对区间（本地时间）；刷新间隔可选
  `关闭 / 10 秒 / 30 秒 / 1 分钟`；相对区间每次刷新按当前时间滑动。
  X 轴始终对应用户选择的时间窗口，无数据的区间留空（曲线断开），不压缩有数据的片段。
  自定义时间区间使用面板内的日历与时间输入，不使用原生 `datetime-local` 控件；
  第一次点击日期选择开始、第二次点击选择结束。
  在任意指标图表上横向拖拽可放大到所选时间区间（Grafana 式 zoom）。
  中继节点详情的「运行监控」Tab 复用 `MetricsMonitoring`，查询标签为
  `appname="ssoc-broker",instance="<slug>"`；中心端使用 `appname="ssoc-manager"`。
  顶部「虚拟通道」统计 `tunnel_receive_bytes` / `tunnel_transmit_bytes` /
  `tunnel_cumulative_substreams` / `tunnel_active_substreams`：中心端查询
  `appname="ssoc-broker"` 并保留 `instance` 作为图例；中继节点详情额外附加
  `instance="<slug>"`，图例不重复显示实例。接收/发送合并为一张流量图；
  累计子流按 `rate(...[5m])` 展示增长率，与活跃子流放在同一张图。
- 中继节点列表（`/brokers`）：每行一张卡片，左侧节点信息，右侧上下排列最近 6 小时的
  CPU、内存、网络三张紧凑指标图；图例可点击隐藏曲线，点击图表区域仍进入详情，点击图例不跳转。
  指标通过 `appname="ssoc-broker"` 一次聚合查询全部节点（按 `instance` 分组），不按卡片重复请求。
  收到 `broker.online` / `broker.offline` 事件后会静默刷新列表（400ms 防抖，不触发整页 loading）；
  中继节点详情页仅同步自身 `slug` 的在线状态。
- 接口调试（`features/broker/route-api.tsx`）：方法/路径下拉 + 路径参数/查询参数/Header/报文分栏 + Monaco 响应查看，
  JSON 支持格式化切换，Header 名称提供联想。
- 虚拟终端与 WebDAV 支持 Document Picture-in-Picture（仅 Chromium 系浏览器），通过
  `lib/use-picture-in-picture.ts` 实现；终端在画中画窗口中同样支持复制粘贴。
  打开 PiP 时会复制主文档样式表，并持续监听主文档 head 中新增的 `<style>` / `<link rel="stylesheet">`
  （Monaco 等按需注入的样式也会同步），避免画中画窗口出现控件裸样式或多余的隐藏输入框。
- 虚拟终端快捷键：选中文字后 `Ctrl/Cmd + C` 复制选中内容；`Ctrl/Cmd + V` 粘贴剪贴板内容；
  未选中文字时 `Ctrl + C` 仍发送中断信号；复制成功后自动清除选区，复制失败保留选区。
  实现位于 `components/web-terminal.tsx` 的
  xterm `attachCustomKeyEventHandler`，剪贴板操作会使用终端当前所在的 document/window
  （包括画中画窗口）。
- Sidebar 用户信息区域可打开菜单；退出登录调用旧版 `DELETE /api/v1/logout`，无论接口结果如何都清理本地 token/profile
  并返回登录页。

## 11. 代码风格

- 缩进统一使用 **2 个空格**；`eslint.config.js` 的 `indent` 规则会校验此约定。
- TypeScript 严格模式，`verbatimModuleSyntax`（类型导入用 `import type`）。
- 不使用 `enum` 或命名空间（`erasableSyntaxOnly`），用字符串字面量联合 / `as const`。
- 组件文件若导出非组件（常量/函数），优先拆到单独文件，或加
  `// eslint-disable-next-line react-refresh/only-export-components`。
  现有 `badge.tsx` / `button.tsx` / `file-icon.tsx` 三处保留了该告警作为基线，新增文件不要继续累积。
- **不加注释**（除非用户要求）。
- 复用已有工具函数，勿重复造轮子：
    - `cn()`（`@/lib/utils`）
    - `formatDateTime` / `formatDuration` / `formatTimeout`（`@/lib/format`）
    - `formatFileSize`（`@/features/zip-file/types`）
    - `formatBytes`（`@/features/broker/types`，字节数换算，最多保留 2 位小数并去掉末尾 0）
    - `buildAuthUrl` / `download` / `rawRequest`（`@/lib/http`）
    - `useIsDark`（`@/features/zip-file/file-icon`）
    - `TooltipHint` / `InfoTooltip`
    - `DataPagination`
    - `useConfirmCountdown`
- 表单校验统一用 `zod`；错误信息通过 `safeParse` 收集到 `Record<string, string>` 后渲染在字段下方。
- 分页参数命名：v3 接口统一 `page/size`（搜索用 `q`），包括归档、CMDB 资产、探针节点；旧版 `/api/v1` 用 `current/size/keyword`
  ，不要混用。
- 页面级数据加载用 `useCallback` 包 `load`，`useEffect(() => void load(), [load])`；并发请求用递增 `requestId` 防止旧响应覆盖新响应。

## 12. 明确禁止事项

- 禁止修改工作目录之外的任何文件（尤其后端 Go 代码）。
- 禁止用原生 `alert/confirm`。
- 禁止手写时间格式化（用 `formatDateTime`）。
- 禁止 GET 下载接口用 blob 下载（用 `<a href=buildAuthUrl(...)>` 交给浏览器）。
- 不要把 token 写死 / 不要引入 Scheme `Bearer ` 前缀（后端约定无 Scheme）。
- 不要提交 commit（除非用户明确要求）。
- 不要把业务配色写死为橙色；一律使用主题变量（`primary` / `accent` / `muted` 等）。

---

## 13. 当前已知差异 / 待办

- 探针节点页为「部门树 + 节点卡片」，部门数据复用 `/api/v3/cmdb/departments`；点击卡片会在卡片内部展开打开方式选择
  （不再弹居中对话框）：「老 UI」跳转 `/legacy?path=/#/node/{id}`，由 `legacy.tsx` 把 `path` 传给 iframe（仅接受以 `/` 开头且非
  `//` 的相对路径，
  其它值回落到 `/`）；「开发 UI」跳转 `/minions/:id`，对应 `pages/minion-detail.tsx`，目前有「基本信息」「连接历史」「活跃子流」三个选项卡，
  其余内容待设计。三个选项卡共用一次 `minionApi.detail`（旧版 `/api/v1/minion`，已补 `broker_slug`，v3 暂无详情接口）；
  活跃子流要经 `/api/v3/br/{slug}/api/v3/agent/*` 代理到所在中继节点，slug 直接复用详情里的 `broker_slug`。也
  **没有新建探针入口**。
  部门树组件已抽到 `features/cmdb/department-tree.tsx`，`/configs/cmdb/browse` 与本页共用。
- 搜索交互不统一：中继节点/反向代理为输入即筛选（前端过滤）；归档走服务端 `q`；探针节点虽把 `q` 传给
  v3 `/minions`，但后端 `service/minion.go` 尚未使用该参数，暂无过滤效果。
- 删除归档、删除目录两个功能仍依赖后端修复。
- AI 助手（`/ai-chat`）前端已按 AG-UI 1.0 + A2UI 1.0（`ACTIVITY_SNAPSHOT` / `a2ui-surface`）
  协议实现；作为实验功能默认关闭，需在个人中心开启后从 Sidebar「实验功能」进入。
  A2UI 画布由 `appv3/restapi/ai_chat.go`（`POST /sse/ai-chat/run`）的 `send_a2ui_json_to_client` 返回。

---

（如后端接口有增改，请以 `ssoc-manager/appv3/restapi/*.go` 当前实现为准，并及时更新本文件。）











