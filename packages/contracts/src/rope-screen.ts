import { z } from "zod";
import { idSchema, timestampSchema, versionSchema } from "./common.js";
import { ropePairCodeSchema } from "./rope-pair-code.js";
import { ropePkRoomSchema } from "./rope-pk.js";
import {
  ropeControlResultSchema,
  ropeSessionAllowedActionSchema,
  ropeSessionStatusSchema,
} from "./rope-sessions.js";
import { sportItemCodeSchema } from "./sports.js";

/**
 * T-233 免登投屏、手机遥控与成绩联动契约（spec 20 第 4.4/4.6/6 节）。
 * 投屏码与 screenToken 只做不透明字符串形状校验，签发、TTL 与吊销在服务端。
 * 大屏 payload 只含班级展示名与计数，姓名、学号、证件、手机号永不出现。
 * 配对码 schema 已抽到 rope-pair-code.ts 叶子模块，避免与 rope-pk 循环依赖，
 * 并经 index.ts 统一再导出，调用方仍从 contracts 根导入。
 */
export { type RopePairCode, ropePairCodeSchema } from "./rope-pair-code.js";

export const ropeScreenPairParamsSchema = z.strictObject({
  pairCode: ropePairCodeSchema,
});
export const ropeScreenRemoteSchema = z
  .strictObject({
    command: z.enum([
      "VIEW_SWITCH",
      "LAYOUT_SWITCH",
      "START",
      "PAUSE",
      "STOP",
      "SOUND_TOGGLE",
    ]),
    view: z.enum(["attendance", "live", "pk", "podium"]).optional(),
    layout: z
      .enum(["bubble", "spectrum", "honeycomb", "cards", "ranking"])
      .optional(),
    soundOn: z.boolean().optional(),
    version: versionSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.command === "VIEW_SWITCH" && value.view === undefined)
      ctx.addIssue({
        code: "custom",
        path: ["view"],
        message: "切换视图必须指定目标视图",
      });
    if (value.command === "LAYOUT_SWITCH" && value.layout === undefined)
      ctx.addIssue({
        code: "custom",
        path: ["layout"],
        message: "切换排版必须指定目标排版",
      });
    if (value.command === "SOUND_TOGGLE" && value.soundOn === undefined)
      ctx.addIssue({
        code: "custom",
        path: ["soundOn"],
        message: "切换音效必须指定开关状态",
      });
  });
export type RopeScreenRemote = z.infer<typeof ropeScreenRemoteSchema>;

export const ropeScreenPairCodeSchema = z.strictObject({
  pairCode: ropePairCodeSchema,
  expiresAt: timestampSchema,
});
export type RopeScreenPairCode = z.infer<typeof ropeScreenPairCodeSchema>;

export const ropeScreenAuthorizeSchema = z.strictObject({
  pairCode: ropePairCodeSchema,
});
export type RopeScreenAuthorize = z.infer<typeof ropeScreenAuthorizeSchema>;

export const ropeScreenAuthorizeResultSchema = z.strictObject({
  screenToken: z.string().min(1).max(512),
  sessionId: idSchema,
  schoolId: idSchema,
  expiresAt: timestampSchema,
});
export type RopeScreenAuthorizeResult = z.infer<
  typeof ropeScreenAuthorizeResultSchema
>;

export const ropeScreenRemoteResultSchema = z.strictObject({
  command: ropeScreenRemoteSchema.shape.command,
  view: z.enum(["attendance", "live", "pk", "podium"]).nullable(),
  layout: z
    .enum(["bubble", "spectrum", "honeycomb", "cards", "ranking"])
    .nullable(),
  soundOn: z.boolean().nullable(),
  sessionStatus: ropeSessionStatusSchema.nullable(),
  sessionVersion: versionSchema.nullable(),
  serverTime: timestampSchema,
  detail: ropeControlResultSchema.optional(),
});
export type RopeScreenRemoteResult = z.infer<
  typeof ropeScreenRemoteResultSchema
>;

export const ropeScreenStudentSchema = z.strictObject({
  studentId: idSchema,
  jumps: z.int().min(0).max(10_000_000),
  trips: z.int().min(0).max(10_000_000),
  durationSec: z.int().min(0).max(10_000_000),
  syncedScoreId: idSchema.nullable(),
  syncedSubmissionId: idSchema.nullable(),
});

export const ropeScreenSessionSchema = z.strictObject({
  id: idSchema,
  title: z.string().trim().min(1).max(200),
  status: ropeSessionStatusSchema,
  serverStartAt: timestampSchema.nullable(),
  endedAt: timestampSchema.nullable(),
  classNames: z.array(z.string().trim().min(1).max(128)),
  students: z.array(ropeScreenStudentSchema),
  allowedActions: z.array(ropeSessionAllowedActionSchema),
  /** T-240：本场次所属 PK 房（未建房为 null），大屏据此订阅公开 PK 聚合流。 */
  pkRoomId: idSchema.nullable(),
});

/** 大屏快照：只给计数与班级展示名；状态 finished/locked 后 screen_token 由服务端吊销，流为 waiting。 */
export const ropeScreenStreamSnapshotSchema = z.strictObject({
  type: z.literal("snapshot"),
  screenState: z.literal("live"),
  session: ropeScreenSessionSchema,
  serverTime: timestampSchema,
});
export const ropeScreenWaitingSchema = z.strictObject({
  type: z.literal("waiting"),
  pairCode: ropePairCodeSchema.optional(),
  expiresAt: timestampSchema.optional(),
  serverTime: timestampSchema,
});
/**
 * 配对成功桥接事件（T-237）：免登大屏的 waiting 流保持连接，老师用投屏码
 * 授权后服务端经同一条流把 screenToken 推回大屏，大屏再凭令牌重连正式流。
 * 令牌只经这条 SSE 回送，不进日志与审计明细。
 */
