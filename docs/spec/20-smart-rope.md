# 20 · 智能跳绳与课堂群控（M4）

面向学校体育课堂与随堂/跨班/跨校轻量跳绳赛的智能跳绳接入、拍照考勤、公用绳动态领用与自动解绑、教师群控发令、教室大屏免登投屏与手机遥控，以及向运动记录（spec 18）和体测成绩（spec 19）的数据联动。

---

## 1. 目标与范围

- **统一设备协议**：学校公用跳绳、学生自购个人跳绳、以及 **H5 手机传感器模拟跳绳**（`DeviceMotion` 加速度计 + 模拟兜底）全部接入同一套设备与实时上报协议；未来采购真实硬件（蓝牙基站 / RFID / 智能充电箱）只需接入网关 Adapter，业务代码无需改动。
- **拍照考勤与动态领绳**：老师拍照留档考勤（预留 `FaceRecognitionProvider` 抽象接口，现阶段支持人工核对），未买绳的学生通过「人脸/点名 + 跳绳 RFID/二维码」实现短期动态领用，**下课或放回充电箱即自动解绑**（带租期超时兜底）。
- **课堂群控与手机遥控大屏**：教室一体机免登打开 `/screen` 显示投屏码，老师用手机 H5 扫码配对后下场巡查并远程遥控大屏画面与发令计时，下课自动作废大屏令牌；实时推送采用 **SSE + HTTP POST + Redis Pub/Sub**（零新增依赖）。
- **随堂 / 跨班 / 跨校连麦 PK**：复用同一套场次、设备配对与投屏大屏，支持班内个人/小组 PK，以及通过 **6 位一次性 PK 邀请码**实现的**同校跨班 PK** 与 **兄弟学校跨校实时 PK**（免繁琐报名检录，当堂开赛、大屏红蓝双边进度条实时拉锯、下课即出成绩）。
- **与 M3 现有模块联动**：课堂测试结束后一键转存为体测成绩草稿（`spec 19`），并同步写入学生运动记录（`spec 18`）。
- **不做**：需要提前报名、秩序册编排与裁判分工的综合校运会/跨校联赛（留给后续独立综合赛事模块）、AI 动作纠错与视频分析、第三方硬件厂商私有协议绑定。

---

## 2. 应用、权限与预置角色

在 `packages/contracts` 声明独立应用 `rope`（智能跳绳），学校按 `spec 07` 订阅开通后可用；**存量学校默认不开通**，未开通返回 `13001`，Web 后台与 H5 均隐藏对应入口。

| 功能模块         | 权限码前缀         | 动作                                                | 说明                                                   |
| :--------------- | :----------------- | :-------------------------------------------------- | :----------------------------------------------------- |
| 设备与充电箱     | `rope:device`      | `view`、`create`、`update`、`delete`、`bind`        | 充电箱与跳绳台账、个人绑定、公用绳动态领用与解绑       |
| 课堂群控与考勤   | `rope:session`     | `view`、`create`、`update`、`control`、`sync_score` | 建课、拍照考勤、群控发令、大屏投屏配对与遥控、转存草稿 |
| 随堂/跨校跳绳 PK | `rope:competition` | `view`、`create`、`update`、`control`、`publish`    | 即时建赛、班内/跨班/跨校 6 位码连麦 PK、发布与锁定榜单 |

**预置角色默认权限（学校管理员可在角色页按需调整）：**

- **学校管理员**：`rope:device` / `rope:session` / `rope:competition` 全管理。
- **体育教师（`teacher-pe`）与班主任（`teacher-head`）**：默认 `rope:device`（仅 `view` + `bind` 动态领绳，**不含设备台账增删改**）、`rope:session`（管理档）、`rope:competition`（管理档），数据范围严格限定在本人任教班级或所带行政班。
- **学生**：`rope:device`（本人个人绳绑定/解绑）、`rope:session`（本人模拟跳绳上报与历史记录查看）。
- **家长**：只读查看已绑定孩子的课堂跳绳与比赛记录，不能操作设备或代跳。
- **大屏只读令牌（`screen_token`）**：仅绑定单个 `schoolId + sessionId`（或只读订阅关联的 `pk_room_id` 聚合进度），纯只读，不能调用任何写接口，下课或断联即吊销。

---

## 3. 核心数据设计

### 3.1 学校库业务表（`school_*`，迁移 v4）

全部课堂、设备与明细表建在学校独立 schema（经 `TenantService.forSchool()` 访问），不建指向 `public` 的外键；公共字段、UUID v7、软删除部分唯一索引与乐观锁遵循 `spec 00`。

