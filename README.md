# Malsa の 小窝

一个前后端分离的个人博客：前端由 [DeyloomUI](https://github.com/dm192/DeyloomUI)（`@deyloom/react`）驱动，电影化片头、共享封面转场、留言板、OAuth 账户体系和完整的写作后台都在这间屋子里。前端 React 19 + Vite，后端 Fastify + Node 内置 SQLite。

> 把灵感、代码与生活，收进一间会发光的房间。

![首页与留言板、初始化向导、留言分享卡](docs/screenshots/experience.jpg)

| 文章页 | 写作后台 |
| --- | --- |
| ![文章页](docs/screenshots/post-detail.jpg) | ![后台概览](docs/screenshots/admin-dashboard.jpg) |

| 留言板 | 首次初始化 |
| --- | --- |
| ![留言板](docs/screenshots/guestbook.jpg) | ![初始化向导](docs/screenshots/setup.jpg) |

| OAuth 登录 | 留言回复分享卡 |
| --- | --- |
| ![OAuth 登录](docs/screenshots/login.jpg) | ![分享卡](docs/screenshots/share-card.jpg) |

| 文章内嵌投票 | 后台投票编辑 |
| --- | --- |
| ![文章内嵌投票](docs/screenshots/poll.jpg) | ![后台投票编辑](docs/screenshots/poll-editor.jpg) |

| 后台批量操作 | 后台设置子页 |
| --- | --- |
| ![后台批量操作](docs/screenshots/admin-bulk.jpg) | ![后台设置子页](docs/screenshots/admin-settings.jpg) |

| 移动端后台导航 |
| --- |
| ![移动端后台导航](docs/screenshots/admin-mobile.jpg) |

## 功能

**前台**

- 首页：极光 Hero、置顶文章、Bento 最新文章、统计、标签云、关于条带
- 文章列表：中文子串搜索、标签筛选、排序、网格/列表切换、分页
- 文章详情：渐变阅读进度、粘性目录/移动端目录、Markdown、代码复制、图片灯箱、匿名点赞、分享、上下篇、相关推荐
- 归档、标签索引、关于、留言板、账户设置、404、响应式移动端
- **OAuth-only 账户**：Google / GitHub / Microsoft / Apple / X；首次初始化向导；个人昵称、简介、头像上传；没有用户名密码
- **留言板 `/guestbook`**：登录后留言、一层回复、账户点赞、站长回复高亮、审核队列
- **文章投票**：编辑器弹窗插入，一篇文章可放多个；每个投票可选单选/多选，登录后投票、可改票；投票后才显示票数/比例
- **留言分享卡**：任意有回复的留言都可生成竖版 `1080×1440` 或横版 `1200×630` PNG，支持下载、复制图片、系统分享
- **文章评论**：登录后评论/回复/点赞、作者或管理员删除、审核状态；文章主的点赞仍保持匿名访客去重
- 深色/亮色主题（`?theme=light|dark`），⌘K / Ctrl+K 搜索，RSS、sitemap、robots

**后台**（`/admin`）

- 控制台壳层：可点击面包屑、草稿/待审徽标、查看前台、移动端 Drawer 导航
- 概览：文章、草稿、待审评论、阅读趋势、最近评论；统计卡可直接进入对应筛选列表
- 文章：搜索标题/摘要/正文、URL 保存筛选与页码、批量发布/下架/删除、单行发布 loading、查看前台
- 编辑器：Markdown 分栏、标签、封面、置顶、草稿/发布、投票；本地自动备份与恢复、未保存离开拦截、粘性保存栏、`Ctrl/⌘ S` 保存
- 评论：按来源和状态筛选、URL 保存筛选、线程批量通过/拒绝/删除、管理员回复
- 留言板：管理留言与回复、批量审核、直接回复、生成回复卡
- 标签：搜索、创建/重命名/删除、使用量统计
- 站点设置：拆成站点信息 / 品牌与开场 / 作者信息 / 首页与评论 / 登录与 OAuth 五个子页；品牌文字实时预览、粘性保存、未保存拦截
- 登录与 OAuth：五个 provider 的启用/停用、客户端 ID/密钥、回调地址复制、密钥轮换；secret 不回显；与站点设置分开保存

## 技术栈

| 层 | 选型 |
| --- | --- |
| 前端 | React 19、Vite 8、TypeScript、React Router 7 Data Router、TanStack Query 5、DeyloomUI 0.1（vendored build） |
| Markdown | react-markdown + remark-gfm + rehype-highlight + rehype-slug |
| 后端 | Node.js 24+（开发使用 26.13 LTS）、Fastify 5、`node:sqlite`（WAL）、`oauth4webapi`（OIDC/PKCE，0 依赖） |
| 共享层 | `packages/shared`：领域类型、Zod 校验、CJK 字数/阅读时长工具 |
| 测试 | Vitest（API 集成 + 共享/前端工具）、生产冒烟、无头 Chrome 视觉/交互/后台流程检查 |

## 快速开始

要求 Node.js **≥ 24**（在 26.13 LTS 上开发；npm ≥ 10）。

```bash
npm install
npm run dev
```

- 前端：http://127.0.0.1:5174
- API：http://127.0.0.1:8787（Vite 代理 `/api`、`/uploads`、RSS、sitemap）
- 后台：http://127.0.0.1:5174/admin

### 首次初始化（没有默认管理员，也没有密码）

首次启动会自动建库并写入演示文章/评论/留言板数据，但**不会创建任何账户**。

1. 在服务器本机打开 `http://127.0.0.1:5174/setup`（或生产同源地址）。
2. 本机 loopback 访问可直接进入；如果从远程访问，需要一次性初始化 token，它写在 API 启动日志和 `data/setup-token`（可用 `SETUP_TOKEN` 环境变量覆盖）。
3. 配置至少一个 OAuth provider，复制页面展示的回调地址到对应平台后台。
4. 用该 provider 登录；第一个账户会被创建为 `admin` 并写入 `auth_initialized`，初始化向导永久关闭。
5. 之后其他人通过同一入口登录会自动创建普通账户，可以在 `/account` 修改昵称/头像/绑定登录方式。

本地自动化测试可以用 `ALLOW_DEV_LOGIN=1` 启动 API，然后访问 `/login` 的“本地测试登录”；该入口默认关闭、只允许 loopback，**不要在生产环境开启**。

### OAuth provider 配置要点

| Provider | 平台类型 | 需要填写 | 回调地址 / 备注 |
| --- | --- | --- | --- |
| Google | OIDC | Client ID、Client Secret | `/{origin}/api/auth/oauth/google/callback`；Google Cloud Console 创建 Web OAuth Client |
| GitHub | OAuth2 | Client ID、Client Secret | `/{origin}/api/auth/oauth/github/callback`；GitHub OAuth App，读取 verified primary email |
| Microsoft | OAuth2 | Client ID、Client Secret、Tenant | `/{origin}/api/auth/oauth/microsoft/callback`；默认 `common`，组织应用建议填 tenant ID |
| Apple | OIDC | Services ID、Team ID、Key ID、`.p8` 私钥 | `/{origin}/api/auth/oauth/apple/callback`；必须 HTTPS，需付费 Apple Developer Program |
| X | OAuth2 | Client ID、可选 Client Secret | `/{origin}/api/auth/oauth/x/callback`；PKCE；X 通常不返回 email |

`{origin}` 来自 `PUBLIC_ORIGIN`；留空时使用当前请求的 origin。生产环境建议显式设置，并确保 provider 后台登记的地址与页面展示完全一致。

**当前状态：** 仓库默认没有任何 provider 凭据，因此真实 Google/X/Apple/Microsoft/GitHub 登录需要在配置向导中填入你自己的应用后人工验证。自动化测试覆盖了 OAuth URL/PKCE/state、GitHub/X/Microsoft 的 mock profile 映射和配置加密，真实回调不依赖仓库内凭据。

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` / `PORT` | `127.0.0.1` / `8787` | API 监听地址 |
| `DATABASE_PATH` | `./data/blog.db` | SQLite 文件，相对仓库根目录 |
| `UPLOAD_DIR` | `./data/uploads` | 图片/头像上传目录 |
| `SESSION_TTL_DAYS` | `7` | 登录会话有效期 |
| `PUBLIC_ORIGIN` | 空 | OAuth 回调与 HTML 注入使用的公开 origin；留空用请求 origin |
| `AUTH_SECRET` | 空 | 加密 OAuth 密钥；留空时生成 `data/auth-secret`（0600） |
| `SETUP_TOKEN` | 空 | 固定首次初始化 token；留空时生成 `data/setup-token` |
| `ALLOW_DEV_LOGIN` | `0` | 仅限本机的开发测试登录；生产必须为 0 |
| `WEB_ORIGIN` | 空 | 前后端分域时的 CORS 来源 |
| `SITE_URL` | 空 | RSS/sitemap 绝对链接；也作为 `PUBLIC_ORIGIN` 的 fallback |
| `SEED_MODE` | `demo` | `demo`/`minimal`/`none`；均不会创建管理员 |
| `SEED_ON_EMPTY` | `1` | 空库是否写入种子 |
| `SERVE_WEB` | `0` | 为 1 时由 API 托管 `apps/web/dist` |
| `LOG_LEVEL` | `info` | pino 日志级别 |

旧的 `ADMIN_USERNAME` / `ADMIN_PASSWORD` 已移除。

## 常用脚本

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 并行启动 API 与 Vite 热更新 |
| `npm run build` | 构建 shared → API → Web |
| `npm start` | 生产模式，需先 build；`SERVE_WEB=1` |
| `npm run typecheck` | 三个 workspace 类型检查 |
| `npm run test` | 全部 Vitest：**158 个**（shared 36 + API 84 + Web 38） |
| `npm run verify` | 类型检查 + 测试 + 构建 + 生产冒烟 |
| `npm run seed:reset` | 清库重建演示数据；不会创建管理员 |
| `npm run auth:reset` | 清空账户/OAuth 配置/会话，保留文章与评论，重新进入 `/setup` |
| `npm run qa:screenshots` | 截图到 `.artifacts/screenshots/`（需要运行中的站点；后台截图需 `ALLOW_DEV_LOGIN=1`） |
| `npm run qa:admin` | 无头 Chrome 后台 E2E：登录 → 新建草稿 → API 校验 → 删除 |
| `npm run qa:admin-ux` | 后台易用性 E2E：面包屑/徽标、URL 筛选、批量操作、本地草稿恢复、离开拦截、设置子页、移动端 Drawer |
| `npm run qa:polls` | 浏览器 E2E：匿名登录门禁 → 投票/改票/多选 → 后台插入并保存投票 |
| `npm run qa:intro` | 片头关键帧、Skip、Esc、reduced-motion |
| `npm run qa:intro-continuity` | 采样开场时间线：无空白帧、进度单调、阶段顺序、标题可见、帘幕完整卸载、Skip/reduced-motion |
| `npm run qa:transitions` | 封面共享元素 / 帘幕降级 / reduced-motion |

浏览器检查依赖 Chrome/Chromium，脚本会自动查找 `CHROME_PATH`、`/usr/bin/google-chrome`、macOS/Windows 默认路径。QA 的 admin 流程需要以 `ALLOW_DEV_LOGIN=1` 启动服务；生产冒烟脚本会自行设置测试用 env。

## 留言板与分享卡

- 公开页 `/guestbook`，任何登录账户可留言、回复任意一条留言、点赞；管理员回复带有站长标记。
- 分享卡在浏览器端用 Canvas 绘制（无服务端渲染、无外部图片/CORS 依赖），使用系统字体和首字母/渐变色头像。竖版 1080×1440、横版 1200×630；下载/复制/系统分享按浏览器能力启用。
- 分享卡包含留言、最新回复、作者、日期、站点标题与 URL；不包含邮箱等私密信息。

## 文章投票

- 在后台文章编辑器工具栏点「投票」，弹窗填写问题、2–8 个选项、单选/多选后插入。一篇文章可插入多个投票；侧栏会列出正文中的投票并可编辑/删除。
- 投票以自定义 Markdown 代码块保存，JSON 可直接手写与修改：

  ```poll
  {
    "key": "p_xxxxxxxxxxxx",
    "question": "你更喜欢哪种文章节奏？",
    "allowMultiple": false,
    "options": [
      { "key": "o_xxxxxxxx", "label": "慢慢读的长文" },
      { "key": "o_yyyyyyyy", "label": "短小的随笔" }
    ]
  }
  ```

- 投票需要登录才能提交；未登录访客能看到题目和选项，但看不到票数，点击时引导登录并返回原文章。
- 同一账户对同一投票只保留最后一份票；单选改票覆盖旧票，多选提交一组成员，重新提交覆盖。
- 结果在投票后才显示：参与人数、每个选项票数和占参与人数比例；多选时比例可总和超过 100%。
- 草稿/未发布文章不能被匿名读取或投票；管理员可在后台预览。
- 移动投票块位置、改问题/选项文案会保留未变选项的票；删除选项会删除该选项票，切换单选/多选或删除整个投票块会清空对应票数。编辑器侧栏会提示删除的影响。
- 字数/阅读时长/自动摘要会忽略 `poll` 代码块；RSS 只输出摘要。

## 后台使用

- `/admin` 是独立控制台，左侧导航顶部会显示草稿数与待审评论数；手机上点顶部菜单打开 Drawer。
- 文章页筛选、搜索和页码会写入 URL，可直接分享/刷新；勾选文章后可批量发布、下架、删除。
- 编辑器会自动把未保存内容备份到浏览器本地（按文章区分）；刷新或误关后再进入会提示恢复。离开有未保存修改的编辑器会弹出拦截。
- 编辑器保存快捷键：`Ctrl/⌘ S`；顶部粘性保存栏会显示「已保存 / 未保存 / 本地备份时间」。
- 评论/留言支持线程级批量通过、拒绝、删除；筛选状态同样保存在 URL。
- 设置拆成五个子页，编辑时切换子页不会丢内容；品牌页有 Header/片头文字实时预览。最下面保存栏会显示未保存状态。
- 登录与 OAuth 是单独子页，每张 provider 卡片单独保存；OAuth secret 不回显。
- 文章编辑器中的「投票」按钮可插入/编辑 poll 块；侧栏会列出当前文章的所有投票。

## 品牌、首屏加载与电影化系统

- **品牌可配置**：后台「品牌与开场」可改站点标题、拉丁品牌字、品牌副标、片头副标题/状态行。生产 HTML 由 API 按当前设置注入 `<title>`、description、OG 与静态 Boot Splash；Header、片头、登录/初始化页、分享卡共用同一设置，不再有多处写死的站名。
- **首屏加载链**：`index.html` 内联的静态 Boot Splash（无需 JS bundle）→ React 启动层/片头 → 同尺寸布局骨架；懒加载路由有顶部 signal 进度条，后台与数据区有 HUD 骨架。

  ![静态 Boot Splash](docs/screenshots/boot.jpg)
- **片头**：每次刷新公共页完整播放约 4.4 秒；静态 Boot Splash 与 React 片头交叉淡入，片头期间预取；右下角 Skip 或 Esc 快切；`?intro=0` 关闭，`?intro=1` 强制。登录、初始化、账户、后台路径不播片头。片头品牌从服务端注入的同一份身份数据读取，慢网下不会出现默认标题闪换。
- **转场**：Data Router + View Transitions；卡片 → 文章大封面共享元素、多层斜切 wipe、场景编号；不支持 VT 的浏览器降级为 3D 帘幕。
- **滚动与交互**：Hero 逐字入场 + 指针 3D 倾斜 + 视差；Section 扫描入场；文章 H2/代码/图片 staged reveal；留言/评论与分享卡也有自己的出场。
- **动效强度**：页脚「剧场 / 克制」持久化；系统 `prefers-reduced-motion` 强制克制；`?motion=calm|theatrical` 可分享/录屏。所有大幅动效在克制模式下关闭，内容可用性不受影响。

## API 概览

响应统一为 `{ data }`（列表额外带 `meta`），错误为 `{ error: { code, message, fields? } }`。

**公开**
- `GET /api/health`、`GET /api/site`、`GET /api/tags`、`GET /api/archive`
- `GET /api/posts`、`GET /api/posts/:slug`、`GET /api/posts/:slug/related`
- `GET /api/posts/:slug/comments`、`GET /api/guestbook`
- `GET /api/polls/:key`（登录后才返回票数/比例）
- `POST /api/posts/:slug/like`、`POST /api/posts/:slug/view`
- `GET /rss.xml`、`GET /sitemap.xml`、`GET /robots.txt`

**认证 / 初始化 / 账户**
- `GET /api/auth/status`、`GET /api/auth/me`、`POST /api/auth/logout`
- `GET /api/auth/oauth/:provider/start`、`GET|POST /api/auth/oauth/:provider/callback`
- `GET /api/setup`、`POST /api/setup/session`、`PUT /api/setup/providers`
- `GET /api/account`、`PUT /api/account`、`POST /api/account/avatar`、`DELETE /api/account/providers/:provider`
- `POST /api/auth/dev-login`（仅 `ALLOW_DEV_LOGIN=1` + loopback）

**登录后互动**
- `POST /api/posts/:slug/comments`、`POST /api/comments/:id/reply`、`POST /api/comments/:id/like`、`DELETE /api/comments/:id`
- `POST /api/guestbook`
- `POST /api/polls/:key/vote`（登录；单选/多选，可改票）

**后台**（会话 + `admin` 角色，前缀 `/api/admin`）：文章 CRUD、标签、评论审核/回复、留言板、统计、设置、图片上传、OAuth provider 管理。文章点赞仍按匿名访客 Cookie 去重；评论/留言点赞按账户去重。

## 数据库与恢复

表：`accounts`、`oauth_accounts`、`auth_providers`、`sessions`、`posts`、`tags`、`post_tags`、`comments`（文章 + 留言板统一表，一层回复）、`comment_likes`、`polls`、`poll_options`、`poll_votes`、`likes`、`view_events`、`settings`、`meta`。

- 迁移 v2 移除了旧的用户名/密码 `users`/`sessions`，新建账户体系与统一评论表；文章、标签、历史评论内容会保留（历史评论以作者快照展示）。
- 迁移 v3 把旧演示库的评论自动通过默认值修正为开启（登录用户直接显示；后台仍可切回审核制）。
- 迁移 v4 新增文章投票表；文章正文里的 `poll` 代码块是投票定义来源，保存文章时同步到数据库。
- 搞不定登录配置时运行 `npm run auth:reset`，然后重新 `/setup`。它会清空账户/OAuth/会话，但保留文章与评论。
- **备份 `data/blog.db` + `data/uploads/` + `data/auth-secret`**。`auth-secret` 丢了，已保存的 provider 密钥无法解密，需要重新填。

## 部署提示

```bash
npm run build
PUBLIC_ORIGIN=https://your.domain SERVE_WEB=1 NODE_ENV=production npm start
```

1. 设置 `PUBLIC_ORIGIN`，并在各 provider 后台登记完全一致的回调地址；Apple 必须 HTTPS。
2. 生产必须关闭 `ALLOW_DEV_LOGIN`；首次初始化通过 `/setup` 和 setup token 完成。
3. 反向代理（Nginx/Caddy）将 HTTPS 域名转发到 `127.0.0.1:8787`；确保 `Host`/`X-Forwarded-Proto` 正确，或直接显式设置 `PUBLIC_ORIGIN`。
4. 修改站点身份/品牌在后台「设置 → 品牌与开场」完成；登录 provider 在「设置 → 登录与 OAuth」，两者分开保存。
5. 备份数据库、上传目录和 `auth-secret`；SQLite 使用 WAL，在线备份请包含 `blog.db-wal` 或先停服。
6. 若前后端分域，设置 `WEB_ORIGIN` 并使用 API 反向代理/同源网关。

## 验证

- **158 个 Vitest**：API 9 个文件 84 个测试（setup 安全、OAuth mock、账户/角色、文章/标签/设置/RSS/上传、评论/回复/点赞、留言板、文章投票、v1→v2/v3/v4 迁移），shared 36（含投票块解析），Web 38（后台面包屑/本地草稿工具、共享动效策略、开场时间线、分享卡排版等）
- 生产构建 + 冒烟：健康检查、站点、文章、RSS、sitemap、SPA 回退、setup status、dev login、后台鉴权、设置保存、服务端标题注入、留言板
- 浏览器：`qa:screenshots`、`qa:admin`、`qa:admin-ux`、`qa:polls`、`qa:intro`、`qa:intro-continuity`、`qa:transitions`；并在本轮 QA 中人工/脚本检查了后台面包屑/徽标、URL 筛选、批量文章/评论、编辑器本地草稿恢复与离开拦截、设置子页、移动端 Drawer，以及前台初始化页、登录页、账户页、留言板、投票登录门禁/改票/多选/分享卡、Boot Splash（禁用 JS）、开场进度单调性与揭幕标题可见性
- 截图与关键帧在 `.artifacts/screenshots/`、`.artifacts/cinematic/`、`.artifacts/transitions/`（gitignored）

## 已知限制

- 真实 OAuth 登录尚未用线上凭据验证；代码、配置向导、回调与 mock 测试完整，填入应用后可人工跑通。
- 单管理员、单站点；所有 OAuth 用户默认是普通成员，没有独立的成员管理/角色提升页面，也没有邮件通知、找回密码、评论回复通知。
- 评论/留言只做一层回复；留言板分享卡使用系统 CJK 字体，不同系统字形略有差异；头像在分享卡中为首字母/渐变色。
- 升级旧库会清空旧密码账户与会话，文章/评论内容保留；升级前请备份。
- Apple 需要付费开发者账号；X 通常没有邮箱，无法按邮箱自动合并账户，可在账户页手动绑定；Microsoft 组织应用建议配置 tenant。
- 默认自动通过登录用户的评论；可通过后台设置切回预审核。
- 后台本地草稿备份只存在当前浏览器，不跨设备同步；批量操作逐条调用 API，部分失败会汇总提示。
- 投票不设截止时间、不支持撤回单票、不公开投票人；切换单选/多选会清空该投票已有票数。

## License 与致谢

- `vendor/deyloom-react` 保留上游 MIT 许可与版权；Deyloom 的品牌名与 Logo 不在此许可范围内，按上游 `TRADEMARK.md` 处理。
- 站点界面、示例文章、留言板内容与「房子 + 拱门」标识属于本仓库的原创内容，可以按需要修改与部署。
- 感谢 DeyloomUI 提供统一的组件与动效语言。
