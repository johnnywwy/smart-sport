import { z } from "zod";
import { idSchema, timestampSchema, versionSchema } from "./common.js";
import { ropePairCodeSchema } from "./rope-pair-code.js";
import { ropeSessionModeSchema } from "./rope-sessions.js";

/**
 * T-238 跨班/跨校连麦 PK 契约（spec 20 第 3.2/4.5/6 节）。
 * PK 房间只承载聚合快照（校名、班级展示名、参测人数、总/人均次数），
 * 永不承载对方学校的学生明细；学生明细只留在各自学校库。
 */
export const ropePkRoomStatusSchema = z.enum([
  "waiting",
  "ready",
  "running",
  "paused",
  "finished",
]);
export type RopePkRoomStatus = z.infer<typeof ropePkRoomStatusSchema>;
export const ropePkScoringModeSchema = z.enum(["avg_jumps", "total_jumps"]);
export type RopePkScoringMode = z.infer<typeof ropePkScoringModeSchema>;
export const ropePkSideSchema = z.enum(["red", "blue"]);
export type RopePkSide = z.infer<typeof ropePkSideSchema>;
export const ropePkRoomAllowedActionSchema = z.enum([
  "ready",
  "start",
  "pause",
  "resume",
  "stop",
  "publish",
]);
export const ropePkControlCommandSchema = z.enum([
  "START",
  "PAUSE",
  "RESUME",
  "STOP",
]);
export type RopePkControlCommand = z.infer<typeof ropePkControlCommandSchema>;

export const ropePkRoomIdParamsSchema = z.strictObject({
  id: idSchema,
});
export const ropePkRoomQuerySchema = z.strictObject({
  schoolId: idSchema,
  sessionId: idSchema.optional(),
});

export const createRopePkRoomSchema = z.strictObject({
  schoolId: idSchema,
  sessionId: idSchema,
  mode: ropeSessionModeSchema.optional(),
  scoringMode: ropePkScoringModeSchema.default("avg_jumps"),
});
export type CreateRopePkRoom = z.infer<typeof createRopePkRoomSchema>;

export const joinRopePkRoomSchema = z.strictObject({
  inviteCode: ropePairCodeSchema,
  schoolId: idSchema,
  sessionId: idSchema,
});
export type JoinRopePkRoom = z.infer<typeof joinRopePkRoomSchema>;

export const ropePkReadySchema = z.strictObject({
  schoolId: idSchema,
  sessionId: idSchema,
  ready: z.boolean(),
  version: versionSchema.optional(),
});
export type RopePkReady = z.infer<typeof ropePkReadySchema>;

export const ropePkControlSchema = z.strictObject({
  schoolId: idSchema,
  sessionId: idSchema.optional(),
  command: ropePkControlCommandSchema,
  version: versionSchema.optional(),
});
export type RopePkControl = z.infer<typeof ropePkControlSchema>;

export const ropePkPublishSchema = z.strictObject({
  schoolId: idSchema,
  sessionId: idSchema.optional(),
  version: versionSchema.optional(),
});
export type RopePkPublish = z.infer<typeof ropePkPublishSchema>;

export const ropePkParticipantAllowedActionSchema = z.enum([
  "ready",
  "control",
]);
export const ropePkParticipantSchema = z.strictObject({
  id: idSchema,
  schoolId: idSchema,
  schoolName: z.string().trim().min(1).max(128),
  sessionId: idSchema,
  classDisplayName: z.string().trim().min(1).max(256),
  side: ropePkSideSchema,
  ready: z.boolean(),
  participantCount: z.int().min(0).max(100000),
  totalJumps: z.int().min(0).max(100000000),
  avgJumps: z.number().min(0).max(100000000),
  isWinner: z.boolean(),
  allowedActions: z.array(ropePkParticipantAllowedActionSchema),
});
export type RopePkParticipant = z.infer<typeof ropePkParticipantSchema>;

export const ropePkRoomSchema = z.strictObject({
  id: idSchema,
  // 邀请码仅房主可见；非房主快照为 null，避免跨校广播泄露未过期码
  inviteCode: ropePairCodeSchema.nullable(),
  inviteExpiresAt: timestampSchema.nullable(),
  hostSchoolId: idSchema,
  hostIdentityId: idSchema,
  mode: ropeSessionModeSchema,
  scoringMode: ropePkScoringModeSchema,
  status: ropePkRoomStatusSchema,
  serverStartAt: timestampSchema.nullable(),
  endedAt: timestampSchema.nullable(),
  version: versionSchema,
  participants: z.array(ropePkParticipantSchema).max(8),
  allowedActions: z.array(ropePkRoomAllowedActionSchema),
});
export type RopePkRoom = z.infer<typeof ropePkRoomSchema>;

export const ropePkRoomListSchema = z.strictObject({
  items: z.array(ropePkRoomSchema),
  total: z.int().min(0),
});
export type RopePkRoomList = z.infer<typeof ropePkRoomListSchema>;

export const ropePkControlResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  status: ropePkRoomStatusSchema,
  command: ropePkControlCommandSchema,
  serverTime: timestampSchema,
  room: ropePkRoomSchema,
});
export type RopePkControlResult = z.infer<typeof ropePkControlResultSchema>;

export const ropePkPublishResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  status: z.literal("finished"),
  serverTime: timestampSchema,
  room: ropePkRoomSchema,
});
export type RopePkPublishResult = z.infer<typeof ropePkPublishResultSchema>;

/** SSE 下行：snapshot 为连接建立快照，其余为广播的最新房间聚合视图（只含聚合，不含学生明细）。 */
export const ropePkStreamEventSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("snapshot"),
    room: ropePkRoomSchema,
    serverTime: timestampSchema,
  }),
  z.strictObject({
    type: z.literal("room"),
    room: ropePkRoomSchema,
    serverTime: timestampSchema,
  }),
]);
export type RopePkStreamEvent = z.infer<typeof ropePkStreamEventSchema>;

export const ropePkRoomExample: RopePkRoom = {
  id: "01955635-2780-7000-8000-000000000401",
  inviteCode: "731905",
  inviteExpiresAt: "2026-09-01T08:10:00+08:00",
  hostSchoolId: "01955635-2780-7000-8000-000000000205",
  hostIdentityId: "01955635-2780-7000-8000-000000000206",
  mode: "countdown_60",
  scoringMode: "avg_jumps",
  status: "waiting",
  serverStartAt: null,
  endedAt: null,
  version: 0,
  participants: [
    {
      id: "01955635-2780-7000-8000-000000000402",
      schoolId: "01955635-2780-7000-8000-000000000205",
      schoolName: "示范小学",
      sessionId: "01955635-2780-7000-8000-000000000201",
      classDisplayName: "三年级 2024级 1班",
      side: "red",
      ready: false,
      participantCount: 0,
      totalJumps: 0,
      avgJumps: 0,
      isWinner: false,
      allowedActions: ["ready", "control"],
    },
  ],
  allowedActions: ["ready"],
};
