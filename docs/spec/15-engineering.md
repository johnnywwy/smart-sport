# 15 · 工程与部署

## 1. 仓库

- pnpm workspace + Turborepo；包：`apps/server`、`apps/worker`、`apps/web`、`packages/contracts`、`packages/domain`、`packages/config`。
- 全部 ESM；TypeScript strict；路径别名只在包内使用，跨包通过包名引用。
- Biome 2 负责 lint 与格式化。
- HeroUI Pro 为付费私有包：本地开发在用户级 `.npmrc` 配置令牌；CI 与 Docker 构建通过密钥注入（BuildKit secret），令牌不进代码库、不进镜像层；锁定精确版本。

### 当前 Web 安装方式

本项目按用户指定的 SupplyUI 安装说明，使用 `heroui-setup@1.0.4 react --auto` 下载 HeroUI React Pro。通过 `HEROUI_KEY` 环境变量注入密钥（`suweb_...`），不配置明文仓库凭据。安装步骤与当前交付边界见 `docs/DEVELOPMENT.md`。

## 2. 提交规范

- 统一用 `git cz`（commitizen + cz-git，中文交互）；commitlint 在 commit-msg 钩子校验；husky 管理钩子。
- 格式：`type(scope): 说明`，正文写“做了什么、为什么”，关联任务编号（如 `Refs: T-031`）。
- type：feat · fix · docs · style · refactor · perf · test · build · ci · chore · revert。
- scope：server · worker · web · contracts · domain · db · deploy · docs · 以及规格编号（如 `spec-05`）。
- 一个提交只做一件事（对应 TASKS 中的一个任务或其中一个可独立验证的部分）。
- pre-commit：对暂存文件运行 Biome；pre-push：类型检查 + 受影响包单测。

## 3. 前后端协作

- **契约先行**：每个接口先在 `packages/contracts` 写 Zod schema（请求、响应、错误码）和示例数据，单独提交（`feat(contracts): …`），评审通过后前后端并行开发。
- **前端 Mock**：MSW 根据契约与示例数据提供 Mock 接口；`VITE_MOCK` 可按接口前缀开关，后端就绪一个就切换一个。
- **联调规则**：前后端出现不一致时，只能通过修改契约解决，修改契约要同时通知两端。
- **切片完成定义**：后端集成测试通过、前端页面完成并接真实接口、切片 Playwright 冒烟通过、种子数据可演示、相关规格已更新（见 TASKS“前后端同步推进”）。
- **后端任务合并后的检查**：负责人检查对应切片的前端任务是否可以开始或从 Mock 切换到真实接口。

## 4. Drizzle 使用约定

Drizzle 中文资料较少，以下写法作为团队标准，新人照此编写。

| 场景       | 约定                                                                                                      |
| ---------- | --------------------------------------------------------------------------------------------------------- |
| 平台库查询 | 注入 `DRIZZLE`（默认数据源），表从 `schema/public.ts` 导入                                                |
| 学校库查询 | 只能通过 `const { db, t } = await tenant.forSchool(schoolId)`；禁止手写 schema 名，禁止 `SET search_path` |
| 数据范围   | 列表查询必须 `.where(and(条件, scopeFilter(t, 权限码)))`；代码评审时检查                                  |
| 事务       | `db.transaction(async (tx) => …)`；同数据源内跨 public 与学校库写入用同一个 tx；跨数据源写 outbox         |
| 乐观锁     | 更新统一用仓储基类的 `updateWithVersion`，条件含 `version`，影响 0 行抛 90002                             |
| 软删除     | 默认查询经基类自动加 `isNull(deletedAt)`；需要包含已删除数据时显式调用 `withDeleted()`                    |
| 迁移       | public 与学校库迁移都是手写 SQL 文件（学校库用 `__SCHEMA__` 占位），文件名 `NNNN_说明.sql`，只增不改      |
| 类型       | 查询结果类型由 Drizzle 推导；对外返回前用 contracts 中的响应 schema 转换，不直接返回表行                  |
| 原生 SQL   | 只能用 `sql` 模板（自动参数化），禁止字符串拼接                                                           |
| 版本       | 锁定精确版本；升级前阅读更新日志并跑完整测试                                                              |

