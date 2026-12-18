import { z } from "zod";
import {
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  timestampSchema,
  versionSchema,
} from "./common.js";

/**
 * T-232 跳绳场次、拍照考勤、课堂群控与计数上报契约（spec 20 第 3.1/4.2/4.3/6 节）。
 * 场次状态机与群控命令的合法迁移在服务端校验；契约只做形状与取值域校验。
 * 计数上报用单调合并：客户端可补报旧值，服务端取 max 后不回退。
 */
export const ropeSessionTypeSchema = z.enum([
  "practice",
  "test",
  "competition",
]);
export const ropeSessionModeSchema = z.enum([
  "countdown_60",
  "countdown_120",
  "free",
  "target_count",
]);
export const ropeSessionStatusSchema = z.enum([
  "draft",
  "ready",
  "running",
  "paused",
  "finished",
  "locked",
]);
export const ropeAttendanceStatusSchema = z.enum([
  "present",
  "late",
  "leave",
  "absent",
]);
export const ropeAttendanceMethodSchema = z.enum(["photo_face", "manual"]);
export const ropeControlCommandSchema = z.enum([
  "READY",
  "START",
  "PAUSE",
  "RESUME",
  "STOP",
  "FINISH",
  "LOCK",
]);

const text = (max: number) => z.string().trim().min(1).max(max);
const count = z.int().min(0).max(10_000_000);

export const ropeSessionListQuerySchema = z.strictObject({
  ...paginationQuerySchema.shape,
  keyword: text(100).optional(),
  status: ropeSessionStatusSchema.optional(),
  academicYearId: idSchema.optional(),
  semesterId: idSchema.optional(),
});

const sessionFields = {
  academicYearId: idSchema,
  semesterId: idSchema,
  sessionType: ropeSessionTypeSchema.default("practice"),
  title: text(200),
  mode: ropeSessionModeSchema.default("free"),
  targetValue: z.int().min(1).max(10_000_000).optional().nullable(),
  classIds: z.array(idSchema).min(1).max(100),
  competitionRule: z.record(z.string(), z.unknown()).optional(),
};
export const createRopeSessionSchema = z
  .strictObject(sessionFields)
  .superRefine((value, ctx) => {
    if (value.mode === "target_count" && value.targetValue == null)
      ctx.addIssue({
        code: "custom",
        path: ["targetValue"],
        message: "目标计数模式必须填写目标值",
      });
    if (new Set(value.classIds).size !== value.classIds.length)
      ctx.addIssue({
        code: "custom",
        path: ["classIds"],
        message: "班级不能重复",
      });
  });
export type CreateRopeSession = z.infer<typeof createRopeSessionSchema>;

export const updateRopeSessionSchema = z
  .strictObject({
    ...sessionFields,
    version: versionSchema,
  })
  .superRefine((value, ctx) => {
    if (value.mode === "target_count" && value.targetValue == null)
      ctx.addIssue({
        code: "custom",
        path: ["targetValue"],
        message: "目标计数模式必须填写目标值",
      });
    if (new Set(value.classIds).size !== value.classIds.length)
      ctx.addIssue({
        code: "custom",
        path: ["classIds"],
        message: "班级不能重复",
      });
  });
export type UpdateRopeSession = z.infer<typeof updateRopeSessionSchema>;

export const ropeSessionMutationResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  status: ropeSessionStatusSchema,
});
export type RopeSessionMutationResult = z.infer<
  typeof ropeSessionMutationResultSchema
>;

export const ropeSessionAllowedActionSchema = z.enum([
  "update",
  "attendance",
  "control",
  "telemetry",
]);
export const ropeSessionSchema = z.strictObject({
  id: idSchema,
  academicYearId: idSchema,
  semesterId: idSchema,
  sessionType: ropeSessionTypeSchema,
  title: text(200),
  mode: ropeSessionModeSchema,
  targetValue: z.int().min(1).max(10_000_000).nullable(),
  classIds: z.array(idSchema),
  pkRoomId: idSchema.nullable(),
  competitionRule: z.record(z.string(), z.unknown()),
  status: ropeSessionStatusSchema,
  serverStartAt: timestampSchema.nullable(),
  endedAt: timestampSchema.nullable(),
  createdBy: idSchema.nullable(),
  version: versionSchema,
  attendanceCount: z.int().min(0),
  presentCount: z.int().min(0),
  recordCount: z.int().min(0),
  allowedActions: z.array(ropeSessionAllowedActionSchema),
});
export type RopeSession = z.infer<typeof ropeSessionSchema>;
export const ropeSessionListSchema = paginatedSchema(ropeSessionSchema);
export type RopeSessionListQuery = z.infer<typeof ropeSessionListQuerySchema>;

export const ropeControlSchema = z.strictObject({
  command: ropeControlCommandSchema,
  version: versionSchema.optional(),
});
export type RopeControl = z.infer<typeof ropeControlSchema>;

export const ropeControlResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  status: ropeSessionStatusSchema,
  command: ropeControlCommandSchema,
  serverTime: timestampSchema,
});
export type RopeControlResult = z.infer<typeof ropeControlResultSchema>;

export const submitRopeAttendanceSchema = z.strictObject({
  studentId: idSchema,
  status: ropeAttendanceStatusSchema.default("present"),
  method: ropeAttendanceMethodSchema.default("manual"),
  photoFileId: idSchema.optional().nullable(),
  version: versionSchema.optional(),
});
export type SubmitRopeAttendance = z.infer<typeof submitRopeAttendanceSchema>;

