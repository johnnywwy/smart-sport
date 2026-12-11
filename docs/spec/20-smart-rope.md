# 20 · 智能跳绳与课堂群控（M4）

面向学校体育课堂与随堂/跨班轻量跳绳赛的智能跳绳接入、拍照考勤、公用绳动态领用与自动解绑、教师群控发令、教室大屏免登投屏与手机遥控，以及向运动记录（spec 18）和体测成绩（spec 19）的数据联动。

---

## 1. 目标与范围

- **统一设备协议**：学校公用跳绳、学生自购个人跳绳、以及 **H5 手机传感器模拟跳绳**（`DeviceMotion` 加速度计 + 模拟兜底）全部接入同一套设备与实时上报协议；未来采购真实硬件（蓝牙基站 / RFID / 智能充电箱）只需接入网关 Adapter，业务代码无需改动。
- **拍照考勤与动态领绳**：老师拍照留档考勤（预留 `FaceRecognitionProvider` 抽象接口，现阶段支持人工核对），未买绳的学生通过「人脸/点名 + 跳绳 RFID/二维码」实现短期动态领用，**下课或放回充电箱即自动解绑**（带租期超时兜底）。
- **课堂群控与手机遥控大屏**：教室一体机免登打开 `/screen` 显示投屏码，老师用手机 H5 扫码配对后下场巡查并远程遥控大屏画面与发令计时，下课自动作废大屏令牌。
- **随堂 / 跨班轻量跳绳赛**：复用同一套场次、设备配对与投屏大屏，支持体育课内即时发起**班内个人/小组 PK 赛**、**多班同时上课的班际对抗赛**（免繁琐报名检录，当堂开赛、大屏实时看榜、下课即出成绩）。
- **与 M3 现有模块联动**：课堂测试结束后一键转存为体测成绩草稿（`spec 19`），并同步写入学生运动记录（`spec 18`）。
- **不做**：需要提前报名、秩序册编排与裁判分工的综合校运会/跨校联赛（留给后续独立综合赛事模块）、AI 动作纠错与视频分析、第三方硬件厂商私有协议绑定。

---

## 2. 应用、权限与数据范围

在 `packages/contracts` 声明独立应用 `rope`（智能跳绳），学校按 `spec 07` 订阅开通后可用；未开通返回 `13001`，Web 后台与 H5 均隐藏对应入口。

| 功能模块        | 权限码前缀         | 动作                                                | 说明                                                       |
| :-------------- | :----------------- | :-------------------------------------------------- | :--------------------------------------------------------- |
| 设备与充电箱    | `rope:device`      | `view`、`create`、`update`、`delete`、`bind`        | 充电箱与跳绳台账、个人绑定、公用绳动态领用与解绑           |
| 课堂群控与考勤  | `rope:session`     | `view`、`create`、`update`、`control`、`sync_score` | 建课、拍照考勤、群控发令、大屏投屏配对与遥控、转存体测草稿 |
| 随堂/跨班跳绳赛 | `rope:competition` | `view`、`create`、`update`、`control`、`publish`    | 即时建赛、班内/跨班对抗控场、发布与锁定榜单                |

**数据范围口径（遵守 spec 05）：**

- **教师**：只能对本人任教班级（行政班 + 教学班）创建课堂场次、考勤、群控与转存成绩；非任教班级返回 `404`。
- **学生**：只能绑定/解绑本人个人跳绳、使用手机模拟跳绳加入本人所属场次、查看本人课堂与比赛记录。
- **家长**：只读查看已绑定孩子的课堂跳绳与比赛记录，不能操作设备或代跳。
- **学校管理员**：可管理本校充电箱、公用跳绳台账与校内跳绳比赛。
- **大屏只读令牌（`screen_token`）**：仅绑定单个 `schoolId + sessionId`，纯只读，不能调用任何写接口，下课或断联即吊销。

---

## 3. 核心数据设计（学校库 `school_*`，迁移 v4）

全部业务表建在学校独立 schema（经 `TenantService.forSchool()` 访问），不建指向 `public` 的外键；公共字段、UUID v7、软删除部分唯一索引与乐观锁遵循 `spec 00`。

