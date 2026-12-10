# 生产部署（T-181）

一条命令拉起全部服务：PostgreSQL、Redis、MinIO、一次性 migrate、API、worker、Nginx 前端。

## 前置

- Docker + Compose v2，构建机能访问 npm registry 与 HeroUI 授权下载。
- 准备 `.env.production`（模板 `.env.production.example`）和 HeroUI 构建密钥文件，二者都不进 Git。

## 一条命令部署

在仓库根目录执行：

```sh
cp deploy/production/.env.production.example .env.production
# 填写 .env.production 的真实密钥；把 HeroUI 密钥写入模板中 HEROUI_KEY_FILE 指向的文件（0600）
mkdir -p .secrets && chmod 600 .secrets/heroui-key
docker compose --env-file .env.production -f deploy/production/compose.yaml up -d --build
```

启动顺序由 Compose 健康检查保证：postgres/redis/minio 就绪 → migrate 一次性执行
`migrate-cli`（public/outbox 迁移 + 学校库增量迁移）、`catalog:sync`（菜单与内置角色同步）、
区划导入 → server/worker 放行 → web 等 server 健康后对外。

发布前先备份（见 `deploy/host/backup.sh` 的同款思路）；迁移只向前兼容，不执行降级，
回滚只回滚代码镜像，不删库。

## 文件说明

| 文件                 | 说明                                                                                                              |
| -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `Dockerfile.backend` | server/worker 共用构建，`target: server` 与 `target: worker` 分别出镜像；非 root 运行，保留迁移与区划种子相对路径 |
| `Dockerfile.web`     | 前端构建（HeroUI 密钥走 BuildKit secret，不进镜像层）+ Nginx 运行镜像                                             |
| `nginx.conf`         | 安全响应头、上传 21MiB 放宽、`/api` 与 `/health` 同域反代；CSP 哈希发布时按实际产物更新                           |
| `compose.yaml`       | 生产编排：后端网络内网隔离，仅 web 对外暴露 `WEB_PORT`                                                            |

注意：生产默认关闭 OpenAPI 文档（代码逻辑：仅 development 挂载），缺任一密钥时服务拒绝启动校验，
不会静默降级。MinIO 签名下载链接的 Host 问题沿用试运行说明，公网下载需浏览器可达的 S3 入口。

## 每日备份与异地（T-182）

在服务器上启用生产编排后，每日备份脚本 `backup.sh` 负责 `pg_dump`、
校验与保留 7 天；把异地存储挂载到 `BACKUP_OFFSITE_DIR` 的目录，
或给 `BACKUP_OFFSITE_CMD` 设置同步命令（如 `rclone copy "$BACKUP_FILE" remote:bucket/`），
定时用 systemd timer（模板与说明见 `systemd/` 目录）。恢复演练用
`backup-restore-check.sh`，先实际恢复一遍再相信备份。