| 表名                       | 用途               | 核心字段与约束                                                                                                                                                                                                                                                                                                                                                                                                         |
| :------------------------- | :----------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rope_boxes`               | 充电箱 / 批次      | `box_code`（未删唯一）、`name`、`location`、`capacity`                                                                                                                                                                                                                                                                                                                                                                 |
| `rope_devices`             | 跳绳设备台账       | `device_sn`（未删唯一）、`qr_token`（未删唯一）、`rfid_uid`（可空，未删唯一）、`device_kind`（`hardware` · `phone_sim`）、`ownership`（`school_pool` · `personal`）、`box_id`、`slot_no`、`owner_student_id`（仅 `personal` 可填）、`dock_status`（`docked` · `undocked`）、`status`（`idle` · `in_use` · `low_battery` · `offline` · `maintenance`）、`battery`、`last_seen_at`                                       |
| `rope_sessions`            | 统一跳绳场次       | `academic_year_id`、`semester_id`、`session_type`（`practice` · `test` · `competition`）、`title`、`mode`（`countdown_60` · `countdown_120` · `free` · `target_count`）、`target_value`、`class_ids`（UUID 数组）、`pk_room_id`（可空，关联跨班/跨校 PK 房间）、`competition_rule`（JSONB）、`status`（`draft` · `ready` · `running` · `paused` · `finished` · `locked`）、`server_start_at`、`ended_at`、`created_by` |
| `rope_session_attendances` | 课堂拍照考勤       | `session_id`、`student_id`、`status`（`present` · `late` · `leave` · `absent`）、`method`（`photo_face` · `manual`）、`photo_file_id`（存学校私有桶）、`confirmed_by`；`(session_id, student_id)` 唯一                                                                                                                                                                                                                 |
| `rope_device_leases`       | 公用绳动态临时租约 | `device_id`、`student_id`、`session_id`、`bind_method`（`face_rfid` · `face_qr` · `manual_qr` · `auto_order` · `phone_sim`）、`bound_at`、`expires_at`、`released_at`、`release_reason`（`session_ended` · `docked_in_box` · `timeout` · `reassigned` · `manual`）；两个部分唯一索引（`WHERE released_at IS NULL`）：`device_id` 唯一、`(session_id, student_id)` 唯一                                                 |
| `rope_session_records`     | 场次成绩明细       | `session_id`、`student_id`、`device_id`、`jumps`、`trips`（断绳数）、`duration_sec`、`rpm_avg`、`rpm_peak`、`rank`、`synced_score_id`、`synced_submission_id`；`(session_id, student_id)` 唯一                                                                                                                                                                                                                         |

### 3.2 平台库轻量化 PK 协调表（`public` schema，T-237 引入）

用于同校跨老师或跨校连麦 PK，**绝不存放对方学校的学生敏感明细**，守住一校一 schema 隔离红线：

| 表名                   | 用途              | 核心字段与约束                                                                                                                                                                                                                                                 |
| :--------------------- | :---------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rope_pk_rooms`        | 跨班/跨校 PK 房间 | `invite_code`（6 位一次性码，未过期唯一）、`invite_expires_at`、`host_school_id`、`host_identity_id`、`mode`、`scoring_mode`（`avg_jumps` 人均 · `total_jumps` 总数）、`status`（`waiting` · `ready` · `running` · `finished`）、`server_start_at`、`ended_at` |
| `rope_pk_participants` | PK 参赛方快照     | `room_id`、`school_id`、`school_name`、`session_id`、`class_display_name`、`side`（`red` · `blue`）、`ready`、`participant_count`、`total_jumps`、`avg_jumps`、`is_winner`；`(room_id, school_id, session_id)` 唯一                                            |

---

## 4. 关键机制与状态机

### 4.1 公用绳动态领用与自动解绑

1. **领用**：学生经「人脸/点名」确认身份 + 「RFID / 二维码 / 手机模拟」识别跳绳，服务端在事务内校验该绳属于本校空闲公用绳并创建 `rope_device_leases`（默认租期 60 分钟）。
2. **四种自动解绑**：
   - **放回充电箱（`docked_in_box`）**：充电箱/网关（或模拟接口）上报 `dock_status = docked`，服务端立即关闭该绳有效租约。
   - **下课结束（`session_ended`）**：老师结束场次时，同事务批量释放该场次全部未关闭租约。
   - **超时兜底（`timeout`）**：worker 定时任务清理已过 `expires_at` 的租约，同时在领用校验前做惰性释放双保险。
   - **换人领用（`reassigned`）**：当跳绳不在 `running` 计时状态时，新学生刷脸/扫码领用会自动释放旧租约并建立新租约。

