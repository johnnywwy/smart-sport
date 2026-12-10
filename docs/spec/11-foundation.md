# 11 · 通用能力

导入导出、任务中心、文件、数据字典、系统参数、编号规则、站内消息、outbox、回收站、待办。所有业务模块复用，不各自实现。

## 1. 导入

```
下载模板 → 上传文件 → 解析与逐行 Zod 校验（worker）→ 预览（成功行 / 失败行及原因）
→ 确认导入（worker，分批事务）→ 结果（成功数、失败数、失败行文件）
```

- 模板由功能模块在 contracts 中声明（列名、示例、Zod schema、名称到编码的转换）。
- 仅支持 `.xlsx`，单次最多 10,000 行、20 MB（20 MB按20 × 1024 × 1024字节执行）。历史 `.xls` 老格式自 2026-12-11 起不再接受，上传环节拦截并提示在表格软件中另存为 `.xlsx`（解析库已换为 `read-excel-file`，不再支持 BIFF 老格式）；模板统一使用 `.xlsx`。
- 预览结果保留 24 小时；确认时带幂等键。
- 失败行文件可下载，修改后重新上传。
- 确认之前不写入任何业务数据；确认时可以只导入校验通过的行。
- 用业务唯一键判断是不是同一条记录（学生用证件号哈希）：已存在的更新，不存在的新增，所以同一份文件重复导入不会产生重复数据。

**导入批次与撤销**

**import_batches**（学校内的导入放学校库，平台级导入放 public）：no（系统编号 `DR-…`）、feature、file_id、task_id、status（previewed · importing · done · undoing · undone · failed）、total / created_count / updated_count / skipped_count、created_ids jsonb（本批新增的记录：表名 → id 列表，含自动新建的班级）、result_file_id（失败行文件）、undone_count、undo_skipped jsonb（撤销实际删除数与跳过原因）、confirmed_by、confirmed_at、undone_by、undone_at。

- 确认导入后 24 小时内可以撤销本批（参数 `import.undo_hours`，默认 24）。
- 撤销只软删除本批**新增**的记录；本批**更新**过的已有记录不回退，结果页要写明这一点。
- 本批新增的记录在撤销前已被其他数据引用（如学生已有转学申请、班级里有不属于本批的学生）时，该条跳过并在撤销结果中列出。
- 撤销在 worker 中执行，写审计；接口 `POST /schools/:schoolId/imports/:id/undo`，权限为该功能模块的 `import`，带幂等键。
- 错误码：20301 已超过可撤销时间；20302 该批次已撤销或正在撤销。

### T-113 当前实现边界（2026-11-28）

