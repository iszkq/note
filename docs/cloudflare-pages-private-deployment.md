# AFFiNE 私有账号与 Cloudflare Pages 部署

Pages Functions 在同一 Pages 项目内提供 `/v1/*` API，R2 binding 访问私有桶。部署不需要单独的 Node API 主机，也不需要把 R2 S3 密钥交给网页。

## Cloudflare 网页控制台

1. 确认 R2 桶保持私有。无需创建 S3 API Token，因为 Pages Function 使用 Cloudflare 内部 R2 binding。
2. 把二开仓库推送到 GitHub。在 Cloudflare Dashboard 打开 **Workers & Pages → Create application → Pages → Connect to Git**，选择该仓库。
3. 构建设置使用 None 框架预设，根目录留空。Cloudflare Pages 会先自动安装 Yarn 依赖。构建命令填写 `yarn workspace @affine/templates build && yarn affine @affine/web build`（仓库默认禁用安装脚本，需先生成模板资源）。Web 应用不依赖桌面端的 `@affine/native`，因此无需在 Pages 上安装 Rust、CMake 或编译原生模块。输出目录为 `packages/frontend/apps/web/dist`，Pages Functions 使用仓库根目录的 `functions/`。
4. 在 **Settings → Bindings → Add → R2 bucket** 添加 R2 binding。变量名填写 `AFFINE_BUCKET`，选择私有桶，保存并重新部署。
5. 在 **Settings → Variables and Secrets** 添加 Production secret `AFFINE_SESSION_SECRET`，值使用至少 32 字节随机密钥。该值只在服务端使用。
6. 首次部署时临时添加 `AFFINE_ADMIN_LOGIN`、`AFFINE_ADMIN_PASSWORD` 和可选的 `AFFINE_ADMIN_NAME`。第一次 API 请求会在 R2 初始化管理员。确认能登录后移除这三个变量并重新部署。管理员账号记录会保留在桶内。
7. 在同一设置页添加构建变量 `AFFINE_R2_API_URL`，值填写最终网站的完整 origin，例如 `https://notes.example.com`。这是同源 API 地址，不要附加 `/v1`。私有 R2 构建默认从本站加载前端资源；如已有 `PUBLIC_PATH` 覆盖，请确保是 `/` 或本站正确的资源路径。添加或修改后重新部署。
8. 在 Pages 项目的 **Custom domains** 添加你的域名并等待 HTTPS 状态生效。Pages Functions 和静态网页使用同一域名。
9. 在 Cloudflare 的 **Security → WAF → Rate limiting rules** 为 `POST /v1/login` 和 `POST /v1/shared/*` 添加按来源 IP 限速规则。分享密码在单个运行实例内限速；公网部署还应在入口限速。
10. 访问 `https://你的域名/health` 检查健康状态，再打开网站登录。管理员登录后创建普通账号，检查创建工作区、文档同步和附件上传。

## 账号与存储

- 管理员创建账号时，初始密码最少 8 个字符。管理员可在「设置 → 账号管理」查看全站存储和每个账号的数据；尚未创建工作区时，也可在首页直接进入「账号管理」。
- 用户从「设置 → 我的账号与存储」查看个人用量，也可用当前密码验证后修改登录名、显示名和密码。变更登录名不迁移数据，旧登录名停止用于登录；变更登录名或密码会使其他设备的会话失效。个人用量只统计本账号已同步的文档对象、附件和分享快照，不包含浏览器离线缓存。

## 页面分享与文件夹编辑密码

已有站点重新部署网页和 Pages Functions 即可，不需要新桶或新增环境变量。确保直接打开 `/shared/<链接编号>` 会进入网页应用（保留 Pages 的 SPA 回退），并且没有用 Cloudflare Access 等额外登录策略拦截访客分享路由及对应的 `/v1/shared/*`。账号、工作区和管理 API 仍然需要登录。不要缓存 `/v1/shared/*`。

- 文档右上角点「分享」，选择是否设置访问密码，再点「发布页面」。访客只读且不必拥有账号；设置了密码时，验证成功前不会返回标题和内容。可以更新密码或取消分享；取消后旧链接失效。分享面板显示快照更新状态，失败后系统会重试。原文成功同步到 R2 后，打开的工作区在前台会自动覆盖更新同一份分享快照；分享面板会显示“等待同步 / 正在更新 / 已更新 / 更新失败”，链接和密码不变。离线、关闭应用、切换到其他工作区或页面在后台时，更新会推迟到回到该工作区、前台恢复且同步成功后。分享保留常用排版和支持的内嵌图片；数据库的日历和看板会以只读静态预览展示，仅包含当前文档中的记录，不包含工作区其他日程；受支持的 YouTube 和哔哩哔哩链接可作为受限播放器展示，播放时由访客直接连接视频平台。支持的私有音视频附件会显示在正文对应位置，通过该分享的权限读取 R2 原文件，不复制媒体文件；旧版快照在自动更新前仍可能显示在正文下方。其他附件下载和未列出的外部嵌入暂不支持。
- 文件夹菜单点「设置编辑密码」。直接打开此文件夹或下级文件夹归档的文档，以及通过文档链接、收藏、预览打开它时，编辑器都先验证密码。修改或移除锁需要当前密码；同一文档归档在多个上锁文件夹里时，需要验证相应的密码。此功能是应用内的编辑锁，不是账号权限、文件加密或对设备离线缓存及导出文件的保护。
- 主文档分享也包括正文引用、文档卡片和可见日历／看板条目引用的同工作区文档。点击会打开只读浮层；关联文档和媒体沿用主链接的访问密码，取消主分享后不能再获取关联内容。分享前请检查这些引用指向的内容。关联文档有自己的快照预览，不会生成独立公开链接；整个分享最多 50 篇文档（含主文档），快照合计不超过 8 MiB。字体、字号或关联内容发生变化后，前台同步会覆盖现有快照，不保留版本副本。内置页面字体从站点静态资源加载，自定义系统字体在访客设备没有安装时使用后备字体。

- 访问密码和编辑密码至少 8 个字符，最多 256 字节。分享时请勿复用账号密码。用无痕窗口验证无密码和有密码两种分享场景，再验证取消后旧链接不能打开。

## 本地测试

在仓库根目录运行 `node --test deploy/r2-api/pages.test.mjs deploy/r2-api/routes.test.mjs`。测试使用内存 R2 模拟，不会访问你的 Cloudflare 桶。

## 账号迁移

原 Node API 使用 scrypt 存储密码，Pages Functions 版本使用 Web Crypto PBKDF2。切换时用原管理员登录名设置临时 `AFFINE_ADMIN_LOGIN`，并将 `AFFINE_ADMIN_PASSWORD` 设为新密码。首次 API 请求会保留管理员 ID 和工作区，只升级密码并使旧会话失效。管理员登录后，为其他原有账号逐个重设密码，再移除临时初始化变量。工作区与文档对象布局保持兼容。