表定义可展开 `commonColumns()`，并在手写 SQL 迁移中同步列定义。ID 由 Drizzle 生成 UUID v7，初始版本为 0。仓储接收数据库或事务，读写均要求调用方提供数据范围条件。更新及软删除原子递增版本，同时写入更新时间与操作身份。调用方应先处理资源可见性，带版本写入影响零行统一返回 90002。`withDeleted()` 返回只读查询入口，仍要求提供数据范围条件。

## 5. 测试

| 层       | 工具                                              | 要求                                                            |
| -------- | ------------------------------------------------- | --------------------------------------------------------------- |
| 纯函数   | Vitest                                            | domain 包覆盖率 ≥ 90%                                           |
| 接口集成 | Vitest + Testcontainers（真实 PostgreSQL、Redis） | 每个接口至少一个成功与一个权限失败用例                          |
| 隔离     | 专用测试套件                                      | 跨学校、跨部门、教师班级、代理商授权撤销                        |
| 端到端   | Playwright                                        | 登录 → 选择组织 → 选择模块 → 模块工作台；学校开通向导；导入学生 |

**当前落地（T-180，2026-12-11）**：正式工程为根目录 `playwright.config.ts` + `tests/e2e/main-flow.spec.ts`（依赖 `@playwright/test` 精确锁定 1.65.0），覆盖登录、选择模块、平台工作台、试用开通六步、新管理员改密进入新学校、行政班与学生导入及学生列表断言；前置当前学年通过“学年学期”页面真实新建并设为当前，不直写数据库。隔离跑法 `pnpm test:e2e:managed`（`E2E_MANAGED_STACK=1`）由 `scripts/e2e-stack.sh` 拉起一次性空栈（独立端口与 Compose 项目 `smart-sport-e2e`，随机进程内凭据，结束按项目名回收容器与卷），本地已真跑 1 项通过（约 1.2 分钟）；连已起好的开发栈跑法为 `pnpm test:e2e`。CI 已在 `ci.yml` 新增 `e2e` job（仅 PR 与 main），云端实际通过状态以 GitHub Actions 运行记录为准，本地通过不冒充云端通过。

## 6. CI

```
install → biome → typecheck → unit → integration（Testcontainers）→ isolation → build → 依赖与镜像漏洞扫描 → 推送镜像
```

任何一步失败阻断合并。

**当前实际（2026-12-11，`.github/workflows/ci.yml`）**：install → HeroUI Pro 安装 → 依赖声明未被改写检查 → biome 与 UI 控件检查 → 依赖方向 → typecheck → unit → build；与之并行的独立 job 有后端集成测试（Testcontainers，只在 PR 与 main 运行）、端到端主流程 `e2e`（T-180，自备隔离空栈，只在 PR 与 main 运行，失败上传截图与报告）、后端镜像漏洞扫描（T-183）。隔离专项套件已在本地集成测试覆盖。

**集成测试进 CI（T-186，2026-11-18 确认提前）**：

| 项           | 做法                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------- |
| 位置         | `ci.yml` 里单独一个任务，和现有检查并行                                                           |
| 触发         | 只在 PR 和 main 分支运行；普通分支的推送只跑现有的快速检查，节省 Actions 额度                     |
| 内容         | 构建 config、contracts、domain、server，运行 `pnpm --filter @smart-sport/server test:integration` |
| 密钥         | 不安装 HeroUI Pro，任务里不出现 `HEROUI_KEY`                                                      |
| 镜像         | PostgreSQL 18.6（复用 T-185 常量）、Redis 和本地源码构建的 MinIO 镜像做缓存                       |
| 合并         | 设为必需检查，失败不能合并                                                                        |
| 不稳定的测试 | 不配置自动重跑；偶发失败要修测试或修代码                                                          |