- `GET /api/v1/schools/:schoolId/imports/options?feature=` 返回该功能的真实导入能力 `canImport`，与预览、确认共用同一份功能级权限映射；只能返回布尔值，不能借查看或新增权限推断，也不暴露范围外信息。
- `GET /api/v1/schools/:schoolId/imports/preview?feature=&fileId=` 已接入真实暂存文件读取。服务端按 feature 精确检查导入权限，再解析首个工作表并返回逐行状态；不能用其他身份、其他学校或过期文件的 fileId 绕过归属校验。
- `POST /api/v1/schools/:schoolId/imports/confirm` 要求 `feature`、`fileId` 和版本字段。确认时重新从私有对象读取并解析，不接受客户端提交的行内容；存在错误或重复行时返回参数错误。合法提交在同一事务内创建 `import_batches`（`status=importing`、绑定任务）、登记任务中心任务并写入 outbox 事件 `import.confirm.requested`，随后由队列 worker 消费执行，请求线程不再同步落库。
- `GET /api/v1/schools/:schoolId/imports/:id` 返回批次详情，供前端轮询执行进度与终态、失败行文件与可撤销窗口。
- 学生导入确认已接入真实学生创建服务，要求学年/学期上下文并按班级显示名或学段、入学年份、班号匹配班级；查重、证件加密、student_index 和审计沿用学生写入事务。行政班确认已接入班级创建服务，沿用大学院系专业组合、动作范围、重复班号和审计校验。教师确认已接入教师创建服务，模板要求姓名、性别、手机号、任教班级，默认以手机号生成账号标识并沿用教师账号、身份、角色、手机号加密和审计逻辑。教学班确认已接入教学班创建服务，要求学年/学期上下文，读取教学班名称与可选运动项目。
- `POST /api/v1/schools/:schoolId/imports/:id/undo` 返回更新后的批次（`status=undoing`）。批次必须是本人本校确认且具备该功能 `import` 权限；24 小时内允许，超时返回 `20301`，已撤销或撤销中返回 `20302`，版本不符返回 `90002`。请求线程只把批次置为 `undoing` 并写入 outbox 事件 `import.undo.requested`，逐条软删除由 worker 消费执行：按 `created_ids` 只软删除本批新增记录并写审计，学生连带学籍、教学班关联与在读索引，行政班或教学班仍有在读学生、记录不存在或状态已变化时跳过并写入 `undo_skipped`；教师撤销会软删除教师档案与本校身份并注销会话。执行失败会把批次退回 `done` 让用户重试。`import_batches` 保存导入时的学年/学期，供撤销重建数据范围。
- 确认写入时对失败行生成“失败行文件”：沿用原表头追加“错误原因”，只含本批未写入的行，保存为确认身份本人私有文件并通过 `import_batches.result_file_id` 关联；确认结果返回 `failedCount` 与 `resultFileId`，用文件下载接口换取带附件的签名链接。
- 前端 ImportWizard 已接入学生、行政班、教师、教学班四个列表页：上传（模板与规则）、核对（逐行状态与阻断确认）、结果（批次编号、失败行文件下载与 24 小时内撤销），入口按 `options` 能力的 `canImport` 显示。
- 确认导入在写业务数据前登记任务中心任务（类型 `import`，`queued` → `running`），只归属确认身份；结束后置 `succeeded`，存在失败行时置 `partial` 并写 `progress=100`，同时把失败行文件写入任务 `result_file_id`，任务中心的“与我相关”可直接下载。任务登记位于确认接口的幂等键范围内，重复提交会重放同一结果而不是再次投递。
- 撤销已按规格在 worker 中异步执行（见下方撤销小节与异步消费说明）；长任务进度拆分仍待后续。

### T-113/T-114 异步 worker 消费（2026-12-02）

- 导入确认与导出生成的业务执行已从请求线程移到 `apps/worker`：请求接口只在同一事务内登记任务、写入业务记录占位（导入批次 / `export_requests`）并追加 outbox 事件，返回排队结果；`apps/server` 的 `createJobExecutions` 组装 worker 端依赖，`apps/worker` 的 `FoundationJobsWorker` 按主题消费事件并回源执行。
- 新增 outbox 主题 `import.confirm.requested`、`import.undo.requested` 与 `export.create.requested`；批量导出登记表 `export_requests`（迁移 `0044`）保存执行所需参数与终态，`import_batches` 增加 `task_id`（迁移 `0045`）与撤销结果字段 `undone_count` / `undo_skipped`（迁移 `0046`，投递主题白名单迁移 `0004`）。
- worker 消费沿用 `outbox_consumptions` 去重：重复投递同一事件不会重复写入业务数据；抢占时校验任务未取消/未完成，失败会把任务与批次置失败并保留事件。
- 前端确认导入后轮询批次详情，撤销后继续轮询到 `undone`，导出创建后轮询任务终态再取签名链接；任务未结束时提示到任务中心下载。导出中心页面仍待后续。

## 2. 导出

- 按当前筛选条件异步生成 .xlsx；只导出可见范围内的数据。
- 文件加水印（导出人、时间、组织），敏感字段默认脱敏，有“查看敏感信息”权限者可选择不脱敏（写审计）。
- 导出文件 24 小时后清理。