| 表名                       | 用途               | 核心字段与约束                                                                                                                                                                                                                                                                                                                                                                                             |
| :------------------------- | :----------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rope_boxes`               | 充电箱 / 批次      | `box_code`（未删唯一）、`name`、`location`、`capacity`                                                                                                                                                                                                                                                                                                                                                     |
| `rope_devices`             | 跳绳设备台账       | `device_sn`（未删唯一）、`qr_token`（未删唯一）、`rfid_uid`（可空，未删唯一）、`device_kind`（`hardware` · `phone_sim`）、`ownership`（`school_pool` · `personal`）、`box_id`、`slot_no`、`owner_student_id`（仅 `personal` 可填）、`dock_status`（`docked` · `undocked`）、`status`（`idle` · `in_use` · `low_battery` · `offline` · `maintenance`）、`battery`、`last_seen_at`                           |
| `rope_sessions`            | 统一跳绳场次       | `academic_year_id`、`semester_id`、`session_type`（`practice` · `test` · `competition`）、`title`、`mode`（`countdown_60` · `countdown_120` · `free` · `target_count`）、`target_value`、`class_ids`（UUID 数组）、`competition_rule`（JSONB：班内个人/小组 PK 或跨班对抗赛制）、`status`（`draft` · `ready` · `running` · `paused` · `finished` · `locked`）、`server_start_at`、`ended_at`、`created_by` |
| `rope_session_attendances` | 课堂拍照考勤       | `session_id`、`student_id`、`status`（`present` · `late` · `leave` · `absent`）、`method`（`photo_face` · `manual`）、`photo_file_id`（存学校私有桶）、`confirmed_by`；`(session_id, student_id)` 唯一                                                                                                                                                                                                     |
| `rope_device_leases`       | 公用绳动态临时租约 | `device_id`、`student_id`、`session_id`、`bind_method`（`face_rfid` · `face_qr` · `manual_qr` · `auto_order` · `phone_sim`）、`bound_at`、`expires_at`、`released_at`、`release_reason`（`session_ended` · `docked_in_box` · `timeout` · `reassigned` · `manual`）；两个部分唯一索引（`WHERE released_at IS NULL`）：`device_id` 唯一、`(session_id, student_id)` 唯一                                     |
| `rope_session_records`     | 场次成绩明细       | `session_id`、`student_id`、`device_id`、`jumps`、`trips`（断绳数）、`duration_sec`、`rpm_avg`、`rpm_peak`、`rank`、`synced_score_id`、`synced_submission_id`；`(session_id, student_id)` 唯一                                                                                                                                                                                                             |

---

## 4. 关键机制与状态机

### 4.1 公用绳动态领用与自动解绑

1. **领用**：学生经「人脸/点名」确认身份 + 「RFID / 二维码 / 手机模拟」识别跳绳，服务端在事务内校验该绳属于本校空闲公用绳并创建 `rope_device_leases`（默认租期 60 分钟）。
2. **四种自动解绑**：
   - **放回充电箱（`docked_in_box`）**：充电箱/网关（或模拟接口）上报 `dock_status = docked`，服务端立即关闭该绳有效租约。
   - **下课结束（`session_ended`）**：老师结束场次时，同事务批量释放该场次全部未关闭租约。
   - **超时兜底（`timeout`）**：后台定时任务自动释放已过 `expires_at` 的租约。
   - **换人领用（`reassigned`）**：当跳绳不在 `running` 计时状态时，新学生刷脸/扫码领用会自动释放旧租约并建立新租约。

### 4.2 拍照考勤与未成年人隐私边界

- 考勤照片通过既有文件服务（T-111）存入本校私有桶，不生成公开链接，按系统参数配置保留期自动清理。
- 预留 `FaceRecognitionProvider` 接口（默认提供人工核对/模拟实现）；未来接入人脸识别前需校验学校已记录监护人授权状态，未授权学生走人工点名 + 扫码领绳。

### 4.3 实时群控、手机模拟与大屏投屏遥控

- **实时通道**：NestJS WebSocket 按 `schoolId + sessionId` 分房间，Redis Pub/Sub 支持多实例广播。
- **统一发令**：老师发令 `START` 时由服务端下发统一 `serverStartAt`（含 3 秒倒计时），消除多台手机时钟偏差；跳绳端（真实网关或 H5 手机传感器）每 500ms–1s 上报累计 `jumps`、`trips`、`battery`，服务端校验单调递增，弱网断线由客户端本地缓存并在重连后补报。
- **免登投屏 + 手机遥控**：
  1. 教室一体机打开 `/screen` 向后端申请临时 6 位投屏码与二维码（存 Redis，5 分钟有效，无数据权限）。
  2. 老师手机 H5 扫码或输码调用配对接口，服务端校验 `rope:session:control` 与任教范围后，向大屏下发 `screen_token`（仅限当前 `schoolId + sessionId`，纯只读，2 小时有效，下课或断联即吊销）。
  3. 老师在手机 H5 下场巡查时远程下发大屏指令：`VIEW_SWITCH`（考勤领绳屏 / 实时榜单屏 / 领奖台屏）、`START` / `PAUSE` / `FINISH` / `SOUND_TOGGLE`。
  4. 大屏全程脱敏，不展示证件号、手机号与完整学号。

### 4.4 与 M3 运动记录与体测成绩联动

- **转存体测成绩草稿（`spec 19`）**：场次进入 `finished` 后，老师可一键将选中学生或全班成绩写入 `score_records`（`published = false`），自动按本校评分标准算分并回填 `synced_score_id`，防止重复转存。
- **同步运动记录（`spec 18`）**：课堂练习或学生自由模拟跳绳完成后，可同步写入 `sport_submissions` 或个人运动记录流水，并回填 `synced_submission_id`。

---

## 5. 预留错误码（`207xx`，契约落地时同步写入 spec 00）

| 错误码  | HTTP | 说明                                         |
| :------ | :--- | :------------------------------------------- |
| `20701` | 409  | 该跳绳正在被其他学生使用，请先解绑或更换设备 |
| `20702` | 409  | 跳绳正在计时中，当前不能解绑或换人           |
| `20703` | 400  | 跳绳处于离线或故障报修状态，不可领用         |
| `20704` | 409  | 场次当前状态不允许执行该控场操作             |
| `20705` | 400  | 投屏码无效或已过期，请刷新大屏后重试         |
| `20706` | 409  | 该场次成绩已转存过体测草稿，请勿重复操作     |
| `20707` | 400  | 该场次不属于你任教的班级或不可见             |

---

## 6. 接口草案（落地时在 `packages/contracts` 正式定义）

| 域             | 方法与路径（前缀 `/api/v1/schools/:schoolId/rope`）                                                           | 说明                                                     |
| :------------- | :------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------- |
| 设备台账       | `GET/POST /boxes`、`GET/POST/PATCH/DELETE /devices`                                                           | 充电箱与跳绳 CRUD、故障状态维护                          |
| 个人绑定       | `POST /devices/:id/personal-bind`、`DELETE /devices/:id/personal-bind`                                        | 学生个人自购绳长期绑定/解绑                              |
| 场次与考勤     | `GET/POST/PATCH /sessions`、`POST /sessions/:id/attendance`                                                   | 建课/建赛、拍照考勤与出勤核对                            |
| 动态领绳       | `POST /sessions/:id/leases`、`POST /sessions/:id/leases/auto`、`POST /devices/:id/dock`                       | 单人扫码/RFID/人脸领绳、按箱自动配对、放回充电箱自动解绑 |
| 群控与上报     | `POST /sessions/:id/control`、`POST /sessions/:id/telemetry` + WS `/ws/rope`                                  | 开始/暂停/结束/切视图发令、手机模拟或网关实时上报        |
| 投屏配对       | `POST /api/v1/screen/pair-code`（公开）、`POST /sessions/:id/screen/authorize`、`DELETE /sessions/:id/screen` | 一体机取投屏码、老师扫码授权大屏、断开投屏               |
| 成绩联动与比赛 | `POST /sessions/:id/sync-scores`、`POST /sessions/:id/publish`                                                | 一键转存体测草稿、比赛榜单发布与锁定                     |

---

## 7. 建议分期实施（M4 · 阶段 T）

- **第一阶段（课堂核心闭环：T-230 ~ T-235）**：契约与学校库 v4 迁移 → 设备台账与动态领绳/自动解绑 → 拍照考勤与群控/投屏后端 + WebSocket → H5 手机传感器模拟跳绳与教师遥控台 → Web 后台设备/场次页 + 独立免登投屏大屏 `/screen` + 一键转存体测草稿。
- **第二阶段（随堂与跨班轻量跳绳赛：T-236 ~ T-237）**：基于 `rope_sessions(competition)` 补齐班内个人/小组 PK 赛、多班同时上课的跨班对抗赛、赛后大屏领奖台与榜单导出。