推送镜像仍未接入；隔离测试套件与漏洞扫描已按 T-56/T-183 接入。在 T-186 完成之前：

- 涉及数据库、权限或数据范围的提交，汇报里必须写明本地运行的集成测试命令和结果（AGENTS 第 8 节）。
- 不能把“CI 通过”当作集成测试通过。

## 7. 环境

| 环境        | 说明                                             |
| ----------- | ------------------------------------------------ |
| development | 本地；默认密码 `123456`；`seed-demo` 可用        |
| test        | CI 与测试服务器；默认密码 `123456`；自动重建数据 |
| production  | 禁止默认密码；必须配置全部密钥；关闭 `/api/docs` |

配置由环境变量注入，启动时用 Zod 校验，缺失即启动失败。

## 8. 部署

Docker Compose 服务：postgres、redis、minio、migrate（一次性）、server × N、worker、web（Nginx）。

发布顺序：构建镜像 → migrate（public 迁移 → 菜单与内置角色同步 → 学校库增量迁移）→ 滚动更新 server、worker → 更新 web。

**不停机规则（先加后删）**：

1. 版本 N：只新增列 / 表，新旧代码都能运行。
2. 版本 N+1：代码不再使用旧列。
3. 版本 N+2：删除旧列。

server 收到 SIGTERM 后停止接收新请求，处理完进行中的请求再退出（最长 30 秒）。

**生产编排（T-181，2026-12-10）**：`deploy/production/` 提供一条命令部署——`docker compose --env-file .env.production -f deploy/production/compose.yaml up -d --build`。其中 migrate 为一次性服务，依次执行 public/outbox 迁移、学校库增量迁移、目录同步与区划导入，完成后才放行 server/worker；server 与 worker 分镜像、非 root 运行；前端镜像的 HeroUI 密钥走 BuildKit secret，禁止写入镜像层或仓库；生产环境关闭 OpenAPI。每日备份脚本 `deploy/production/backup.sh` 用 pg_dump 自定义格式并校验 `pg_restore --list`，保留 7 天，异地存放由部署方把备份目录挂到异地存储后调用。

**漏洞扫描（T-183，2026-12-10）**：工程检查 job 在安装锁定依赖后跑 `pnpm audit:prod`（`pnpm audit --prod --audit-level=high`），高危及以上直接阻断合并；镜像扫描 job 单独构建后端 server/worker 镜像并用 Trivy（固定版本 0.58.2）以 `--severity HIGH,CRITICAL --exit-code 1 --ignore-unfixed` 扫描，同样高危阻断。前端镜像走 BuildKit secret 单独构建，不在这个 job 里扫，发布时按同一口径扫。

**试运行形态**：`deploy/host/` 是一台服务器上的试运行部署（systemd 运行 server、worker、Nginx；Redis、MinIO 用容器；PostgreSQL 用服务器共享实例）。它不替代上面的 Compose 生产编排，也不算 T-181 完成。`deploy/host/` 只放本项目需要的文件，已有的服务器运维脚本保持现状（见 REVIEW R-05），以后新增的部署文件只放本项目需要的内容。

**数据库版本**：统一为 PostgreSQL 18.6（2026-11-18 确认）。开发容器（`deploy/compose.dev.yaml`）、集成测试的 Testcontainers 镜像、生产必须是同一个小版本：

- 开发和测试用官方 `postgres` 镜像的 18.6 alpine 版本，精确标签已在 T-185 锁定为 `postgres:18.6-alpine3.23`。
- 镜像标签只在 `deploy/compose.dev.yaml` 声明；测试辅助模块 `tests/helpers/postgres-image.ts` 读取并导出 `POSTGRES_IMAGE`，各测试文件引用它，不再各自写死。
- 生产升级小版本时，先在开发和测试里换成同一版本跑完整集成测试，再升生产。升级大版本要单独评审。
- T-185已切换本地与测试到18.6：使用新卷和18官方父目录挂载，旧17卷保留；已有数据先逻辑备份，再恢复到18空库。此处不表示已执行生产升级。