### T-114 当前实现边界（2026-12-02）

- `GET /api/v1/schools/:schoolId/exports/options?feature=` 返回当前身份对该功能的 `canExport` 与 `canViewSensitive`，两者相互独立，不能用查看、导入或新增权限推断；没有任何导出动作时与导入能力接口一致，在路由层返回 403。
- `POST /api/v1/schools/:schoolId/exports` 复用各列表查询契约（`page` 被忽略、`pageSize` 只作为服务端取数块大小提示），按同一数据范围分页抓取全部可见数据；客户端不能提交任意列或任意数据源。当前白名单为学生、行政班、教师、教学班，未接入的功能不能经通用接口导出。
- 导出前校验该功能的 `export` 动作与学校服务可导出状态；学生、教师显式 `includeSensitive` 时再单独校验该功能的 `sensitive` 动作，失败返回 403。默认一律脱敏，明文文件与审计都不记录明文敏感值。
- 生成的 xlsx 首行写入导出身份、组织、学校、时间与条数水印，第二行注明“已脱敏”或“含明文敏感信息”，表头之后才是数据；导出成功写 `export.create` 审计，记录功能、条数、是否含明文与文件标识。
- 导出结果登记任务中心任务（类型 `export`，`queued` → `running` → `succeeded`）并关联 `result_file_id`，前端用文件下载接口换取签名链接。文件 24 小时后过期；清理任务按小时先删对象再删元数据，对象删除失败时保留记录重试，避免孤儿对象。
- 生成改由队列 worker 消费 `export.create.requested` 执行：请求接口只在事务内登记任务、写入 `export_requests` 并追加事件，worker 重新解析参数、复核服务状态后分页取数、生成 xlsx、存文件并写审计，终态收敛到任务与 `export_requests`。导出中心/任务列表页面（T-169）仍待后续；本轮不整体标记 S-12 或 T-169 完成。

## 3. 任务中心

**tasks**：no（系统编号 `RW-…`）、type（import · export · provision · rollover · tenant_export · …）、identity_id、school_id、status（queued · running · succeeded · partial · failed · cancelled）、progress（0–100）、summary jsonb、result_file_id、error。

- 接口：`GET /tasks?mine=true&status`、`GET /tasks/:id`、`POST /tasks/:id/cancel`。
- 顶栏显示进行中的任务数；完成后发站内消息。

### T-112 任务中心实施约定（2026-11-18 用户确认）

- 任务中心是身份级登录即可使用的全局功能。只查看当前身份发起的任务，同一账号的其他身份、同组织其他成员亦不可查看；不存在、越界和软删统一90004。`mine`仅接受true（省略默认true），不开放查看他人或平台全量任务。任务元数据统一放public，school_id仅为关联信息，不在此接口读取学校业务表或授予跨校数据权限。
- `GET /tasks`使用公共分页，默认创建时间倒序、ID倒序；status为六种状态之一或active（queued/running）。返回items、total、page、pageSize及activeCount；activeCount独立于当前分页和状态筛选，仅统计本身份未删除的queued/running（含取消中）。`GET /tasks/:id`返回同一任务契约。
- 排队任务可以直接取消；执行中的import/export先记录cancel_requested_at，仍为running，前端据此展示“取消中”，worker到达安全节点并确认停止后才写cancelled。已提交数据不回滚，summary保留实际处理数量；导入撤销走独立撤销功能。provision/rollover/tenant_export执行开始后禁止取消；已结束任务不能取消。列表allowedActions仅在可取消且尚未申请取消时返回cancel。
- `POST /tasks/:id/cancel`带version做乐观锁，返回更新后的任务。取消是版本化更新，不另要求幂等键；旧版本90002，已结束/重复取消等状态冲突30020，结构变更类运行中取消30021。取消与worker更新争抢同一行锁；worker也带版本，不得覆盖取消请求或将终态重新置为运行中。
- 新表除规格原字段和公共字段外，补org_id、cancel_requested_at、started_at、finished_at。summary只提供total/processed/succeeded/failed/skipped非负计数，不返回任意业务载荷；error只返回固定失败说明，不把SQL、异常堆栈或隐私回传。result_file_id预留，文件关联权限随T-113/T-114接入，T-112不允许随意关联文件ID。
- 内部Service提供创建、抢占开始、单调进度上报、成功/部分成功/失败和确认取消。创建与RW编号分配在同一事务，支持加入调用方业务事务；无公开创建、上报、完成或重试接口。运行中进度0–99，成功和部分成功100，失败/取消保留实际进度；终态不可重开。进度和计数不得回退。
- 此任务实现持久化任务状态和轮询接口；业务worker在T-113/T-114等接入，数据库与Redis可靠投递在T-117实现，不把“已创建queued记录”声称为可靠入队。完成站内消息依赖T-118，在该任务接入；T-112不提前实现消息或完整导入导出。