export const ropeAttendanceAllowedActionSchema = z.enum(["update"]);
export const ropeAttendanceSchema = z.strictObject({
  id: idSchema,
  sessionId: idSchema,
  studentId: idSchema,
  status: ropeAttendanceStatusSchema,
  method: ropeAttendanceMethodSchema,
  photoFileId: idSchema.nullable(),
  confirmedBy: idSchema.nullable(),
  version: versionSchema,
  allowedActions: z.array(ropeAttendanceAllowedActionSchema),
});
export type RopeAttendance = z.infer<typeof ropeAttendanceSchema>;
export const ropeAttendanceMutationResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
});
export const ropeAttendanceListSchema = paginatedSchema(ropeAttendanceSchema);

export const ropeTelemetrySchema = z.strictObject({
  studentId: idSchema,
  deviceId: idSchema.optional().nullable(),
  jumps: count,
  trips: count,
  durationSec: count.optional(),
  rpmAvg: count.optional().nullable(),
  rpmPeak: count.optional().nullable(),
  battery: z.int().min(0).max(100).optional().nullable(),
  clientSeq: z.int().min(0).max(1_000_000_000).optional(),
});
export type RopeTelemetry = z.infer<typeof ropeTelemetrySchema>;

export const ropeRecordAllowedActionSchema = z.enum(["view"]);
export const ropeRecordSchema = z.strictObject({
  id: idSchema,
  sessionId: idSchema,
  studentId: idSchema,
  deviceId: idSchema.nullable(),
  jumps: count,
  trips: count,
  durationSec: count,
  rpmAvg: count.nullable(),
  rpmPeak: count.nullable(),
  rank: z.int().min(1).nullable(),
  syncedScoreId: idSchema.nullable(),
  syncedSubmissionId: idSchema.nullable(),
  version: versionSchema,
  allowedActions: z.array(ropeRecordAllowedActionSchema),
});
export type RopeRecord = z.infer<typeof ropeRecordSchema>;
export const ropeRecordListSchema = paginatedSchema(ropeRecordSchema);
export const ropeRecordListQuerySchema = z.strictObject({
  ...paginationQuerySchema.shape,
  keyword: text(100).optional(),
});

/** SSE 下行事件：control 为群控状态变更，telemetry 为单调合并后的最新计数，attendance 为考勤变更，snapshot 为连接建立时的全量快照。 */
export const ropeStreamEventSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("snapshot"),
    sessionId: idSchema,
    schoolId: idSchema,
    status: ropeSessionStatusSchema,
    serverTime: timestampSchema,
    records: z.array(ropeRecordSchema),
    attendances: z.array(ropeAttendanceSchema),
  }),
  z.strictObject({
    type: z.literal("control"),
    sessionId: idSchema,
    schoolId: idSchema,
    command: ropeControlCommandSchema,
    status: ropeSessionStatusSchema,
    version: versionSchema,
    serverTime: timestampSchema,
  }),
  z.strictObject({
    type: z.literal("telemetry"),
    sessionId: idSchema,
    schoolId: idSchema,
    record: ropeRecordSchema,
    clientSeq: z.int().min(0).nullable(),
    serverTime: timestampSchema,
  }),
  z.strictObject({
    type: z.literal("attendance"),
    sessionId: idSchema,
    schoolId: idSchema,
    attendance: ropeAttendanceSchema,
    serverTime: timestampSchema,
  }),
]);
export type RopeStreamEvent = z.infer<typeof ropeStreamEventSchema>;

export const ropeSessionExample: RopeSession = {
  id: "01955635-2780-7000-8000-000000000201",
  academicYearId: "01955635-2780-7000-8000-000000000202",
  semesterId: "01955635-2780-7000-8000-000000000203",
  sessionType: "practice",
  title: "初二三班跳绳练习",
  mode: "countdown_60",
  targetValue: null,
  classIds: ["01955635-2780-7000-8000-000000000204"],
  pkRoomId: null,
  competitionRule: {},
  status: "draft",
  serverStartAt: null,
  endedAt: null,
  createdBy: "01955635-2780-7000-8000-000000000205",
  version: 0,
  attendanceCount: 0,
  presentCount: 0,
  recordCount: 0,
  allowedActions: ["update", "attendance", "control"],
};
export const ropeAttendanceExample: RopeAttendance = {
  id: "01955635-2780-7000-8000-000000000206",
  sessionId: ropeSessionExample.id,
  studentId: "01955635-2780-7000-8000-000000000207",
  status: "present",
  method: "photo_face",
  photoFileId: "01955635-2780-7000-8000-000000000208",
  confirmedBy: ropeSessionExample.createdBy,
  version: 0,
  allowedActions: ["update"],
};
export const ropeRecordExample: RopeRecord = {
  id: "01955635-2780-7000-8000-000000000209",
  sessionId: ropeSessionExample.id,
  studentId: ropeAttendanceExample.studentId,
  deviceId: null,
  jumps: 128,
  trips: 3,
  durationSec: 58,
  rpmAvg: 132,
  rpmPeak: 160,
  rank: null,
  syncedScoreId: null,
  syncedSubmissionId: null,
  version: 2,
  allowedActions: ["view"],
};
