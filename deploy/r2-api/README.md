# AFFiNE 私有 R2 API

需要 Node.js 22 或更新版本和一个私有 R2 或 AWS S3 桶。初次部署时在此目录运行 `npm ci`。

| 环境变量                      | 示例或含义                                                                                                        |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `AFFINE_S3_ENDPOINT`          | `https://<account-id>.r2.cloudflarestorage.com`                                                                   |
| `AFFINE_S3_REGION`            | R2 使用 `auto`，AWS S3 使用桶所在区域                                                                             |
| `AFFINE_S3_BUCKET`            | 私有桶名                                                                                                          |
| `AFFINE_S3_ACCESS_KEY_ID`     | 仅用于该桶的访问密钥 ID                                                                                           |
| `AFFINE_S3_SECRET_ACCESS_KEY` | 对应的秘密密钥                                                                                                    |
| `AFFINE_WEB_ORIGIN`           | `https://notes.example.com`                                                                                       |
| `AFFINE_SESSION_SECRET`       | 至少 32 字节的随机值，可以用 `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` 生成 |
| `PORT`                        | 可选，默认 `3011`                                                                                                 |

初始化时另设 `AFFINE_ADMIN_LOGIN`、`AFFINE_ADMIN_PASSWORD`（至少 12 字符）和可选的 `AFFINE_ADMIN_NAME`，运行 `npm run admin`。随后从服务配置移除这三个变量。账号名支持 3–64 位小写字母、数字、点、下划线和连字符。

运行 `npm start`。将 API 配置为 HTTPS，例如 `https://api.notes.example.com`。网页和 API 应位于同一主域，浏览器用 HttpOnly Cookie 保持登录。可以访问 `/health` 检查进程状态。本地调试时，网页和 API 都使用 `localhost`，保持相同的主机名。

登录限制由单个 API 进程维护。部署在公网时，在 API 入口对 `POST /v1/login` 配置按来源限流。同步通过 API 读写私有桶，单文档上限为 16 MiB，单附件上限为 64 MiB。若使用反向代理，其请求大小和超时应支持这些操作。

初次登录后，从网页右下方打开「账号管理」。管理员可以查看实际存储字节数、下载单个原始对象、修改账号或停用后清空其云端资料。清空资料会更新账号的数据命名空间，旧的离线缓存无法自动重新上传。用户设备上的旧离线缓存由本机浏览器管理。

运行 `npm test` 可测试权限、账号生命周期和条件写入。测试使用内存对象存储。