## 4. 文件

**files**：object_key（`{schoolId 或 platform}/{yyyy}/{mm}/{uuid}`）、filename、content_type、size、sha256、school_id、purpose、expires_at。

- 上传：`POST /files`（multipart），校验扩展名白名单、大小、文件头（magic number）。
- 下载：`GET /files/:id/url` 返回 5 分钟有效的临时链接；校验可见范围。

### T-111 文件存储实施约定

- 先实现导入暂存用途，multipart恰好一个 `file` 和 `purpose=import`，扩展名只允许xlsx/xls，单文件最多20 MiB；流式接收层限大小和字段数，按实际字节数、扩展名、声明MIME与文件头结构联合检查，不能只改后缀通过。上传时检查容器与工作簿标识；完整表格解析、加密工作簿、行数及模板列校验归T-113，不将上传成功视为导入成功。
- 文件属于上传时的身份，身份级登录可管理自己的暂存文件，无独立文件管理权限。平台级路由 `/files`、`/files/:id/url`；本校身份使用显式学校路由 `/schools/:schoolId/files`、`/schools/:schoolId/files/:id/url`，标记SchoolScoped且schoolId必须为本组织。文件仅供上传身份读取，其他身份、其他学校、过期或不存在均404；其他身份不能以知道文件ID或同一账号绕过隔离。公司、教育局、代理商的跨校业务文件须随业务接入对应动作的数据范围/授权校验，当前暂存接口不赋予跨校读写能力。
- 学校暂存文件由统一学校守卫在接收上传流及幂等处理前检查基础应用与服务状态：宽限期禁止上传（13002），停用禁止上传（13003）；下载仍受本人所有者限制，宽限期允许，停用后仅完整学校管理员保留基础应用导出通道。已有成功提交键不能绕过服务限制；此登录级入口不授予学生导入等业务权限。
- 上传须携带Idempotency-Key，身份和学校路径隔离，重复提交不重复保存；元数据在public.files，包含归属身份/组织、公共字段及规格字段。对象路径与文件ID由服务器生成，不采用客户端路径；目录年月按上海日期，原文件名仅用于下载附件名称。响应不返回object_key、哈希或存储凭据。
- 暂存文件24小时过期。下载临时链接最长300秒，同时不得超过文件剩余寿命；默认附件下载，私有桶禁止匿名读，业务服务需先验证归属再取文件。临时链接为持有者可用，在已签发有效期内不可通过应用撤回，禁止记录完整链接。到期先拒绝新下载；存储物理清理由T-134/导出清理任务接入，不能宣称已清理。
- 专用存储桶缺失时初始化为私有桶；已有桶存在访问策略时拒绝静默启动，不自动改写策略。实际下载地址来自配置的S3端点，生产需提供浏览器可达的HTTPS入口，内网地址不能声称公网可用。
- S3与数据库不能共用事务：对象使用唯一键先写入，元数据失败则补偿删除；进程崩溃可能留下孤立对象，后续保留清理任务需对账，不把两者表述为原子事务。上传结束及签发链接前重新核对身份凭证与权限修订，期间失效不返回文件或链接。
- 非法类型/空文件/文件结构不符返回90001及file字段，超大小返回413/90006；下载越界或过期90004。T-111不实现表格业务导入、导出任务或独立前端页面。

