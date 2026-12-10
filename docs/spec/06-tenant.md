# 06 · 学校库（租户）

## 1. 目标

每所学校一个独立 schema；开通、迁移、停用、导出、销毁全过程可控；业务代码只能通过 TenantService 访问学校数据。

## 2. 数据

**school_tenants**

| 字段           | 说明                                                                          |
| -------------- | ----------------------------------------------------------------------------- |
| school_id      | 主键                                                                          |
| schema_name    | `school_` + 学校 UUID 去横线（32 位小写十六进制），唯一                       |
| datasource     | 数据源 key，默认 `default`                                                    |
| schema_version | 已执行到的学校迁移版本                                                        |
| status         | `provisioning` · `active` · `failed` · `suspended` · `archived` · `destroyed` |
| last_error     | 最近一次失败原因                                                              |

登记表同时带创建、更新、操作者、软删除和乐观锁公共字段，以`school_id`作为主键。数据库约束同时校验schema名白名单以及与学校UUID的对应关系；应用层在构造Drizzle表对象前再次校验。

缓存一致性（T-060）：`public.tenant_registry_revision`保存单调版本。登记增改删及组织类型、状态、软删除变更通过数据库触发器在同一事务推进版本；每次`forSchool`校验已提交版本，变化时清空本进程缓存。登记与版本在一个查询快照读取，回滚不推进版本。缓存最多1000所学校，缓存命中仍检查数据库版本，不用TTL延迟停用生效。

数据源配置：环境变量 `DATABASE_URL`（default）与 `EXTRA_DATASOURCES`（JSON，`{ "ds_hz": "postgres://…" }`）。

## 3. 组件

| 组件                                | 职责                                                                                               |
| ----------------------------------- | -------------------------------------------------------------------------------------------------- |
| `DataSourceRegistry`                | 按 key 管理连接池与 Drizzle 实例                                                                   |
| `TenantService.forSchool(schoolId)` | 查 `school_tenants`（缓存），校验 `active`，返回 `{ db, t }`；`t` 是按 schema 名生成并缓存的表对象 |
| `TenantMigrator`                    | 按版本执行学校迁移；迁移 SQL 用 `__SCHEMA__` 占位                                                  |
| `provision` 任务                    | 开通：登记 → 建 schema → 执行全部迁移 → active                                                     |

## 4. 规则

1. schema 名只由系统生成，拼接前用 `^school_[0-9a-f]{32}$` 校验；不切换 `search_path`。
2. 开通在 worker 中执行；建 schema 与全部迁移在一个事务内，失败则状态为 `failed` 并记录原因，可重试。
3. 发布时 migrate 任务先迁 public，再逐校增量迁移；用 `pg_advisory_lock` 防并发；学校多时分批并发（默认 10 所一批），单校失败不阻塞其他学校，失败名单进入运维面板。
4. 学校迁移必须向后兼容（先加后删，见 spec 15）。
5. 学校库不建引用 public 的外键，只存 id。
6. 状态与访问：

| 状态                  | 后台访问                            |
| --------------------- | ----------------------------------- |
| active                | 正常                                |
| suspended（服务停用） | 只允许学校管理员登录导出（spec 07） |
| archived              | 不可访问，数据保留                  |
| destroyed             | schema 已删除，仅保留登记与审计     |

7. 学校迁移文件放在 `apps/server/migrations/school/`，命名和 public 一样是 `NNNN_说明.sql`，版本号独立编号；每个学校 schema 里有自己的迁移记录表。
8. 学校库在非默认数据源时，“建 schema + 全部迁移”的事务只在目标数据源里；`school_tenants` 在 public，状态在事务提交后单独更新。开通任务可以重跑，重跑时先看目标数据源里的迁移记录，不靠 `school_tenants` 判断是否已开通。
9. 开发与测试环境提供命令：为指定学校开通，以及为所有还没有学校库的学校补开通。生产环境禁用这两个命令，生产开通只走向导（spec 14）。
10. 销毁前必须完成“全量导出并交付”的待办确认，执行人需有 `platform:subscription:approve`，且不能是发起销毁的人，写审计。
11. 同一数据源内跨 public 与学校库的写入放在同一事务；跨数据源走 outbox（spec 11）。每个数据源各有 public.outbox_events，与本地学校业务共用事务；投递基础设施采用独立迁移，不向独立学校库复制平台表。

T-060只提供内部基础设施入口，没有新增HTTP接口。学校库尚未自动开通时由T-061/T-062执行迁移与开通；T-090已扩展九张学校业务表工厂。`forSchool`只检查学校与登记是否可用，不代替T-053的身份权限、代理商授权和学校服务守卫；已获取的事务应由调用方在相应业务边界重新鉴权。