## 9. 备份

- 每日 03:00 `pg_dump` 全库（自定义格式），`pg_restore --list` 校验，本地保留 7 天，
  存放到数据库服务器以外的存储（T-182）。脚本：`deploy/production/backup.sh`，
  支持 `BACKUP_DIR` 本地目录、`BACKUP_OFFSITE_DIR` 异地已挂载目录或
  `BACKUP_OFFSITE_CMD`·同步命令（二选一，失败即报错不静默）；
  定时配置见 `deploy/production/systemd/`（每日 03:00）。
- 恢复演练脚本 `deploy/production/backup-restore-check.sh`：恢复到一次性空库，
  校验 `pg_restore` 退出码与 public 表数量/迁移条数，校验完自动清理容器。
  2026-12-10 已在本地开发库真实跑通（备份 536K、`pg_restore --list` 737 条、
  恢复后 public 表 56、迁移 54）。MinIO 文件（导入文件、导出结果）同样需要备份，
  与数据库备份放在一起做版本化同步。
- 试运行服务器目前只有本机备份，不满足上一条；放进真实学校数据前必须按
  `deploy/production/systemd/README.md` 把异地目录真正挂好并跑一段时间的
  `systemctl list-timers` 校验；生产编排的每日定时同理需在服务器上启用后才算满足。
- 完整恢复方案（跨可用区容灾、MinIO 与数据库联动恢复）不在 M1。

## 10. 可观测（P1 为主）

- M1：pino 结构化日志（含 traceId、identityId、schoolId）；`/health/live`、`/health/ready`。
- P1：@nestjs/observe + OpenTelemetry 链路与指标；前端错误上报；运维面板（队列、学校库迁移状态、失败任务重试）；功能开关。

前端错误上报（T-194，2026-12-11）：全局错误边界兜渲染异常并提供重试/刷新入口，
窗口错误与未捕获 Promise 由全局监听静默上报；上报经 `POST /api/v1/client-errors`
（登录态可选，公开路由）按内容指纹去重累加，服务端对消息与栈二次脱敏后落
`client_errors`，日志只记类型/路由/去重标记。前端同会话相同错误先本地去重，
上报失败不重试、不弹窗、不阻断主流程。

运维面板（T-192，2026-12-10）：系统管理下 “平台运维” 菜单（`system:ops:view/update`，
仅公司身份）。概览聚合队列死信数、待处理学校库数与失败任务数；死信列表跨数据源
只回主题、学校、次数与时间，不带事件载荷；学校库迁移状态仅列 provisioning/failed。
死信重置（`POST /api/v1/ops/queue-failures/:datasource/:id/retry`）只把终态失败事件
放回 pending 并清零次数，仍由 outbox 调度按退避重新投递，不改载荷；
迁移重试（`POST /api/v1/ops/tenant-migrations/:schoolId/retry`）复用单校迁移入口，
先校验登记状态（仅 provisioning/failed）与版本，失败保留登记。两类重试均需
`system:ops:update` 并写 `ops.*` 审计；失败任务本体仍在任务中心处理。

## 11. 验收标准

- 新开发者按 README 两条命令可在本地跑起全部服务。
- 不符合规范的提交信息被 commit-msg 钩子拒绝。
- 生产配置缺少任一密钥时服务拒绝启动。
- 滚动发布期间持续请求无 5xx。

- 功能开关（T-191）：`feature_toggles` 按全局、学校、组织三级存行（迁移 0059），最具体层级优先、无行默认开启；`system:feature-toggle` 管理（仅公司身份），不能关停开关管理本身。关闭后导航过滤该功能菜单，`PermissionGuard` 经 `FEATURE_TOGGLE_POLICY` 在权限通过后按 `app:feature` 与目标学校/当前组织解析并返回 13007；登录、健康检查不受影响。内置角色经目录同步自动纳入新功能。