## 5. 数据字典

**dict_types**：code、name、is_system；**dict_items**：type_code、value、label、sort、enabled。

- 内置字典及其内置选项随代码同步；管理员不能修改显示名称、排序、启停或删除（2026-11-17 用户确认，统一 spec 13 与最新设计稿）。
- 字典类型由代码声明，不提供页面新增类型。首批包含性别、民族、学段、年级、证件类型、组织类型、身份类型；仅证件类型允许新增自定义选项，其他类型保持固定，避免新增选项绕过业务枚举。
- 自定义选项由服务端生成不可变的 value，用户仅填写名称、说明、排序与启用状态。同字典未删除选项名称唯一；可以修改名称、说明、排序及启停。未使用过的可软删除，使用过后只能停用、不能删除。停用后不再供新业务选择，历史记录仍可按原 value 解析名称。
- 业务写入必须在同一事务中通过 DictsService.use 校验启用状态并登记首次使用；历史解析使用 DictsService.resolve，不允许将“查询下拉选项”当作业务使用。首次使用标记不因业务记录后续删除而清除。跨数据源写入仍遵守 outbox 约定；当前尚无跨库字典消费模块。
- 接口：`GET /dicts/:typeCode`（有效身份级登录可用，只返回启用且未删除的选项，前端按身份缓存）；管理接口权限 `system:dict:*`，且仅公司身份可维护。
- 管理接口：`GET /dict-types` 返回类型及各类型新增能力；`GET /dict-types/:typeCode/items` 为分页选项列表（keyword、enabled、sort）；`POST /dict-types/:typeCode/items` 幂等新增；`PATCH /dict-items/:id` 与 `DELETE /dict-items/:id` 带 version。每行返回 allowedActions，内置行恒为空，已使用自定义行不返回 delete。
- 管理写操作同事务重读权限、执行乐观锁并写审计。内置只读 30010，不可扩展类型 30011，已使用不能删除 30012，同字典重名 30013，选项停用不能用于新业务 30014。

## 6. 系统参数

**sys_params**：key、value jsonb、value_schema（Zod 描述）、remark。

| 参数                      | 默认 | 允许的整数范围         |
| ------------------------- | ---- | ---------------------- |
| `password.min_length`     | 8    | 8～64                  |
| `password.expire_days`    | 0    | 0～365，0 表示不过期   |
| `login.lock_threshold`    | 10   | 5～100                 |
| `subscription.trial_days` | 30   | 1～365                 |
| `subscription.grace_days` | 30   | 0～365，0 表示无宽限期 |
| `recycle.retention_days`  | 30   | 1～365                 |
| `import.undo_hours`       | 24   | 1～168                 |
| `rollover.undo_days`      | 7    | 1～30                  |

实施约定（T-116，用户已确认）：