### 4.1 学校迁移执行（T-061）

- `pnpm db:migrate`先执行public迁移，再由`TenantMigrator.migrateAll()`处理未删除、已启用学校的active/failed登记。默认每批10校，可选1–10；批内逐校隔离错误，返回全部结果，任何失败使发布命令以非零状态退出。provisioning、suspended、archived、destroyed及停用/删除组织不参与，不能借迁移恢复服务状态。
- 单校重试使用内部`migrateSchool(schoolId)`。不存在、非学校或不可迁移登记返回90004；未建schema明确提示重试开通，不自动建库。T-062实现开通，T-192实现运维展示与操作，本任务不新增HTTP接口。
- 每校`_migrations`记录版本、文件名、原始SQL文件的SHA-256与执行时间。已应用历史必须与当前文件的有序前缀完全一致，修改、删除或插入历史迁移均拒绝；schema替换不影响校验和。单校所有待执行DDL与迁移记录同事务回滚，不留下部分版本。
- 公库每校会话级advisory lock覆盖迁移和登记更新；目标库事务级advisory lock保护DDL与历史记录。锁名源于经校验的学校UUID/schema，连接释放前解锁，异常连接丢弃。原生SQL仅用于内部迁移基础设施，业务查询仍只走TenantService。
- 默认数据源的DDL、历史与成功登记同事务；非默认数据源先提交目标库，再提交公库登记。登记写入失败后重跑以目标历史为准，补齐schema_version与active状态，不重复执行DDL。正常迁移不改变登记版本时不更新，避免幂等发布使业务缓存无意义失效。
- 失败回滚后以原登记版本条件写入failed及固定安全原因，递增version并更新updated_at；如已被停用、删除或发生并发版本变化，不覆盖新状态。公库本身故障导致无法写入失败名单时，返回`failureRecorded=false`并由发布命令明确输出，不谎报已记录，不透出原始SQL、连接地址和数据库错误。
- `applySchoolMigrations`只在调用方事务内执行，供T-062将建schema与全量迁移放入同一事务。学校目录已有T-090业务表迁移0001，一次创建九张学校业务表。

### 4.2 学校开通执行（T-062）

- 内部`school-provision`队列消费`provision`任务，载荷只接受学校UUID和可选数据源key，不接受SQL、目录、schema名或连接串。worker从server公开入口复用同一开通执行器；消费者并发5，失败只持久化安全文案。
- 校验启用、未删除学校后持久化provisioning登记，再在目标事务创建schema和执行全部迁移。与增量迁移使用相同学校锁。默认数据源的DDL、成功登记及成功审计同事务；非默认库先提交目标，再提交登记与审计，中断重试以目标迁移历史恢复。重复开通不重复DDL或成功审计；失败登记与失败审计同事务。
- 已有登记沿用其数据源，不能通过开通任务迁库；非学校、停用/删除组织和软删、suspended、archived、destroyed登记拒绝开通。不改变已有服务状态，不创建学校业务数据或订阅。
- 开通成功记`tenant.provision`，失败记`tenant.provision.failed`。开发命令属于系统维护，操作账号/身份留空，不伪造用户；T-142向导事件执行已带真实发起账号、身份及公司上下文，成功/失败审计归属实际发起人。迁移在学校行锁之前持有权限修订屏障，统一与向导和启停组织的锁顺序。生产HTTP开通仅由向导提交并通过可靠事件执行。
- 开发/测试命令`pnpm tenant:provision <学校UUID> [--datasource 数据源key]`及`pnpm tenant:backfill`均投递同一队列并等待worker结果。每任务最多3次指数退避，等待120秒超时只报告未确认成功，不宣称取消；worker必须另行运行。生产、缺失或未知NODE_ENV在建立连接之前拒绝。
- 补开通处理未登记或provisioning/failed的有效学校，跳过active及所有停用/删除/归档/销毁对象；逐校报告失败并非零退出，可重跑。T-090已补齐九张业务表，并验证真实业务迁移后故障时整校回滚、修复后重试及独立数据源开通。

## 5. 接口

| 方法 | 路径                         | 权限                            | 说明                           |
| ---- | ---------------------------- | ------------------------------- | ------------------------------ |
| GET  | `/tenants?status&page`       | `platform:onboarding:view`      | 学校库状态列表                 |
| POST | `/tenants/:schoolId/retry`   | `platform:onboarding:update`    | 重试开通 / 迁移                |
| POST | `/tenants/:schoolId/export`  | `platform:subscription:update`  | 全量导出（任务中心生成压缩包） |
| POST | `/tenants/:schoolId/archive` | `platform:subscription:update`  | 归档                           |
| POST | `/tenants/:schoolId/destroy` | `platform:subscription:approve` | 销毁（需已确认交付）           |