### 4.2 拍照考勤与未成年人隐私边界

- 考勤照片通过既有文件服务（T-111）存入本校私有桶，不生成公开链接，按系统参数配置保留期自动清理。
- 预留 `FaceRecognitionProvider` 接口（默认提供人工核对/模拟实现）；未来接入人脸识别前需校验学校已记录监护人授权状态，未授权学生走人工点名 + 扫码领绳。

### 4.3 实时通道（SSE + HTTP POST + Redis Pub/Sub）与手机模拟

- **下行实时推送（SSE）**：使用 NestJS 12 原生 `@Sse()` 提供房间事件流（按 `schoolId + sessionId` 订阅，PK 场景额外订阅 `pk_room_id`），由 Redis Pub/Sub 跨实例广播。老师点「开始 / 暂停 / 突然停止 / 切大屏视图」后，50–150ms 内实时推送到所有在线大屏与手机端；浏览器原生 `EventSource` 自动断线重连。
- **上行动作（HTTP POST）**：老师发令与跳绳端计数上报（每 500ms–1s 上报累计 `jumps`、`trips`、`battery`）均走普通 HTTP POST，100% 复用现有 `AuthGuard`、`SchoolAccessGuard`、幂等与审计；服务端校验单调递增，弱网断线由客户端本地缓存并在重连后补报。
- **手机传感器算法与单人演示模式**：加速度计波峰计次与断绳判定作为纯函数放在 `packages/domain` 并覆盖单测，H5 端同时提供手动点击/自动脉冲演示兜底；开发/测试环境额外提供群控台「一键模拟全班跳绳数据」开关（生产环境禁用），方便单人完整验收大屏与 PK 效果。

### 4.4 免登投屏大屏 + 老师手机遥控

1. 投屏大屏作为 `apps/web` 的独立公开路由 `/screen`（不套后台 `AppLayout`，无需新建第三个前端应用）；教室一体机打开 `/screen` 向后端申请临时 6 位投屏码与二维码（存 Redis，5 分钟有效，无数据权限）。
2. 老师手机 H5 扫码或输码调用配对接口，服务端校验 `rope:session:control` 与任教/带班范围后，通过 SSE 向大屏下发 `screen_token`（仅限当前 `schoolId + sessionId`，纯只读，2 小时有效，下课或断联即吊销）。
3. 老师在手机 H5 下场巡查时远程下发大屏指令：`VIEW_SWITCH`（考勤领绳屏 / 全班实时多排版屏 / PK 对决屏 / 领奖台屏）、`LAYOUT_SWITCH`（支持**气泡升空 / 50 柱频谱 / 科幻蜂窝 / 卡片矩阵 / 排行列表**多种排版一键切换，并记住偏好）、`START` / `PAUSE` / `STOP` / `SOUND_TOGGLE`。
4. 大屏全程脱敏，不展示证件号、手机号与完整学号。

### 4.5 跨班 / 跨校 6 位码连麦 PK

- 任意有 `rope:competition:control` 权限的普通体育老师或班主任，均可发起 PK 房间并生成 6 位一次性 PK 邀请码（10 分钟有效）；**单场同屏最多支持 8 个班级**（2 班自动进红蓝火花拉锯 PK 屏且双边各展示 16 人以上实时阵容矩阵/轮播；3–8 班自动进多班横向赛道竞速屏）。
- 同校另一位老师或兄弟学校老师（所在学校同样开通 `rope` 应用）输入 6 位码，用自己有权限的班级应战加入。
- **发令与急停权限**：双方均点击「已就绪」后，由**发起方（房主老师）**统一点击「开始 PK」；但**双方任意一位老师**均可点击「紧急暂停 / 停止」（防操场突发状况）。
- **均分口径与隐私隔离**：双方各自在自己学校库管理考勤、领绳与成绩明细；PK 房间只广播双方校名、班级展示名、**实际领绳参测人数**与实时总跳数/人均跳数（按实际参测人数计算人均，大屏同时明示双方参测人数），**严禁跨校读取对方学生明细**。

### 4.6 与 M3 运动记录与体测成绩联动

- **转存体测成绩草稿（`spec 19`）**：场次进入 `finished` 后，老师可一键将选中学生或全班成绩写入 `score_records`（`published = false`），自动按本校评分标准算分并回填 `synced_score_id`，防止重复转存。
- **同步运动记录（`spec 18`）**：课堂练习或学生自由模拟跳绳完成后，可同步写入 `sport_submissions` 或个人运动记录流水，并回填 `synced_submission_id`。