- 八个参数由 contracts 代码声明并幂等初始化，只补缺失项、不覆盖已修改值；名称、说明和整数校验描述随代码维护，不从数据库执行 Zod 或脚本。管理端仅改值，不允许新增、删除、改键或改校验规则。
- `GET /system-params` 分页查询（keyword、name/updatedAt 排序）；`GET /system-params/:id` 详情；`PATCH /system-params/:id` 提交整数 value、version 和必填修改原因 reason（1～500 字）。查询和修改只限公司身份的 `system:param:view/update`，行返回 allowedActions；非法值返回90001及value字段错误，旧版本90002，不存在90004。
- 写事务在权限修订屏障内重读权限，更新与修改前后值、原因审计一起提交或回滚。读取真实数据库，不使用进程内参数缓存，跨实例修改后后续读取立即采用新值。更新不提供新增接口，不需要创建幂等键。
- 密码最少长度用于生产环境后续改密，开发/测试仍允许默认密码；不追溯拒绝现有短密码登录。有效期依据 password_changed_at 在登录时判断，启用非零后过期或无改密时间的账号必须先改密；0不启用，既有首次改密标志仍生效。
- 登录锁定阈值仅提供配置，T-022仍按用户要求暂缓。试用、宽限、回收站、导入撤销、学年升级撤回随对应业务任务接入，不虚报消费功能完成；后续业务在生成服务期或撤销截止时间时读取，不改写已有截止时间。

## 7. 编号规则

**number_rules**：type、prefix、digits、reset（yearly · never）、year、current_value。

| type                 | 示例           |
| -------------------- | -------------- |
| subscription         | FW-2026-000123 |
| subscription_request | KT-2026-000045 |
| transfer             | ZX-2026-000007 |
| task                 | RW-2026-001234 |
| todo                 | DB-2026-000321 |

取号使用 `UPDATE … RETURNING` 行锁，保证不重号。

### T-110 实施约定

- 编号对象在 contracts 声明，含上表五类及导入批次 `import / DR`。初始均为六位流水、每年重置；幂等初始化只补缺失规则，不覆盖管理人员修改。
- 管理接口为 `GET /number-rules`（`system:number:view`）和 `PATCH /number-rules/:id`（`system:number:update`）。只向公司身份开放；列表返回名称、配置、年度、当前流水、下一编号预览、版本及行操作能力。预览不消耗编号，用尽或系统时间异常时为空。
- 修改须携带版本，只允许修改前缀、位数、重置周期。前缀为1至12位大写字母或数字、以字母开头；流水位数为1至12，缩短后仍须容纳已分配的流水值。不能修改对象、年度、当前流水、手动重置或删除内置规则；修改写平台审计，只影响之后新编号。
- 统一格式为 `前缀-四位年份-补零流水`。年度按数据库 `clock_timestamp()` 的上海时间取得，获得规则行锁后再读时钟；`yearly` 跨年重新从1开始，`never` 跨年继续流水但使用当年年份。时钟早于已发年度时拒绝取号，不回拨年度或流水。
- 取号为后端内部服务，无公开取号接口；调用方显式传入业务事务，计数、已发编号登记和业务写入一起提交或回滚。`number_issues` 为永久防重登记，记录规则、前缀、年份、流水和实际编号；即使更换、复用历史前缀或缩短位数，也跳过已发流水，实际编号具有数据库唯一约束。前缀不得与另一条启用规则重复。
- 错误码：`30001` 流水用尽（409，禁止截断或溢出）；`30002` 前缀被其他规则使用（409）；`30003` 系统时间早于编号年度（503）。旧版本使用 `90002`，无此规则使用 `90004`；修改失败不改变配置、计数或审计。

## 8. 站内消息

**notifications**：user_id、identity_id（可空）、client、category（task · todo · subscription · system）、title、content、link、read_at。

- 接口：`GET /notifications?unread`、`POST /notifications/:id/read`、`POST /notifications/read-all`。
- 邮件作为第二通道（到期提醒、找回密码）。

### T-118 实施约定（2026-12-03）

