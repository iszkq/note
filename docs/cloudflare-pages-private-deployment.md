# AFFiNE 私有账号与 Cloudflare Pages 部署

Pages Functions 在同一 Pages 项目内提供 `/v1/*` API，R2 binding 访问私有桶。部署不需要单独的 Node API 主机，也不需要把 R2 S3 密钥交给网页。

## Cloudflare 网页控制台

1. 确认 R2 桶保持私有。无需创建 S3 API Token，因为 Pages Function 使用 Cloudflare 内部 R2 binding。
2. 把二开仓库推送到 GitHub。在 Cloudflare Dashboard 打开 **Workers & Pages → Create application → Pages → Connect to Git**，选择该仓库。
3. 构建设置使用 None 框架预设，根目录留空。AFFiNE 原生模块需要 Rust，因此构建命令先安装仓库锁定的 Rust 工具链，再构建 Web 应用：

   ```sh
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain 1.97.1 && . "$HOME/.cargo/env" && yarn install --immutable && yarn affine @affine/native build && yarn affine @affine/web build
   ```

   输出目录为 `packages/frontend/apps/web/dist`。Pages Functions 使用仓库根目录的 `functions/`。Yarn 的 peer dependency 警告目前不是这次失败的原因。
4. 在 **Settings → Bindings → Add → R2 bucket** 添加 R2 binding。变量名填写 `AFFINE_BUCKET`，选择私有桶，保存并重新部署。
5. 在 **Settings → Variables and Secrets** 添加 Production secret `AFFINE_SESSION_SECRET`，值使用至少 32 字节随机密钥。该值只在服务端使用。
6. 首次部署时临时添加 `AFFINE_ADMIN_LOGIN`、`AFFINE_ADMIN_PASSWORD` 和可选的 `AFFINE_ADMIN_NAME`。第一次 API 请求会在 R2 初始化管理员。确认能登录后移除这三个变量并重新部署。管理员账号记录会保留在桶内。
7. 在同一设置页添加构建变量 `AFFINE_R2_API_URL`，值填写最终网站的完整 origin，例如 `https://notes.example.com`。这是同源 API 地址，不要附加 `/v1`。添加或修改后重新部署。
8. 在 Pages 项目的 **Custom domains** 添加你的域名并等待 HTTPS 状态生效。Pages Functions 和静态网页使用同一域名。
9. 在 Cloudflare 的 **Security → WAF → Rate limiting rules** 为 `POST /v1/login` 添加按来源 IP 限速规则，避免大量来源轮流尝试密码。
10. 访问 `https://你的域名/health` 检查健康状态，再打开网站登录。管理员登录后创建普通账号，检查创建工作区、文档同步和附件上传。

## 本地测试

在仓库根目录运行 `node --test deploy/r2-api/pages.test.mjs deploy/r2-api/routes.test.mjs`。测试使用内存 R2 模拟，不会访问你的 Cloudflare 桶。

## 账号迁移

原 Node API 使用 scrypt 存储密码，Pages Functions 版本使用 Web Crypto PBKDF2。切换时用原管理员登录名设置临时 `AFFINE_ADMIN_LOGIN`，并将 `AFFINE_ADMIN_PASSWORD` 设为新密码。首次 API 请求会保留管理员 ID 和工作区，只升级密码并使旧会话失效。管理员登录后，为其他原有账号逐个重设密码，再移除临时初始化变量。工作区与文档对象布局保持兼容。