export const ropeScreenAuthorizedSchema = z.strictObject({
  type: z.literal("authorized"),
  screenToken: z.string().min(1).max(512),
  sessionId: idSchema,
  schoolId: idSchema,
  expiresAt: timestampSchema,
  serverTime: timestampSchema,
});
export type RopeScreenAuthorized = z.infer<typeof ropeScreenAuthorizedSchema>;
export const ropeScreenRemoteEventSchema = z.strictObject({
  type: z.literal("remote"),
  command: ropeScreenRemoteSchema.shape.command,
  view: z.enum(["attendance", "live", "pk", "podium"]).nullable(),
  layout: z
    .enum(["bubble", "spectrum", "honeycomb", "cards", "ranking"])
    .nullable(),
  soundOn: z.boolean().nullable(),
  serverTime: timestampSchema,
});
/**
 * T-240 大屏 PK 事件：免登流按 screen_token 校验参赛场次后订阅 PK 房聚合流，
 * 事件只含房间聚合快照（校名、班级展示名、计数、胜方），不含学生明细；
 * 邀请码在公开流里恒为 null，由服务端 decorate 时按校过滤。
 */
export const ropeScreenPkSnapshotSchema = z.strictObject({
  type: z.literal("pk-snapshot"),
  room: ropePkRoomSchema,
  serverTime: timestampSchema,
});
export type RopeScreenPkSnapshot = z.infer<typeof ropeScreenPkSnapshotSchema>;
export const ropeScreenPkRoomSchema = z.strictObject({
  type: z.literal("pk-room"),
  room: ropePkRoomSchema,
  serverTime: timestampSchema,
});
export type RopeScreenPkRoomEvent = z.infer<typeof ropeScreenPkRoomSchema>;
export const ropeScreenStreamEventSchema = z.discriminatedUnion("type", [
  ropeScreenStreamSnapshotSchema,
  ropeScreenWaitingSchema,
  ropeScreenAuthorizedSchema,
  ropeScreenRemoteEventSchema,
  ropeScreenPkSnapshotSchema,
  ropeScreenPkRoomSchema,
  z.strictObject({
    type: z.literal("control"),
    sessionId: idSchema,
    status: ropeSessionStatusSchema,
    serverTime: timestampSchema,
  }),
  z.strictObject({
    type: z.literal("telemetry"),
    studentId: idSchema,
    jumps: z.int().min(0).max(10_000_000),
    trips: z.int().min(0).max(10_000_000),
    durationSec: z.int().min(0).max(10_000_000),
    serverTime: timestampSchema,
  }),
  z.strictObject({
    type: z.literal("revoked"),
    sessionId: idSchema.nullable(),
    serverTime: timestampSchema,
  }),
]);
export type RopeScreenStreamEvent = z.infer<typeof ropeScreenStreamEventSchema>;

export const ropeScreenDisconnectSchema = z.strictObject({});
export const ropeScreenDisconnectResultSchema = z.strictObject({
  revoked: z.literal(true),
});

export const syncRopeScoresSchema = z
  .strictObject({
    sportItemCode: sportItemCodeSchema.default("rope-skipping"),
    studentIds: z.array(idSchema).max(500).optional(),
    syncSportSubmission: z.boolean().default(true),
  })
  .superRefine((value, ctx) => {
    if (
      value.studentIds &&
      new Set(value.studentIds).size !== value.studentIds.length
    )
      ctx.addIssue({
        code: "custom",
        path: ["studentIds"],
        message: "转存学生不能重复",
      });
  });
export type SyncRopeScores = z.infer<typeof syncRopeScoresSchema>;

export const ropeScoreSyncItemSchema = z.strictObject({
  studentId: idSchema,
  recordId: idSchema,
  syncedScoreId: idSchema.nullable(),
  syncedSubmissionId: idSchema.nullable(),
  scoreId: idSchema.nullable(),
  score: z.int().min(0).max(100).nullable(),
  level: z.enum(["excellent", "good", "pass", "fail"]).nullable(),
  skippedReason: z
    .enum(["already_synced", "score_exists", "no_standard", "submission_only"])
    .nullable(),
});
export const ropeScoreSyncResultSchema = z.strictObject({
  sessionId: idSchema,
  sportItemCode: sportItemCodeSchema,
  syncedCount: z.int().min(0),
  submissionCount: z.int().min(0),
  skippedCount: z.int().min(0),
  items: z.array(ropeScoreSyncItemSchema),
});
export type RopeScoreSyncResult = z.infer<typeof ropeScoreSyncResultSchema>;

export const ropePublishRequestSchema = z.strictObject({
  version: versionSchema.optional(),
});
export const ropePublishResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  status: z.literal("locked"),
});
export type RopePublishResult = z.infer<typeof ropePublishResultSchema>;

export const ropeScreenPairCodeExample: RopeScreenPairCode = {
  pairCode: "482916",
  expiresAt: "2026-09-01T08:05:00+08:00",
};
export const ropeScreenSnapshotExample: RopeScreenStreamEvent = {
  type: "snapshot",
  screenState: "live",
  session: {
    id: "01955635-2780-7000-8000-000000000201",
    title: "初二三班跳绳练习",
    status: "running",
    serverStartAt: "2026-09-01T08:00:00+08:00",
    endedAt: null,
    classNames: ["初二三班"],
    students: [
      {
        studentId: "01955635-2780-7000-8000-000000000207",
        jumps: 128,
        trips: 3,
        durationSec: 58,
        syncedScoreId: null,
        syncedSubmissionId: null,
      },
    ],
    allowedActions: ["control"],
    pkRoomId: null,
  },
  serverTime: "2026-09-01T08:01:00+08:00",
};