- `public.notifications` 按 `user_id + client` 归属，`identity_id` 为空表示账号级消息、对当前账号的所有身份可见；定向消息只对指定身份可见。列表接口只读本人账号当前客户端可见消息，没有跨账号或跨客户端代查入口，`unread` 只过滤列表、不改变返回的未读数。
- 重复标记已读返回当前行，不递增版本、不重复写审计；一键已读返回实际影响的条数，前端据此刷新角标。
- `NotificationsService.emit/email` 必须传入业务事务：消息与业务写入同事务；邮件只登记待发件并与业务同事务追加 `message.email.requested`，真正发送由 worker 完成。`dedupe_key` 让可重算的提醒天然幂等，`status='failed'` 的记录不占用唯一键，配置补齐后可用同一键重新登记。
- 任务到达终态（成功、部分成功、失败）时在同一事务给归属身份写一条任务消息，取消不通知。
- 邮件通道为可选 `MAIL_*` 配置：未配置时发件标记 `mail_not_configured` 并保留安全告警，不把收件地址或正文写入日志。到期提醒与找回密码的邮件消费随各自任务接入。

## 9. outbox

**outbox_events**：id（UUID v7，天然有序）、topic、school_id、payload、status、attempts、next_retry_at、published_at。

- 业务写库时在同一事务写入事件；worker 轮询投递到 BullMQ，消费者需幂等。
- 失败指数退避重试，超过 10 次进入运维面板告警。
- M1 使用的事件：`school.student.created`、`school.student.status_changed`、`subscription.changed`、`scope.changed`（触发缓存失效），、独立数据源审计事件 `audit.recorded`，以及导入导出的任务事件 `import.confirm.requested`、`export.create.requested`（worker 回源执行，事件载荷只带记录 `recordId` 与 `version`）。

### T-117 实施约定（用户确认）

- 每个配置的数据源各部署一张 `public.outbox_events`，同库多所学校通过 `school_id` 区分。不向平台库建立外键；学校数据源的 public 只需投递基础设施，不安装整个平台业务表。独立迁移目录 `migrations/outbox` 与 `_outbox_migrations` 记录同一结构版本，`db:migrate` 先平台、再全部数据源的投递基础设施、最后学校迁移。
- 事件通过内部服务写入，强制传业务事务；事务属于哪个数据源，事件就写入该数据源。无公开写事件、消费或重试HTTP接口，不改变业务授权、学校访问入口或数据范围规则。
- 首批四种主题在 contracts 声明；载荷只含业务记录 `recordId` 与 `version`，学校主题必须带 `schoolId`，禁止额外隐私快照。队列仅传数据源key和事件ID，消费者回源核验事件主题及结构。具体业务发布者和处理器随学生、服务和范围业务接入，不把基础设施完成表述为这四类业务均已接通。
- 投递状态为 `pending` / `published` / `failed`，成功入BullMQ才设置 `published_at`；published表示入队，不表示业务消费完成。按UUID顺序扫描到期pending，行锁与SKIP LOCKED避免多worker同时投递同一行。数据库和Redis无共同事务，采用至少一次投递；固定数据源key和事件ID组成jobId，重复入队可去重，最终业务幂等仍以消费记录为准。不同事件不承诺跨学校全局顺序。
- 投递失败按1秒起指数退避、最长1小时；第11次失败（超过10次）进入failed并输出固定安全告警。投递失败不阻断其他事件或其他数据源；失败记录保留，查询入口只供内部运维服务，页面及人工重试归T-192，不擅自清空或自动恢复死信。消费任务也最多尝试11次并保留失败任务、输出安全告警。
- 每个目标数据源同时部署 `public.outbox_consumptions`，以来源数据源、事件ID、消费者名称为主键。消费者在目标库同一事务内登记去重并执行业务修改；失败一起回滚，重复事件不执行第二次。该保证只覆盖同一目标事务的数据库效果，外部系统须另外采用事件ID幂等键。消费记录不随7天已投递事件清理，避免旧事件重放造成重复效果；物理清理由T-134接入。
- 独立数据源key须稳定且不能将同一来源配置成多个别名。默认库迁移失败中止发布；任何额外数据源投递基础设施迁移失败亦中止发布。worker不偷偷建表、不回退到默认库，未配置/不可用数据源安全失败。Redis需持久化，published后的Redis数据整体丢失不由跨系统事务兜底，须通过备份恢复及业务对账处理。