### 4.3 学校库导出、归档与销毁执行（T-063）

- 实际路径带 `/api/v1` 前缀：`GET /tenants`、`GET /tenants/:schoolId`、
  `POST /tenants/:schoolId/export`、`POST /tenants/:schoolId/archive`、
  `POST /tenants/:schoolId/destroy`。列表与详情用 `platform:onboarding:view`，
  导出与归档用 `platform:subscription:update`，销毁用 `platform:subscription:approve`。
  列表按当前身份的 `onboarding:view` 范围过滤（全量范围不过滤）；详情先核范围，
  登记不存在返回 404。无功能权限 403，范围外 404，不从查看权限推断写权限。
- 导出只登记任务（类型 `tenant_export`）与 `tenant_export_requests` 行并写
  `tenant.export.requested` 事件（HTTP 201 立即返回任务）；同校已有
  queued/running 时拒绝重复登记（90002）。worker 按固定白名单逐表只读导出
  九张业务表与 `_migrations`（`to_jsonb` 按主键排序），生成 `manifest.json`
  与 ZIP；ZIP 无新增依赖，由模块内最小写入器生成并有单元测试。
  登记状态为 `provisioning` 或 `destroyed` 不可导出（13006），
  `active/suspended/failed/archived` 可导出，归档后仍可先导出再销毁。
- 导出文件以 `purpose='tenant-export'` 落 `files` 表（学校归属为空、归属导出人），
  公开迁移 0058 仅对该用途放宽至 1GiB，普通导入/导出仍限 20MiB；
  outbox 迁移 0008 放行 `tenant.export.requested` 主题。文件 24 小时过期。
  敏感字段保留库内密文与哈希原样，压缩包、审计与日志均不解密、不记录明文内容。
- worker 成功收敛事务创建一条 `tenant_delivery_confirm` 待办
  （`assigneeOrgId`=公司组织、`requiredPermission=platform:subscription:approve`、
  `refType=tenant_export_request`、请求行回写 `delivery_todo_id`）。
  处理函数拒绝发起人自审（13004），整个处理事务回滚。
- 归档只改登记状态为 `archived` 并递增版本，schema 保留；已归档或已销毁再归档
  返回 13006。归档与销毁先取迁移会话锁，再在事务内重读身份、复核动作权限与范围、
  校验版本（冲突 90002）后改状态，并写 `tenant.archive` 审计。
- 销毁前置（同一事务、删除前复核）：存在一条 `done` 导出且文件未删未过期、
  关联待办为 `approved`；导出发起人、待办创建人、待办处理人与销毁执行人互不相同。
  完全缺失合格交付返回 13005，涉及执行人本人返回 13004，
  已销毁返回 13006。默认数据源在公库事务内删 schema 并更新登记；
  独立数据源先在目标库删除 schema 再更新公库登记，重跑幂等收尾。
  销毁写 `tenant.destroy` 审计（`targetType=school_tenant`）。
- 前端在服务与应用详情的“学校库”面板按服务端 `allowedActions`
  显示全量导出、归档、销毁入口，销毁/归档经 HeroUI 确认弹窗带版本提交，
  成功后刷新订阅与租户查询；导出成功提示去任务中心查看进度。

## 6. 验收标准

- 新学校开通后自动具备最新版本的全部学校表。
- 自动化测试：A 校身份用 A 的令牌请求 B 校任何接口均返回 404。
- 并发 50 个请求分别访问 10 所学校，数据不串校。
- 单校迁移失败时，其余学校迁移完成，失败学校显示在运维面板并可重试。
- 学校库层的分步验收见 TASKS“S-11A 验收”（2026-11-18 提前）。接口层“A 校令牌请求 B 校返回 404”在 T-053 完成后验收。

### 独立数据源学校写入约定

- 写事务按学校登记的数据源分流：默认数据源与平台审计同事务；独立数据源在所属数据源本地事务内提交业务行与本地 `audit.recorded` outbox 事件，平台 worker 幂等回写 `audit_logs`。
- 学校登记（租户状态与数据源键）始终在平台库读取，禁止在独立库的 public 查平台表；事务所属数据源须与登记一致，未配置的数据源安全失败，不回退默认库、不半写。
- 审计行只在本地 outbox 保存已清洗的字段差异，平台消费者是 audit_logs 的回写入口之一；消费回执与审计行同事务，重复事件不重复入账。
- 涉及平台账号、组织身份或学生索引的写入（学生档案、教师档案）必须在默认数据源事务内保持一致，暂不在独立数据源开放，避免跨库半成功。