---

## 5. 错误码（`207xx`，T-230 已落地契约）

T-230 已在 `packages/contracts/src/errors.ts` 写入 `ropeErrors` 并进入统一错误表，前端直接按码展示文案。本节保留码表供 T-231～T-240 复用，不另设同义码。

| 错误码  | HTTP | 说明                                         |
| :------ | :--- | :------------------------------------------- |
| `20701` | 409  | 该跳绳正在被其他学生使用，请先解绑或更换设备 |
| `20702` | 409  | 跳绳正在计时中，当前不能解绑或换人           |
| `20703` | 400  | 跳绳处于离线或故障报修状态，不可领用         |
| `20704` | 409  | 场次当前状态不允许执行该控场操作             |
| `20705` | 400  | 投屏码或 PK 邀请码无效或已过期，请刷新后重试 |
| `20706` | 409  | 该场次成绩已转存过体测草稿，请勿重复操作     |
| `20707` | 400  | 该场次不属于你任教的班级或不可见             |
| `20708` | 409  | PK 房间人数已满或已开赛，不能再加入          |

---

## 6. 接口草案（落地时在 `packages/contracts` 正式定义）

| 域             | 方法与路径（学校内前缀 `/api/v1/schools/:schoolId/rope`）                                                                                                                | 说明                                                                                                         |
| :------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- |
| 设备台账       | `GET/POST/PATCH /boxes`、`GET/POST/PATCH/DELETE /devices`（T-231 已落地）                                                                                                | 充电箱维护（无删除）与跳绳 CRUD、故障状态维护、行级动作计算                                                  |
| 个人绑定       | `POST /devices/:id/personal-bind`、`DELETE /devices/:id/personal-bind`（T-231 已落地）                                                                                   | 学生个人自购绳长期绑定/解绑，本人在读与活跃租约校验                                                          |
| 场次与考勤     | `GET/POST/PATCH /sessions`、`GET/POST /sessions/:sessionId/attendance`（T-232 已落地）                                                                                   | 建课/建赛、状态机、拍照考勤与出勤核对；照片走 `POST /schools/:schoolId/files/rope-attendance-photo` 私有留档 |
| 动态领绳       | `POST /sessions/:id/leases`、`POST /sessions/:id/leases/auto`、`POST /devices/:id/dock`、`POST /sessions/:id/leases/:leaseId/release`（T-231 已落地）                    | 单人扫码/RFID/人脸领绳、按箱自动配对、回箱与手动释放、惰性超时                                               |
| 群控与实时通道 | `GET /sessions/:sessionId/stream`（SSE）、`POST /sessions/:sessionId/control`、`POST /sessions/:sessionId/telemetry`、`GET /sessions/:sessionId/records`（T-232 已落地） | 建流先发 `snapshot`，后续广播 `control/telemetry/attendance`；HTTP 发令与计数单调合并                        |
| 投屏配对       | `POST /api/v1/screen/pair-code`（公开）、`GET /api/v1/screen/stream`（SSE）、`POST /sessions/:id/screen/authorize`、`DELETE /sessions/:id/screen`                        | 一体机取投屏码与待机流、老师扫码授权大屏、断开投屏                                                           |
| 跨班/跨校 PK   | `POST /api/v1/rope/pk-rooms`、`POST /api/v1/rope/pk-rooms/join`、`GET /api/v1/rope/pk-rooms/:id/stream`（SSE）                                                           | 6 位 PK 码发起/应战、双校同步发令与红蓝聚合进度广播                                                          |
| 成绩联动与发布 | `POST /sessions/:id/sync-scores`、`POST /sessions/:id/publish`                                                                                                           | 一键转存体测草稿、比赛榜单发布与锁定                                                                         |

---

## 7. 分期实施（M4 · 阶段 T）

- **第一阶段（课堂核心闭环：T-230 ~ T-237）**：契约与学校库 v4 → 设备台账与动态领绳/worker 超时释放 → 拍照考勤与 SSE 群控通道 → 免登投屏码、手机遥控与转存体测草稿 → H5 手机传感器模拟跳绳（含 `packages/domain` 算法单测与家长只读查看）→ H5 教师遥控台 → Web 后台设备与场次管理页 → `apps/web` 独立公开免登投屏大屏 `/screen`。
- **第二阶段（随堂与跨班/跨校连麦 PK：T-238 ~ T-240）**：`public` 轻量化 PK 协调表与 6 位码连麦 PK 后端 → H5 教师 6 位码发起/应战控场 → 大屏红蓝实时 PK 视图、领奖台与战报榜单导出。