## 10. 回收站

- 软删除数据 30 天内可在各列表“回收站”页签中恢复（权限：对应功能模块的 delete）。
- 恢复时检查唯一约束冲突，冲突则提示先处理。
- 到期由清理任务彻底删除并写审计。
- 实施约定：已接入字典项、学院、专业、行政班、教学班、学生、教师与（组织架构页单独列出的）部门，恢复接口分别为对应模块的 `/:id/restore`（部门为 `GET /api/v1/departments/deleted` + `POST /api/v1/departments/:id/restore`），均走统一软删除仓储与版本校验。保留期由 `recycle.retention_days` 参数决定，过期后直调恢复按 404（90004）处理、不暴露已删行存在。恢复冲突按模块既有码：字典 30013、班级 20101、学生 20103、部门 12001。学生恢复须同步还原 `student_index` 查重索引（索引已不可恢复则整笔回滚）。教师恢复须同步启用成员身份，但已吊销会话不恢复，须重新登录。教学班删除时已有在读学生已被拦住，恢复只还原主行。部门只删除叶子空部门，恢复时父级须存活；成员只有启用/停用、无删除入口，不做回收站；系统参数无删除入口，也不做。

## 11. 待办

**todos**：no、type（transfer_confirm · subscription_review · tenant_delivery_confirm）、title、assignee_org_id、required_permission、ref_type、ref_id、payload、status（pending · approved · rejected · cancelled · expired）、handled_by、handled_at、comment、created_by。

- 分发：当前身份所在组织 = `assignee_org_id`，且拥有 `required_permission`，即可看到并处理。
- 一人处理后其他人看到“已处理”；处理结果通知发起人；写审计。
- 接口：`GET /todos?tab=pending|done|mine`、`GET /todos/count`、`POST /todos/:id/approve`、`POST /todos/:id/reject`（带 comment）。
- 不做可配置多级审批流。

### T-119 实施约定（2026-12-03）

- `public.todos` 保存 `no`、`type`、`title`、`assignee_org_id`、`required_permission`、`ref_type/ref_id`、`payload`、`status`、`handled_by/handled_at/comment`；待办编号复用编号规则对象 `todo`（前缀 `DB`）。
- 可见与可处理口径一致：待办归属当前身份所在组织，且当前身份具备 `required_permission`；`tab=pending` 为待处理、`tab=done` 为已处理（approved · rejected · cancelled · expired）、`tab=mine` 只返回我发起的（`created_by`）。身份失去所需权限后该待办对其不可见。`GET /todos/count` 返回 `pending/done/mine`，待处理数独立于页签。
- 处理携带 `version`：非本组织 404 / 90004、缺所需权限 403 / 11101、版本过期 409 / 90002、已被他人处理 409 / 20401、已过期 409 / 20402；通过可附言，驳回必须填原因。处理在单事务内更新状态与处理人、向发起人写一条 `category='todo'` 站内消息、写审计 `todo.approve` / `todo.reject`。
- `TodosService.create(actor, tx, input)` 供业务模块在业务事务内分发，`no` 由编号服务在同一事务生成；`(type, ref_type, ref_id)` 在 `pending` 期间唯一，重新提交须在上一待办被处理后。没有公开创建接口，不实现可配置多级审批流。

## 12. 验收标准

- 导入含错误行的文件，预览准确列出错误，确认后只导入正确行，失败行可下载。
- 同一份学生表格导入两次，第二次全部识别为已存在，不新增学生。
- 导入后 24 小时内撤销，本批新增的学生和自动新建的班级消失，本批只是更新过的学生保持不变；超过 24 小时返回 20301。
- 导出文件带水印，无权限者导出的证件号为脱敏值。
- 并发取号 1000 次无重复。
- outbox 消费者重复收到同一事件，结果不变。
- 待办在同组织两名管理员处同时出现，一人处理后另一人看到已处理。
